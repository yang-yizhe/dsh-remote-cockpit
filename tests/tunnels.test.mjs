import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import net from 'node:net'
import test from 'node:test'
import { TunnelManager } from '../dist/host/index.js'

test('opens a loopback tunnel and releases the port', async () => {
  const target = createServer((_req, res) => res.end('tunnel-ok'))
  await new Promise((resolve) => target.listen(0, '127.0.0.1', resolve))
  const targetPort = target.address().port
  const pool = {
    createForward: async () => net.connect(targetPort, '127.0.0.1'),
  }
  const manager = new TunnelManager(pool)
  const tunnel = await manager.open('srv-1', targetPort)
  try {
    assert.match(tunnel.url, /^http:\/\/127\.0\.0\.1:\d+\/$/)
    const response = await fetch(tunnel.url)
    assert.equal(await response.text(), 'tunnel-ok')
  } finally {
    await manager.close(tunnel.id)
    await new Promise((resolve) => target.close(resolve))
  }
  await assert.rejects(() => fetch(tunnel.url))
})

test('discovers jupyter and tensorboard listening services', async () => {
  const { discoverServices } = await import('../dist/host/index.js')
  const pool = {
    exec: async () => ({
      stdout: [
        'LISTEN 0 128 127.0.0.1:8888 0.0.0.0:* users:(("jupyter-lab",pid=1,fd=3))',
        'LISTEN 0 128 127.0.0.1:6006 0.0.0.0:* users:(("tensorboard",pid=2,fd=3))',
        '##jupyter',
        'http://autodl-container-x:8888/jupyter/?token=abcdef0123456789',
      ].join('\n'),
      stderr: '',
      code: 0,
    }),
  }
  const services = await discoverServices(pool, 'srv-1')
  assert.equal(services.length, 2)
  const jupyter = services.find((service) => service.kind === 'jupyter')
  assert.equal(jupyter.port, 8888)
  assert.equal(jupyter.token, 'abcdef0123456789')
  assert.equal(jupyter.path, '/jupyter/lab')
  assert.equal(services.find((service) => service.kind === 'tensorboard').port, 6006)
})
