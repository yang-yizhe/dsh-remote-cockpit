import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'

const MAGIC = 'DSHCOCKPIT'
const VERSION = 1

function seal(passphrase, plaintext) {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = scryptSync(passphrase, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return JSON.stringify({
    magic: MAGIC,
    version: VERSION,
    kdf: { name: 'scrypt', N: 2 ** 15, r: 8, p: 1, salt: salt.toString('base64') },
    cipher: { name: 'aes-256-gcm', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') },
    ciphertext: ciphertext.toString('base64'),
  })
}

function open(passphrase, envelope) {
  const parsed = JSON.parse(envelope)
  if (parsed.magic !== MAGIC || parsed.version !== VERSION) throw new Error('bad vault header')
  const salt = Buffer.from(parsed.kdf.salt, 'base64')
  const iv = Buffer.from(parsed.cipher.iv, 'base64')
  const tag = Buffer.from(parsed.cipher.tag, 'base64')
  const key = scryptSync(passphrase, salt, 32, { N: parsed.kdf.N, r: parsed.kdf.r, p: parsed.kdf.p, maxmem: 64 * 1024 * 1024 })
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(Buffer.from(parsed.ciphertext, 'base64')), decipher.final()]).toString('utf8')
}

const dir = mkdtempSync(join(tmpdir(), 'cockpit-vault-'))
const file = join(dir, 'vault.enc')
const canary = 'ssh-password-canary-7f3a'
const secret = JSON.stringify({ 'srv-1': { password: canary } })
let passed = 0
let failed = 0
const check = (name, condition) => {
  if (condition) {
    passed += 1
    console.log(`PASS ${name}`)
  } else {
    failed += 1
    console.log(`FAIL ${name}`)
  }
}

try {
  writeFileSync(file, seal('correct horse battery staple', secret), { mode: 0o600 })
  check('mode 600', (statSync(file).mode & 0o777) === 0o600)
  check('no plaintext', !readFileSync(file, 'utf8').includes(canary))
  check('roundtrip', JSON.parse(open('correct horse battery staple', readFileSync(file, 'utf8')))['srv-1'].password === canary)

  let wrong = false
  try { open('wrong passphrase', readFileSync(file, 'utf8')) } catch { wrong = true }
  check('wrong passphrase rejected', wrong)

  const bytes = readFileSync(file)
  const index = bytes.indexOf('"ciphertext"')
  bytes[index + 20] = bytes[index + 20] === 65 ? 66 : 65
  let tampered = false
  try { open('correct horse battery staple', bytes.toString('utf8')) } catch { tampered = true }
  check('tamper rejected', tampered)

  chmodSync(file, 0o644)
  check('mode can be detected as insecure', (statSync(file).mode & 0o777) !== 0o600)
} finally {
  rmSync(dir, { recursive: true, force: true })
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exitCode = failed === 0 ? 0 : 1
