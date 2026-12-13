import { createServer, type Server as NetServer, type Socket } from 'node:net'
import { randomUUID } from 'node:crypto'
import type { Duplex } from 'node:stream'
import { RpcError } from './errors.ts'
import type { SshPool } from './ssh/pool.ts'

export interface TunnelInfo {
  id: string
  serverId: string
  remoteHost: string
  remotePort: number
  localPort: number
  url: string
  createdAt: string
}

interface TunnelRecord extends TunnelInfo {
  server: NetServer
  sockets: Set<Duplex>
}

export class TunnelManager {
  private readonly tunnels = new Map<string, TunnelRecord>()

  constructor(private readonly pool: SshPool) {}

  list(): TunnelInfo[] {
    return [...this.tunnels.values()].map(({ server: _server, sockets: _sockets, ...info }) => info)
  }

  async open(serverId: string, remotePort: number, remoteHost = '127.0.0.1'): Promise<TunnelInfo> {
    if (!Number.isInteger(remotePort) || remotePort < 1 || remotePort > 65535) {
      throw new RpcError('cockpit/tunnel-invalid', 'Remote port must be 1-65535')
    }
    const id = `tunnel-${randomUUID()}`
    const sockets = new Set<Duplex>()
    const server = createServer((socket: Socket) => {
      sockets.add(socket)
      socket.on('close', () => sockets.delete(socket))
      void this.pool
        .createForward(serverId, remoteHost, remotePort)
        .then((channel) => {
          sockets.add(channel)
          channel.on('close', () => sockets.delete(channel))
          socket.on('error', () => channel.destroy())
          channel.on('error', () => socket.destroy())
          socket.pipe(channel).pipe(socket)
        })
        .catch(() => socket.destroy())
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = server.address()
    if (address === null || typeof address === 'string') {
      server.close()
      throw new RpcError('cockpit/tunnel-failed', 'Could not allocate a local tunnel port')
    }
    const info: TunnelRecord = {
      id,
      serverId,
      remoteHost,
      remotePort,
      localPort: address.port,
      url: `http://127.0.0.1:${address.port}/`,
      createdAt: new Date().toISOString(),
      server,
      sockets,
    }
    this.tunnels.set(id, info)
    return info
  }

  async close(id: string): Promise<void> {
    const record = this.tunnels.get(id)
    if (record === undefined) return
    this.tunnels.delete(id)
    for (const socket of record.sockets) socket.destroy()
    record.sockets.clear()
    await new Promise<void>((resolve) => record.server.close(() => resolve()))
  }

  async closeServer(serverId: string): Promise<void> {
    const ids = [...this.tunnels.values()]
      .filter((tunnel) => tunnel.serverId === serverId)
      .map((tunnel) => tunnel.id)
    await Promise.all(ids.map((id) => this.close(id)))
  }

  async closeAll(): Promise<void> {
    await Promise.all([...this.tunnels.keys()].map((id) => this.close(id)))
  }
}

export interface RemoteService {
  port: number
  process: string
  kind: 'jupyter' | 'tensorboard' | 'gradio' | 'streamlit' | 'http' | 'unknown'
  token?: string
  path?: string
}

function guessKind(port: number, process: string): RemoteService['kind'] {
  if (/jupyter|lab/i.test(process) || port === 8888 || port === 8889) return 'jupyter'
  if (/tensorboard/i.test(process) || port === 6006) return 'tensorboard'
  if (/gradio/i.test(process) || port === 7860) return 'gradio'
  if (/streamlit/i.test(process) || port === 8501) return 'streamlit'
  if (/http\.server/i.test(process) || port === 8000) return 'http'
  return 'unknown'
}

/** Discover listening TCP ports from ss/netstat/lsof and Jupyter tokens. */
export async function discoverServices(pool: SshPool, serverId: string): Promise<RemoteService[]> {
  const command = [
    '(ss -ltnp 2>/dev/null || netstat -ltnp 2>/dev/null || lsof -iTCP -sTCP:LISTEN -P -n 2>/dev/null) | head -n 160',
    'echo "##jupyter"',
    'JUPYTER_BIN="$(command -v jupyter 2>/dev/null || true)"; if [ -z "$JUPYTER_BIN" ]; then for c in /root/miniconda3/bin/jupyter /opt/conda/bin/jupyter /usr/local/bin/jupyter; do if [ -x "$c" ]; then JUPYTER_BIN="$c"; break; fi; done; fi; if [ -n "$JUPYTER_BIN" ]; then "$JUPYTER_BIN" server list 2>/dev/null; fi',
  ].join('; ')
  const result = await pool.exec(serverId, command, 20_000)
  const [portsPart, jupyterPart = ''] = result.stdout.split('##jupyter')
  const tokens = new Map<number, { token: string; path: string }>()
  for (const match of jupyterPart.matchAll(/http:\/\/[^\s/:]+:(\d+)(\/[^\s?]*)?\?token=([^\s&]+)/g)) {
    tokens.set(Number(match[1]), { token: match[3]!, path: match[2] ?? '/' })
  }
  const services = new Map<number, RemoteService>()
  for (const line of (portsPart ?? '').split(/\r?\n/)) {
    if (line.trim().length === 0) continue
    const portMatch = /(?:^|:)(\d{2,5})(?:\s|,|$)/.exec(line)
    if (portMatch === null) continue
    const port = Number(portMatch[1])
    if (!Number.isInteger(port) || port < 1 || port > 65535) continue
    if (port < 1024) continue
    const process = line.split(/\s+/).find((part) => /[a-zA-Z]/.test(part) && !/LISTEN|tcp|ipv/i.test(part)) ?? 'unknown'
    const kind = guessKind(port, line)
    if (kind === 'unknown') continue
    const tokenInfo = tokens.get(port)
    const jupyterPath = tokenInfo === undefined
      ? undefined
      : tokenInfo.path.replace(/\/+$/, '').endsWith('/lab')
        ? tokenInfo.path
        : `${tokenInfo.path.replace(/\/+$/, '')}/lab`
    services.set(port, {
      port,
      process,
      kind,
      ...(tokenInfo === undefined ? {} : { token: tokenInfo.token, path: jupyterPath }),
    })
  }
  for (const [port, info] of tokens) {
    if (!services.has(port)) {
      const labPath = info.path.replace(/\/+$/, '').endsWith('/lab')
        ? info.path
        : `${info.path.replace(/\/+$/, '')}/lab`
      services.set(port, { port, process: 'jupyter-lab', kind: 'jupyter', token: info.token, path: labPath })
    }
  }
  return [...services.values()].sort((a, b) => a.port - b.port)
}
