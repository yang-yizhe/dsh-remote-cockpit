#!/usr/bin/env node
/** Local demo SSH server for privacy-safe Cockpit screenshots.
 *  Credentials: demo / demo. It serves fake metrics only; no real host access.
 */
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const require = createRequire(import.meta.url)
const { Server } = require('ssh2')

const PORT = Number(process.env.DEMO_PORT ?? 2223)
const HOST = process.env.DEMO_HOST ?? '127.0.0.1'
const startedAt = Date.now()
let tick = 0

mkdirSync(resolve('.demo'), { recursive: true })
const keyPath = resolve('.demo/demo-hostkey')
if (!existsSync(keyPath)) {
  execFileSync('ssh-keygen', ['-q', '-t', 'rsa', '-b', '2048', '-N', '', '-f', keyPath])
}
const hostKey = readFileSync(keyPath, 'utf8')

function probeOutput() {
  tick += 1
  const now = Math.floor(Date.now() / 1000)
  const uptime = (Date.now() - startedAt) / 1000 + 8280
  const pid1 = now - Math.floor(uptime)
  const cpuBusy = 28 + Math.round(12 * Math.abs(Math.sin(tick / 3)))
  const cpuStep = 10000 + tick * 100
  const cpuIdle = 600000 + tick * Math.round(cpuStep * (1 - cpuBusy / 100))
  const cpuUser = 200000 + tick * Math.round(cpuStep * 0.6)
  const cpuSystem = 100000 + tick * Math.round(cpuStep * 0.1)
  const rx = 2_100_000_000 + tick * 3_100_000
  const tx = 340_000_000 + tick * 120_000
  return [
    '##os', 'Linux', '##uptime', `${uptime.toFixed(2)} 100.00`, '##now', String(now), '##pid1start', String(pid1),
    '##load', '0.42 0.35 0.30 1/123 456', '##cpu', `cpu  ${cpuUser} 0 ${cpuSystem} ${cpuIdle} 0 0 0 0 0 0 0`,
    '##mem',
    '              total        used        free      shared  buff/cache   available',
    'Mem:   404000000000 39000000000 300000000000 1000000 66000000000 364000000000',
    'Swap:            0           0           0',
    '##disk',
    'Filesystem     1024-blocks      Used Available Capacity Mounted on',
    '/dev/root         32000000  10000000  22000000      32% /',
    '/dev/data       1000000000 220000000 780000000      22% /root/autodl-tmp',
    '##net',
    'Inter-|   Receive                                                |  Transmit',
    ' face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed',
    `  eth0: ${rx} 1200000 0 0 0 0 0 0 ${tx} 800000 0 0 0 0 0 0`,
    '##gpu',
    '0, NVIDIA GeForce RTX 3080 Ti, 0, 12288, 0, 27, 17.5',
    '##end', '',
  ].join('\n')
}

function execReply(command) {
  if (command.includes('##os') || command.includes('nvidia-smi --query-gpu')) return probeOutput()
  if (/^uname\b/.test(command.trim())) return 'Linux demo-gpu 6.8.0-demo #1 SMP x86_64 GNU/Linux\n'
  if (command.includes('jupyter server list')) return 'http://127.0.0.1:8888/jupyter/lab?token=demo-token : /root\n'
  if (command.includes('ss -ltnp') || command.includes('ss -ltn')) return 'LISTEN 0 128 127.0.0.1:8888 0.0.0.0:* users:(("jupyter",pid=2234,fd=6))\n'
  if (command.includes('tmux -V')) return 'tmux 3.3a\n'
  if (command.includes('nproc')) return '16\n'
  if (command.includes('df -Pk')) return 'Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/root 32000000 10000000 22000000 32% /\n/dev/data 1000000000 220000000 780000000 22% /root/autodl-tmp\n'
  if (command.includes('free -b')) return '              total        used        free      shared  buff/cache   available\nMem:   404000000000 39000000000 300000000000 1000000 66000000000 364000000000\nSwap: 0 0 0\n'
  if (command.includes('cat /proc/uptime')) return '12345.00 100.00\n'
  if (command.includes('date +%s')) return `${Math.floor(Date.now() / 1000)}\n`
  if (command.includes('stat -c %Y /proc/1')) return `${Math.floor(Date.now() / 1000) - 8280}\n`
  if (command.includes('pwd')) return '/root\n'
  if (command.includes('true')) return ''
  if (command.includes('ls ')) return 'runs\ncheckpoints\neval.log\nREADME.md\ntrain.py\n'
  return ''
}

const server = new Server({
  hostKeys: [hostKey],
  algorithms: { serverHostKey: ['rsa-sha2-512', 'rsa-sha2-256', 'ssh-rsa'] },
}, (client) => {
  client.on('error', (error) => console.error('demo client error:', error.message))
  client.on('authentication', (ctx) => {
    if (ctx.username !== 'demo') return ctx.reject(['publickey', 'password'])
    if (ctx.method === 'publickey') {
      // Demo-only server: any client key is accepted for this local account.
      ctx.accept()
    } else if (ctx.method === 'password' && ctx.password === 'demo') {
      ctx.accept()
    } else {
      ctx.reject(['publickey', 'password'])
    }
  })
  client.on('ready', () => {
    client.on('session', (accept) => {
      const session = accept()
      session.on('exec', (acceptExec, _rejectExec, info) => {
        const stream = acceptExec()
        stream.write(execReply(info.command))
        stream.exit(0)
        stream.end()
      })
      session.on('shell', (acceptShell) => {
        const stream = acceptShell()
        stream.write('demo-gpu:~$ ')
        stream.on('data', (data) => {
          const command = String(data).trim()
          if (command === 'exit') { stream.exit(0); stream.end(); return }
          stream.write(`${execReply(command)}demo-gpu:~$ `)
        })
      })
    })
  })
})

server.on('error', (error) => console.error('demo server error:', error.message))
server.listen(PORT, HOST, () => {
  console.log(`demo SSH ready: ssh demo@${HOST} -p ${PORT} (password: demo)`)
  console.log('Fake GPU: RTX 3080 Ti. No real host access.')
})
