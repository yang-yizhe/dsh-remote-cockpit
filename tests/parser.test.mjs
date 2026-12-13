import assert from 'node:assert/strict'
import test from 'node:test'
import { hostKeyFingerprint, hostKeyType, parseSshCommand } from '../dist/host/index.js'

test('parses a password SSH command', () => {
  const parsed = parseSshCommand('ssh -p 31245 root@connect.westb.seetacloud.com')
  assert.equal(parsed.host, 'connect.westb.seetacloud.com')
  assert.equal(parsed.port, 31245)
  assert.equal(parsed.username, 'root')
})

test('parses key, jump, and quoted paths', () => {
  const parsed = parseSshCommand('ssh -i "~/.ssh/my key" -J jump@bastion:2222 -p 2200 alice@gpu-01')
  assert.equal(parsed.host, 'gpu-01')
  assert.equal(parsed.port, 2200)
  assert.equal(parsed.username, 'alice')
  assert.equal(parsed.keyPath, '~/.ssh/my key')
  assert.deepEqual(parsed.jump, { host: 'bastion', port: 2222, username: 'jump' })
})

test('parses ssh:// URLs', () => {
  const parsed = parseSshCommand('ssh://alice@gpu-01:2222')
  assert.equal(parsed.host, 'gpu-01')
  assert.equal(parsed.port, 2222)
  assert.equal(parsed.username, 'alice')
})

test('rejects an empty command and a bad port', () => {
  assert.throws(() => parseSshCommand('   '), /empty/)
  assert.throws(() => parseSshCommand('ssh -p abc root@host'), /numeric port/)
  assert.throws(() => parseSshCommand('ssh -p 22'), /no destination/)
})

test('fingerprints an OpenSSH key blob and reads its type', () => {
  const name = Buffer.from('ssh-ed25519')
  const length = Buffer.alloc(4)
  length.writeUInt32BE(name.length, 0)
  const blob = Buffer.concat([length, name, Buffer.from('test-key-material')])
  assert.equal(hostKeyType(blob), 'ssh-ed25519')
  assert.match(hostKeyFingerprint(blob), /^SHA256:/)
})
