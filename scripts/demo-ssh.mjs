#!/usr/bin/env node
/** Local demo SSH server for privacy-safe Cockpit screenshots.
 *  Credentials: demo / demo. It serves fake metrics only; no real host access.
 */
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const require = createRequire(import.meta.url)
const { Server, utils } = require('ssh2')
const { STATUS_CODE: SFTP } = utils.sftp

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
      session.on('sftp', (acceptSftp) => {
        const sftp = acceptSftp()
        const handles = new Map()
        const dirs = new Map()
        const files = new Map([
          ['/root/README.md', '# Remote cockpit demo\n\nThis file is served by the local demo SSH server.\n'],
          ['/root/eval.log', 'epoch 1: accuracy=0.812\nepoch 2: accuracy=0.874\nepoch 3: accuracy=0.901\n'],
          ['/root/train.py', 'import torch\nprint(torch.cuda.get_device_name(0))\n'],
        ])
        const dirEntries = {
          '/root': [
            ['runs', true], ['checkpoints', true], ['eval.log', false], ['README.md', false], ['train.py', false],
          ],
        }
        const attrsFor = (name, isDir) => ({
          mode: isDir ? 0o040755 : 0o100644,
          size: isDir ? 4096 : (files.get(name) ?? '').length,
          uid: 0, gid: 0,
          atime: Math.floor(Date.now() / 1000), mtime: Math.floor(Date.now() / 1000),
        })
        const pathOf = (path) => path === '.' ? '/root' : path.startsWith('/') ? path : `/root/${path}`
        const handleFor = (value) => { const h = Buffer.from(String(handles.size + 1)); handles.set(h.toString('hex'), value); return h }

        sftp.on('REALPATH', (id, path) => {
          const resolved = pathOf(path)
          sftp.name(id, [{ filename: resolved, longname: resolved, attrs: attrsFor(resolved, true) }])
        })
        sftp.on('OPENDIR', (id, path) => {
          const resolved = pathOf(path)
          if (dirEntries[resolved] === undefined) return sftp.status(id, SFTP.NO_SUCH_FILE)
          const h = handleFor({ kind: 'dir', path: resolved, sent: false })
          dirs.set(h.toString('hex'), resolved)
          sftp.handle(id, h)
        })
        sftp.on('READDIR', (id, handle) => {
          const entry = handles.get(handle.toString('hex'))
          if (entry === undefined || entry.kind !== 'dir') return sftp.status(id, SFTP.FAILURE)
          if (entry.sent) return sftp.status(id, SFTP.EOF)
          entry.sent = true
          const rows = (dirEntries[entry.path] ?? []).map(([name, isDir]) => {
            const full = `${entry.path}/${name}`.replace(/\/+/g, '/')
            return { filename: name, longname: `${isDir ? 'drwxr-xr-x' : '-rw-r--r--'} 1 demo demo ${isDir ? 4096 : (files.get(full) ?? '').length} Jan  1 00:00 ${name}`, attrs: attrsFor(full, isDir) }
          })
          sftp.name(id, rows)
        })
        sftp.on('OPEN', (id, path, flags) => {
          const resolved = pathOf(path)
          if (files.get(resolved) === undefined) return sftp.status(id, SFTP.NO_SUCH_FILE)
          const h = handleFor({ kind: 'file', path: resolved })
          sftp.handle(id, h)
        })
        sftp.on('READ', (id, handle, offset, length) => {
          const entry = handles.get(handle.toString('hex'))
          if (entry === undefined || entry.kind !== 'file') return sftp.status(id, SFTP.FAILURE)
          const data = Buffer.from(files.get(entry.path) ?? '')
          if (offset >= data.length) return sftp.status(id, SFTP.EOF)
          sftp.data(id, data.subarray(offset, offset + length))
        })
        sftp.on('CLOSE', (id, handle) => {
          handles.delete(handle.toString('hex'))
          dirs.delete(handle.toString('hex'))
          sftp.status(id, SFTP.OK)
        })
        sftp.on('STAT', (id, path) => {
          const resolved = pathOf(path)
          const isDir = dirEntries[resolved] !== undefined
          if (!isDir && files.get(resolved) === undefined) return sftp.status(id, SFTP.NO_SUCH_FILE)
          sftp.attrs(id, attrsFor(resolved, isDir))
        })
        sftp.on('LSTAT', (id, path) => {
          const resolved = pathOf(path)
          const isDir = dirEntries[resolved] !== undefined
          if (!isDir && files.get(resolved) === undefined) return sftp.status(id, SFTP.NO_SUCH_FILE)
          sftp.attrs(id, attrsFor(resolved, isDir))
        })
        sftp.on('MKDIR', (id, path) => {
          const resolved = pathOf(path)
          dirEntries[resolved] = []
          sftp.status(id, SFTP.OK)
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
