import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import net from 'node:net'
import { test } from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ssh2 from 'ssh2'
import { SshPool, handleCockpitRpc, hostKeyFingerprint } from '../dist/host/index.js'

const owner = { principal: { kind: 'owner' } }

async function fakeServer() {
  const dir = mkdtempSync(join(tmpdir(), 'cockpit-pool-test-'))
  const keyPath = join(dir, 'host')
  execFileSync('ssh-keygen', ['-t', 'ed25519', '-f', keyPath, '-N', '', '-q'])
  const hostKey = readFileSync(keyPath)
  const server = new ssh2.Server({ hostKeys: [hostKey] }, (client) => {
    client.on('authentication', (auth) => {
      if (auth.method === 'password' && auth.username === 'probe' && auth.password === 'probe-secret') auth.accept()
      else auth.reject()
    })
    client.on('ready', () => {
      client.on('session', (accept) => {
        const session = accept()
        session.on('exec', (acceptExec, _reject, _info) => {
          const stream = acceptExec()
          stream.write('hello from fake ssh\n')
          stream.exit(0)
          stream.end()
        })
      })
    })
  })
  server.on('error', () => undefined)
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address()
  const publicBlob = Buffer.from(
    execFileSync('ssh-keygen', ['-y', '-f', keyPath]).toString().trim().split(' ')[1],
    'base64',
  )
  return {
    port,
    fingerprint: hostKeyFingerprint(publicBlob),
    close: () => new Promise((resolve) => server.close(resolve)),
    dir,
  }
}

const record = (port, overrides = {}) => ({
  id: 'srv-1',
  alias: 'fake',
  host: '127.0.0.1',
  port,
  username: 'probe',
  auth: { kind: 'password' },
  tags: [],
  securityMode: 'safe-guard',
  createdAt: new Date().toISOString(),
  ...overrides,
})

async function jumpServer() {
  const dir = mkdtempSync(join(tmpdir(), 'cockpit-jump-test-'))
  const keyPath = join(dir, 'host')
  execFileSync('ssh-keygen', ['-t', 'ed25519', '-f', keyPath, '-N', '', '-q'])
  const hostKey = readFileSync(keyPath)
  const server = new ssh2.Server({ hostKeys: [hostKey] }, (client) => {
    client.on('error', () => undefined)
    client.on('authentication', (auth) => {
      if (auth.method === 'password' && auth.username === 'jump' && auth.password === 'jump-secret') auth.accept()
      else auth.reject()
    })
    client.on('ready', () => {
      client.on('tcpip', (acceptTcpip, _reject, info) => {
        const stream = acceptTcpip()
        const socket = net.connect(info.destPort, info.destIP)
        socket.on('error', () => stream.close())
        socket.pipe(stream).pipe(socket)
      })
    })
  })
  server.on('error', () => undefined)
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address()
  const publicBlob = Buffer.from(
    execFileSync('ssh-keygen', ['-y', '-f', keyPath]).toString().trim().split(' ')[1],
    'base64',
  )
  return {
    port,
    fingerprint: hostKeyFingerprint(publicBlob),
    close: () => new Promise((resolve) => server.close(resolve)),
    dir,
  }
}

function fakeSecretStore(initial) {
  const map = new Map(Object.entries(initial))
  return {
    get: async (id) => map.get(id),
    set: async (id, value) => { map.set(id, value) },
    delete: async (id) => { map.delete(id) },
    valuesFor: async () => [],
    status: () => ({}),
    dispose: () => undefined,
  }
}

function runtimeFor(store, pool) {
  return {
    store,
    pool,
    secrets: fakeSecretStore({ 'srv-1': { password: 'probe-secret' } }),
    modes: new Map(),
    tunnels: { closeServer: async () => undefined },
  }
}

test('connects, executes, and disconnects through the RPC runtime', async () => {
  const fake = await fakeServer()
  try {
    const known = new Map([['127.0.0.1:' + fake.port, {
      host: '127.0.0.1', port: fake.port, fingerprint: fake.fingerprint, keyType: 'ssh-ed25519', addedAt: '',
    }]])
    const server = record(fake.port)
    const store = {
      ensure: async () => undefined,
      knownHost: (host, port) => known.get(`${host}:${port}`),
      touch: async () => undefined,
      get: async () => server,
      list: async () => [server],
    }
    const pool = new SshPool({ logger: { warn: () => undefined } }, store)
    const runtime = runtimeFor(store, pool)
    const ctx = { get: () => undefined }

    const connected = await handleCockpitRpc(ctx, 'servers.connect', { id: 'srv-1' }, undefined, owner, runtime)
    assert.equal(connected.ok, true, JSON.stringify(connected))
    assert.equal(connected.value.connection, 'online')

    const result = await pool.exec('srv-1', 'echo hello')
    assert.match(result.stdout, /hello from fake ssh/)
    assert.ok(pool.secretValues('srv-1').includes('probe-secret'))

    const disconnected = await handleCockpitRpc(ctx, 'servers.disconnect', { id: 'srv-1' }, undefined, owner, runtime)
    assert.equal(disconnected.ok, true)
    assert.equal(disconnected.value.connection, 'offline')
    await pool.dispose()
  } finally {
    await fake.close()
    rmSync(fake.dir, { recursive: true, force: true })
  }
})

test('connects through a password-authenticated jump host', async () => {
  const target = await fakeServer()
  const jump = await jumpServer()
  try {
    const known = new Map([
      [`127.0.0.1:${target.port}`, {
        host: '127.0.0.1', port: target.port, fingerprint: target.fingerprint, keyType: 'ssh-ed25519', addedAt: '',
      }],
      [`127.0.0.1:${jump.port}`, {
        host: '127.0.0.1', port: jump.port, fingerprint: jump.fingerprint, keyType: 'ssh-ed25519', addedAt: '',
      }],
    ])
    const server = record(target.port, {
      jump: { host: '127.0.0.1', port: jump.port, username: 'jump', auth: { kind: 'password' } },
    })
    const store = {
      ensure: async () => undefined,
      knownHost: (host, port) => known.get(`${host}:${port}`),
      touch: async () => undefined,
      get: async () => server,
      list: async () => [server],
    }
    const pool = new SshPool({ logger: { warn: () => undefined } }, store)
    const runtime = {
      store,
      pool,
      secrets: fakeSecretStore({ 'srv-1': { password: 'probe-secret', jumpPassword: 'jump-secret' } }),
      modes: new Map(),
    }
    const connected = await handleCockpitRpc({ get: () => undefined }, 'servers.connect', { id: 'srv-1' }, undefined, owner, runtime)
    assert.equal(connected.ok, true, JSON.stringify(connected))
    const result = await pool.exec('srv-1', 'echo hello')
    assert.match(result.stdout, /hello from fake ssh/)
    await pool.dispose()
  } finally {
    await Promise.all([target.close(), jump.close()])
    rmSync(target.dir, { recursive: true, force: true })
    rmSync(jump.dir, { recursive: true, force: true })
  }
})

async function keyServer() {
  const dir = mkdtempSync(join(tmpdir(), 'cockpit-key-test-'))
  const hostKeyPath = join(dir, 'host')
  const userKeyPath = join(dir, 'user')
  execFileSync('ssh-keygen', ['-t', 'ed25519', '-f', hostKeyPath, '-N', '', '-q'])
  execFileSync('ssh-keygen', ['-t', 'ed25519', '-f', userKeyPath, '-N', '', '-q'])
  const hostKey = readFileSync(hostKeyPath)
  const server = new ssh2.Server({ hostKeys: [hostKey] }, (client) => {
    client.on('error', () => undefined)
    client.on('authentication', (auth) => {
      if (auth.method === 'publickey' && auth.username === 'probe') auth.accept()
      else auth.reject()
    })
    client.on('ready', () => {
      client.on('session', (accept) => {
        const session = accept()
        session.on('exec', (acceptExec) => {
          const stream = acceptExec()
          stream.write('hello from key auth\n')
          stream.exit(0)
          stream.end()
        })
      })
    })
  })
  server.on('error', () => undefined)
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address()
  const publicBlob = Buffer.from(
    execFileSync('ssh-keygen', ['-y', '-f', hostKeyPath]).toString().trim().split(' ')[1],
    'base64',
  )
  return { port, fingerprint: hostKeyFingerprint(publicBlob), userKeyPath, close: () => new Promise((resolve) => server.close(resolve)), dir }
}

test('connects with a private key', async () => {
  const fake = await keyServer()
  try {
    const known = new Map([['127.0.0.1:' + fake.port, {
      host: '127.0.0.1', port: fake.port, fingerprint: fake.fingerprint, keyType: 'ssh-ed25519', addedAt: '',
    }]])
    const server = record(fake.port, { auth: { kind: 'key', keyPath: fake.userKeyPath } })
    const store = {
      ensure: async () => undefined,
      knownHost: (host, port) => known.get(`${host}:${port}`),
      touch: async () => undefined,
      get: async () => server,
      list: async () => [server],
    }
    const pool = new SshPool({ logger: { warn: () => undefined } }, store)
    const runtime = { store, pool, secrets: fakeSecretStore({ 'srv-1': {} }), modes: new Map() }
    const connected = await handleCockpitRpc({ get: () => undefined }, 'servers.connect', { id: 'srv-1' }, undefined, owner, runtime)
    assert.equal(connected.ok, true, JSON.stringify(connected))
    const result = await pool.exec('srv-1', 'echo key')
    assert.match(result.stdout, /hello from key auth/)
    await pool.dispose()
  } finally {
    await fake.close()
    rmSync(fake.dir, { recursive: true, force: true })
  }
})
