import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ssh2 from 'ssh2'

const dir = mkdtempSync(join(tmpdir(), 'cockpit-ssh-probe-'))
const keyPath = join(dir, 'host')
let server
try {
  execFileSync('ssh-keygen', ['-t', 'ed25519', '-f', keyPath, '-N', '', '-q'])
  server = new ssh2.Server({ hostKeys: [readFileSync(keyPath)] }, (client) => {
    client.on('authentication', (auth) => {
      if (auth.method === 'password' && auth.username === 'probe' && auth.password === 'probe-secret') auth.accept()
      else auth.reject()
    })
    client.on('ready', () => {
      client.on('session', (accept) => {
        const session = accept()
        session.on('exec', (acceptExec, _rejectExec, info) => {
          const stream = acceptExec()
          stream.write(`ssh2-probe-ok ${info.command}\n`)
          stream.exit(0)
          stream.end()
        })
      })
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address()
  const output = await new Promise((resolve, reject) => {
    const client = new ssh2.Client()
    let out = ''
    client.on('ready', () => {
      client.exec('echo probe', (error, stream) => {
        if (error) return reject(error)
        stream.on('data', (chunk) => (out += chunk.toString()))
        stream.on('close', () => {
          client.end()
          resolve(out)
        })
      })
    })
    client.on('error', reject)
    client.connect({ host: '127.0.0.1', port, username: 'probe', password: 'probe-secret', readyTimeout: 5000 })
  })
  console.log(JSON.stringify({ ok: true, output: output.trim(), auth: 'password', ssh2: ssh2.version }, null, 2))
} finally {
  if (server) await new Promise((resolve) => server.close(resolve))
  rmSync(dir, { recursive: true, force: true })
}
