/**
 * Local fake SSH server for Step 2 UI testing. Not shipped.
 * Usage: node scripts/dev-sshd.mjs [port]
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ssh2 from 'ssh2'
import { hostKeyFingerprint } from '../dist/host/index.js'

const port = Number(process.argv[2] ?? 2222)
const METRICS = `##os
Linux
##uptime
123.45 0.00
##load
0.10 0.20 0.30 1/100 123
##cpu
cpu  100 0 100 800 0 0 0
##mem
              total        used        free      shared  buff/cache   available
Mem:     1000000000 400000000 500000000 0 100000000 600000000
Swap:    200000000 100000000 100000000
##disk
Filesystem 1024-blocks Used Available Capacity Mounted on
/dev/sda1 1000000 400000 600000 40% /
##gpu
0, NVIDIA GeForce RTX 4090, 82, 24564, 19400, 65, 320.5
##end
`
const dir = mkdtempSync(join(tmpdir(), 'cockpit-dev-sshd-'))
const keyPath = join(dir, 'host')
execFileSync('ssh-keygen', ['-t', 'ed25519', '-f', keyPath, '-N', '', '-q'])
const hostKey = readFileSync(keyPath)
const publicBlob = Buffer.from(
  execFileSync('ssh-keygen', ['-y', '-f', keyPath]).toString().trim().split(' ')[1],
  'base64',
)

const server = new ssh2.Server({ hostKeys: [hostKey] }, (client) => {
  client.on('error', () => undefined)
  client.on('authentication', (auth) => {
    if (auth.method === 'password' && auth.username === 'probe' && auth.password === 'probe-secret') auth.accept()
    else auth.reject()
  })
  client.on('ready', () => {
    client.on('session', (accept) => {
      const session = accept()
      session.on('exec', (acceptExec, _reject, info) => {
        const stream = acceptExec()
        if (info.command.includes('##os')) {
          stream.write(METRICS)
        } else {
          stream.write(`fake-sshd-ok: ${info.command}\n`)
        }
        stream.exit(0)
        stream.end()
      })
    })
  })
})
server.on('error', (error) => console.error('fake sshd:', error.message))

server.listen(port, '127.0.0.1', () => {
  console.log(JSON.stringify({
    port,
    host: '127.0.0.1',
    username: 'probe',
    password: 'probe-secret',
    fingerprint: hostKeyFingerprint(publicBlob),
    keyType: 'ssh-ed25519',
  }))
})

const stop = () => {
  server.close(() => {
    rmSync(dir, { recursive: true, force: true })
    process.exit(0)
  })
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
