import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, statSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { SecretStore, boundOutput, classifyCommand, redact, sanitizeOutput } from '../dist/host/index.js'

test('redacts known values and credential shapes', () => {
  const secret = 'canary-password-9d2f'
  const result = redact(
    `login ${secret}\n-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----\ntoken=abc123\nhttps://user:pw@example.com/x`,
    [secret],
  )
  assert.ok(!result.text.includes(secret))
  assert.ok(!result.text.includes('BEGIN OPENSSH'))
  assert.ok(result.redactions >= 4)
  assert.ok(result.text.includes('[REDACTED]'))
})

test('bounds and sanitizes remote output', () => {
  assert.equal(sanitizeOutput('\x1b[31mred\x1b[0m'), 'red')
  const bounded = boundOutput('x'.repeat(300 * 1024), 1024)
  assert.equal(bounded.truncated, true)
  assert.ok(Buffer.byteLength(bounded.text) <= 1024 + 32)
})

test('classifies commands by security mode', () => {
  assert.equal(classifyCommand('read-only', 'ls').action, 'deny')
  assert.equal(classifyCommand('safe-guard', 'ls -la').action, 'allow')
  assert.equal(classifyCommand('safe-guard', 'rm -rf /tmp/x').action, 'ask')
  assert.equal(classifyCommand('yolo', 'rm -rf /tmp/x').action, 'allow')
})

test('vault round trip, lock, and wrong passphrase', async () => {
  const home = mkdtempSync(join(tmpdir(), 'cockpit-vault-test-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = home
  const store = new SecretStore({ get: () => undefined })
  try {
    await store.set('srv-1', { password: 'vault-canary' })
    assert.equal((await store.get('srv-1')).password, 'vault-canary')
    assert.equal(store.status().mode, 'memory')

    const status = await store.setMode('vault', 'correct horse battery staple')
    assert.equal(status.mode, 'vault')
    assert.equal(status.locked, false)
    await store.set('srv-1', { password: 'vault-canary' })
    const path = status.vaultPath
    assert.equal(statSync(path).mode & 0o777, 0o600)
    assert.equal(readFileSync(path, 'utf8').includes('vault-canary'), false)

    store.lock()
    assert.equal(store.status().locked, true)
    await assert.rejects(() => store.get('srv-1'), /Unlock the vault/)
    await assert.rejects(() => store.unlock('wrong password'), /Cannot unlock/)
    await store.unlock('correct horse battery staple')
    assert.equal((await store.get('srv-1')).password, 'vault-canary')
    store.dispose()
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    rmSync(home, { recursive: true, force: true })
  }
})

test('audit creates a 0600 file and reads entries back', async () => {
  const { appendAudit, readAudit } = await import('../dist/host/index.js')
  const home = mkdtempSync(join(tmpdir(), 'cockpit-audit-test-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    appendAudit({ at: new Date().toISOString(), serverId: 'srv-1', command: 'echo ok', exitCode: 0, redactions: 0 })
    const entries = readAudit(10)
    assert.equal(entries.length, 1)
    assert.equal(entries[0].command, 'echo ok')
    const path = join(home, 'dsh-cockpit', 'audit.jsonl')
    assert.equal(statSync(path).mode & 0o777, 0o600)
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
    rmSync(home, { recursive: true, force: true })
  }
})
