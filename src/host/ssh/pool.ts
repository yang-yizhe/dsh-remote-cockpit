import { readFileSync } from 'node:fs'
import { connect as netConnect, type Socket } from 'node:net'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { Client, type ConnectConfig, type ClientChannel, type SFTPWrapper } from 'ssh2'
import type {
  AuthSpec,
  ConnectionState,
  HostKeyInfo,
  SecretBundle,
  ServerRecord,
  ServerSummary,
} from '../../shared/models.ts'
import { RpcError } from '../errors.ts'
import type { ServerStore } from '../storage.ts'
import { hostKeyFingerprint, hostKeyType } from './fingerprint.ts'

interface PoolEntry {
  server: ServerRecord
  state: ConnectionState
  client?: Client
  sftp?: SFTPWrapper
  reverse?: Map<number, { localHost: string; localPort: number; sockets: Set<ClientChannel | Socket> }>
  jump?: Client
  secret?: SecretBundle
  latencyMs?: number
  error?: string
  desired: boolean
  attempts: number
  timer?: NodeJS.Timeout
  pendingHostKey?: HostKeyInfo
  changedHostKey?: { expected: HostKeyInfo; actual: HostKeyInfo }
}

interface OpenTarget {
  host: string
  port: number
  username: string
  auth: AuthSpec
  password?: string
  passphrase?: string
  sock?: ClientChannel
  label: string
}

function expandKeyPath(path: string): string {
  if (path === '~') return homedir()
  if (path.startsWith('~/')) return join(homedir(), path.slice(2))
  return isAbsolute(path) ? path : join(homedir(), path)
}

function authConfig(auth: AuthSpec, secret: SecretBundle | undefined): Partial<ConnectConfig> {
  if (auth.kind === 'password') {
    if (secret?.password === undefined || secret.password.length === 0) {
      throw new RpcError('cockpit/auth-required', 'This server needs a password', { auth: 'password' })
    }
    return { password: secret.password }
  }
  if (auth.kind === 'agent') {
    const agent = process.env.SSH_AUTH_SOCK ??
      (process.platform === 'win32' ? '\\\\.\\pipe\\openssh-ssh-agent' : undefined)
    if (agent === undefined) throw new RpcError('cockpit/auth-required', 'SSH_AUTH_SOCK is not available')
    return { agent }
  }
  if (auth.keyPath === undefined || auth.keyPath.length === 0) {
    throw new RpcError('cockpit/auth-required', 'This server needs a private-key path')
  }
  let privateKey: Buffer
  try {
    privateKey = readFileSync(expandKeyPath(auth.keyPath))
  } catch {
    throw new RpcError('cockpit/key-unreadable', `Cannot read private key ${auth.keyPath}`)
  }
  return {
    privateKey,
    ...(secret?.passphrase === undefined ? {} : { passphrase: secret.passphrase }),
  }
}

/**
 * One connection per server, with explicit TOFU host-key verification.
 * Passwords and passphrases stay in this object's memory only.
 */
export class SshPool {
  private readonly entries = new Map<string, PoolEntry>()

  constructor(
    private readonly ctx: any,
    private readonly store: ServerStore,
  ) {}

  async connect(server: ServerRecord, secret: SecretBundle | undefined): Promise<void> {
    await this.store.ensure()
    const existing = this.entries.get(server.id)
    if (existing?.state === 'online') return
    if (existing !== undefined) this.destroy(existing)
    const entry: PoolEntry = {
      server,
      state: 'connecting',
      secret,
      desired: true,
      attempts: 0,
      reverse: new Map(),
    }
    this.entries.set(server.id, entry)
    try {
      await this.open(entry)
    } catch (error: unknown) {
      entry.state = 'offline'
      entry.error = error instanceof Error ? error.message : String(error)
      entry.desired = false
      if (error instanceof RpcError && error.code === 'cockpit/host-key-unknown') {
        entry.pendingHostKey = {
          host: String(error.details.host ?? ''),
          port: Number(error.details.port ?? 0),
          fingerprint: String(error.details.fingerprint ?? ''),
          keyType: String(error.details.keyType ?? 'unknown'),
        }
      }
      throw error
    }
  }

  async disconnect(id: string): Promise<void> {
    const entry = this.entries.get(id)
    if (entry === undefined) return
    entry.desired = false
    entry.secret = undefined
    entry.state = 'offline'
    this.destroy(entry)
  }

  status(id: string): { connection: ConnectionState; latencyMs?: number; error?: string } {
    const entry = this.entries.get(id)
    return entry === undefined
      ? { connection: 'offline' }
      : {
          connection: entry.state,
          ...(entry.latencyMs === undefined ? {} : { latencyMs: entry.latencyMs }),
          ...(entry.error === undefined ? {} : { error: entry.error }),
        }
  }

  summarize(records: ServerRecord[]): ServerSummary[] {
    return records.map((record) => ({ ...record, ...this.status(record.id) }))
  }

  pendingHostKey(id: string): HostKeyInfo | undefined {
    return this.entries.get(id)?.pendingHostKey
  }

  /** Redaction values for a live connection, independent of the vault lock state. */
  secretValues(id: string): string[] {
    const secret = this.entries.get(id)?.secret
    if (secret === undefined) return []
    return Object.values(secret).filter(
      (value): value is string => typeof value === 'string' && value.length > 0,
    )
  }

  async ping(id: string): Promise<number> {
    const start = Date.now()
    await this.exec(id, 'true', 10_000)
    const latency = Date.now() - start
    const entry = this.entries.get(id)
    if (entry !== undefined) entry.latencyMs = latency
    return latency
  }

  async exec(id: string, command: string, timeoutMs = 30_000): Promise<{ stdout: string; stderr: string; code: number | null }> {
    const entry = this.entries.get(id)
    if (entry?.client === undefined || entry.state !== 'online') {
      throw new RpcError('cockpit/not-connected', 'Connect the server first')
    }
    return new Promise((resolve, reject) => {
      let settled = false
      const finish = (error: Error | null, value?: { stdout: string; stderr: string; code: number | null }) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (error !== null) reject(error)
        else resolve(value!)
      }
      const timer = setTimeout(() => finish(new RpcError('cockpit/timeout', 'Remote command timed out')), timeoutMs)
      entry.client!.exec(command, (error, stream) => {
        if (error) {
          finish(error)
          return
        }
        let stdout = ''
        let stderr = ''
        stream.on('data', (chunk: Buffer) => {
          stdout += chunk.toString()
        })
        stream.stderr.on('data', (chunk: Buffer) => {
          stderr += chunk.toString()
        })
        stream.on('close', (code: number | null) => finish(null, { stdout, stderr, code }))
      })
    })
  }

  private async withSftp<T>(serverId: string, operation: (sftp: SFTPWrapper) => Promise<T>): Promise<T> {
    const entry = this.entries.get(serverId)
    if (entry?.client === undefined || entry.state !== 'online') {
      throw new RpcError('cockpit/not-connected', 'Connect the server before browsing files')
    }
    let sftp = entry.sftp
    if (sftp === undefined) {
      sftp = await new Promise<SFTPWrapper>((resolve, reject) => {
        entry.client!.sftp((error, value) => (error ? reject(error) : resolve(value)))
      })
      entry.sftp = sftp
      sftp.on('close', () => {
        if (entry.sftp === sftp) entry.sftp = undefined
      })
    }
    try {
      return await operation(sftp)
    } catch (error) {
      sftp.end()
      entry.sftp = undefined
      throw error
    }
  }

  async listDirectory(serverId: string, path: string): Promise<{ path: string; entries: Array<{ name: string; path: string; directory: boolean; size: number; mtime?: number }> }> {
    return this.withSftp(serverId, async (sftp) => {
      const resolved = await new Promise<string>((resolve, reject) => {
        if (path.length > 0) resolve(path)
        else sftp.realpath('.', (error, value) => (error ? reject(error) : resolve(value)))
      })
      const list = await new Promise<any[]>((resolve, reject) => {
        sftp.readdir(resolved, (error, value) => (error ? reject(error) : resolve(value)))
      })
      return {
        path: resolved,
        entries: list
          .filter((item) => item.filename !== '.' && item.filename !== '..')
          .map((item) => ({
            name: item.filename,
            path: `${resolved === '/' ? '' : resolved}/${item.filename}`,
            directory: item.attrs.isDirectory(),
            size: Number(item.attrs.size ?? 0),
            ...(item.attrs.mtime === undefined ? {} : { mtime: item.attrs.mtime * 1000 }),
          }))
          .sort((a, b) => (a.directory === b.directory ? a.name.localeCompare(b.name) : a.directory ? -1 : 1))
          .slice(0, 500),
      }
    })
  }

  async readTextFile(serverId: string, path: string, maxBytes = 262144): Promise<{ path: string; content: string; size: number; truncated: boolean; binary: boolean }> {
    return this.withSftp(serverId, async (sftp) => {
      const attrs = await new Promise<any>((resolve, reject) => {
        sftp.stat(path, (error, value) => (error ? reject(error) : resolve(value)))
      })
      const size = Number(attrs.size ?? 0)
      const buffer = await new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = []
        const stream = sftp.createReadStream(path, { start: 0, end: Math.max(0, maxBytes - 1) })
        stream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
        stream.on('error', reject)
        stream.on('end', () => resolve(Buffer.concat(chunks)))
      })
      const binary = buffer.includes(0)
      return {
        path,
        content: binary ? '' : buffer.toString('utf8'),
        size,
        truncated: size > maxBytes,
        binary,
      }
    })
  }

  async makeDirectory(serverId: string, path: string, name: string): Promise<string> {
    if (name.length === 0 || name.includes('/') || name === '.' || name === '..') {
      throw new RpcError('cockpit/file-invalid', 'Folder name must be one path segment')
    }
    const full = path === '/' ? `/${name}` : `${path}/${name}`
    await this.withSftp(serverId, async (sftp) => {
      await new Promise<void>((resolve, reject) => {
        sftp.mkdir(full, (error) => (error ? reject(error) : resolve()))
      })
    })
    return full
  }

  async writeTextFile(serverId: string, path: string, content: string): Promise<void> {
    await this.writeFile(serverId, path, Buffer.from(content, 'utf8'))
  }

  async writeFile(serverId: string, path: string, content: Buffer): Promise<void> {
    await this.withSftp(serverId, async (sftp) => {
      await new Promise<void>((resolve, reject) => {
        sftp.writeFile(path, content, (error) => (error ? reject(error) : resolve()))
      })
    })
  }

  async openReverse(serverId: string, remotePort: number, localHost: string, localPort: number): Promise<void> {
    const entry = this.entries.get(serverId)
    if (entry?.client === undefined || entry.state !== 'online') {
      throw new RpcError('cockpit/not-connected', 'Connect the server before adding a reverse tunnel')
    }
    if (!entry.reverse) entry.reverse = new Map()
    if (entry.reverse.has(remotePort)) throw new RpcError('cockpit/tunnel-exists', 'This remote port is already reverse-forwarded')
    await new Promise<void>((resolve, reject) => {
      entry.client!.forwardIn('127.0.0.1', remotePort, (error) => (error ? reject(error) : resolve()))
    })
    entry.reverse.set(remotePort, { localHost, localPort, sockets: new Set() })
  }

  async closeReverse(serverId: string, remotePort: number): Promise<void> {
    const entry = this.entries.get(serverId)
    const target = entry?.reverse?.get(remotePort)
    if (target === undefined) return
    entry!.reverse!.delete(remotePort)
    for (const socket of target.sockets) socket.destroy()
    await new Promise<void>((resolve) => {
      entry!.client?.unforwardIn('127.0.0.1', remotePort, () => resolve())
      if (entry!.client === undefined) resolve()
    })
  }

  async createForward(serverId: string, remoteHost: string, remotePort: number): Promise<ClientChannel> {
    const entry = this.entries.get(serverId)
    if (entry?.client === undefined || entry.state !== 'online') {
      throw new RpcError('cockpit/not-connected', 'Connect the server before opening a tunnel')
    }
    return new Promise<ClientChannel>((resolve, reject) => {
      entry.client!.forwardOut('127.0.0.1', 0, remoteHost, remotePort, (error, channel) => {
        if (error) reject(error)
        else resolve(channel)
      })
    })
  }

  async dispose(): Promise<void> {
    const entries = [...this.entries.values()]
    this.entries.clear()
    for (const entry of entries) {
      entry.desired = false
      entry.secret = undefined
      this.destroy(entry)
    }
  }

  private destroy(entry: PoolEntry): void {
    if (entry.timer !== undefined) clearTimeout(entry.timer)
    entry.timer = undefined
    entry.sftp?.end()
    entry.sftp = undefined
    for (const reverse of entry.reverse?.values() ?? []) {
      for (const socket of reverse.sockets) socket.destroy()
    }
    entry.reverse?.clear()
    entry.client?.end()
    entry.jump?.end()
    entry.client = undefined
    entry.jump = undefined
  }

  private async open(entry: PoolEntry): Promise<void> {
    const { server } = entry
    entry.state = 'connecting'
    entry.error = undefined
    entry.pendingHostKey = undefined
    entry.changedHostKey = undefined
    const started = Date.now()
    let jump: Client | undefined
    try {
      let sock: ClientChannel | undefined
      if (server.jump !== undefined) {
        const jumpAuth = authConfig(server.jump.auth, {
          password: entry.secret?.jumpPassword,
          passphrase: entry.secret?.jumpPassphrase,
        })
        const openedJump = await this.openClient({
          host: server.jump.host,
          port: server.jump.port,
          username: server.jump.username,
          auth: server.jump.auth,
          password: jumpAuth.password,
          passphrase: jumpAuth.passphrase,
          ...(jumpAuth.agent === undefined ? {} : { agent: jumpAuth.agent }),
          ...(jumpAuth.privateKey === undefined ? {} : { privateKey: jumpAuth.privateKey }),
          label: `jump:${server.jump.host}`,
        } as OpenTarget & { agent?: string; privateKey?: Buffer })
        jump = openedJump.client
        entry.jump = jump
        sock = await new Promise<ClientChannel>((resolve, reject) => {
          jump!.forwardOut('127.0.0.1', 0, server.host, server.port, (error, channel) => {
            if (error) reject(error)
            else resolve(channel)
          })
        })
      }
      const opened = await this.openClient({
        host: server.host,
        port: server.port,
        username: server.username,
        auth: server.auth,
        password: entry.secret?.password,
        passphrase: entry.secret?.passphrase,
        ...(sock === undefined ? {} : { sock }),
        label: server.alias,
      })
      entry.client = opened.client
      entry.client.on('tcp connection', (info: any, accept: () => ClientChannel, reject: () => void) => {
        const target = entry.reverse?.get(Number(info.destPort))
        if (target === undefined) {
          reject()
          return
        }
        const channel = accept()
        const socket = netConnect(target.localPort, target.localHost)
        target.sockets.add(channel)
        target.sockets.add(socket)
        channel.on('close', () => target.sockets.delete(channel))
        socket.on('close', () => target.sockets.delete(socket))
        socket.on('error', () => channel.destroy())
        channel.on('error', () => socket.destroy())
        socket.pipe(channel).pipe(socket)
      })
      entry.state = 'online'
      entry.latencyMs = Date.now() - started
      entry.attempts = 0
      entry.error = undefined
      await this.store.touch(server.id)
      entry.client.on('close', () => this.onClose(entry))
      entry.client.on('error', (error: Error) => {
        entry.error = error.message
        this.ctx.logger?.warn?.(`dsh-remote-cockpit: SSH error for ${server.alias}: ${error.message}`)
      })
    } catch (error: unknown) {
      jump?.end()
      throw error
    }
  }

  private async openClient(target: OpenTarget & { agent?: string; privateKey?: Buffer }): Promise<{ client: Client }> {
    const client = new Client()
    const known = this.store.knownHost(target.host, target.port)
    let pending: HostKeyInfo | undefined
    let changed: { expected: HostKeyInfo; actual: HostKeyInfo } | undefined
    const hostVerifier = (key: Buffer): boolean => {
      const actual: HostKeyInfo = {
        host: target.host,
        port: target.port,
        fingerprint: hostKeyFingerprint(key),
        keyType: hostKeyType(key),
      }
      if (known === undefined) {
        pending = actual
        return false
      }
      if (known.fingerprint !== actual.fingerprint) {
        changed = {
          expected: { host: known.host, port: known.port, fingerprint: known.fingerprint, keyType: known.keyType },
          actual,
        }
        return false
      }
      return true
    }

    const config: ConnectConfig = {
      host: target.host,
      port: target.port,
      username: target.username,
      readyTimeout: 15_000,
      keepaliveInterval: 15_000,
      keepaliveCountMax: 3,
      hostVerifier,
    }
    if (target.auth.kind === 'password') {
      if (target.password === undefined || target.password.length === 0) {
        throw new RpcError('cockpit/auth-required', `Password required for ${target.label}`, { label: target.label })
      }
      config.password = target.password
    } else if (target.auth.kind === 'agent') {
      const agent = target.agent ?? process.env.SSH_AUTH_SOCK ??
        (process.platform === 'win32' ? '\\\\.\\pipe\\openssh-ssh-agent' : undefined)
      if (agent === undefined) throw new RpcError('cockpit/auth-required', 'SSH_AUTH_SOCK is not available')
      config.agent = agent
    } else {
      if (target.privateKey === undefined && target.auth.keyPath === undefined) {
        throw new RpcError('cockpit/auth-required', `Private key required for ${target.label}`)
      }
      try {
        config.privateKey = target.privateKey ?? readFileSync(expandKeyPath(target.auth.keyPath!))
      } catch {
        throw new RpcError('cockpit/key-unreadable', `Cannot read private key for ${target.label}`)
      }
      if (target.passphrase !== undefined) config.passphrase = target.passphrase
    }
    if (target.sock !== undefined) config.sock = target.sock

    try {
      await new Promise<void>((resolve, reject) => {
        let settled = false
        client.once('ready', () => {
          settled = true
          resolve()
        })
        // Keep this listener for the client's whole life: a connection lost
        // after ready must never become an uncaught Host exception.
        client.on('error', (error: Error) => {
          if (settled) return
          settled = true
          reject(error)
        })
        client.connect(config)
      })
    } catch (error: unknown) {
      client.end()
      if (pending !== undefined) {
        throw new RpcError('cockpit/host-key-unknown', `Host key for ${target.label} is not trusted`, {
          ...pending,
          label: target.label,
        })
      }
      if (changed !== undefined) {
        throw new RpcError('cockpit/host-key-changed', `Host key for ${target.label} changed`, {
          ...changed.actual,
          expected: changed.expected.fingerprint,
          label: target.label,
        })
      }
      const message = error instanceof Error ? error.message : String(error)
      if (/authentication|All configured authentication methods failed/i.test(message)) {
        throw new RpcError('cockpit/auth-failed', `Authentication failed for ${target.label}`, { label: target.label })
      }
      throw new RpcError('cockpit/connect-failed', `SSH connection to ${target.label} failed: ${message}`, {
        label: target.label,
      })
    }
    return { client }
  }

  private onClose(entry: PoolEntry): void {
    if (!entry.desired || entry.state !== 'online') return
    entry.state = 'lost'
    entry.error = 'Connection lost'
    this.scheduleReconnect(entry)
  }

  private scheduleReconnect(entry: PoolEntry): void {
    if (!entry.desired || entry.secret === undefined || entry.timer !== undefined) return
    entry.attempts += 1
    const delay = Math.min(30_000, 1_000 * 2 ** Math.min(entry.attempts, 5))
    entry.timer = setTimeout(() => {
      entry.timer = undefined
      if (!entry.desired) return
      void this.open(entry).catch((error: unknown) => {
        const code = error instanceof RpcError ? error.code : 'cockpit/connect-failed'
        entry.error = error instanceof Error ? error.message : String(error)
        if (code === 'cockpit/auth-failed' || code === 'cockpit/auth-required' || code.startsWith('cockpit/host-key')) {
          entry.desired = false
          entry.state = 'offline'
          return
        }
        entry.state = 'lost'
        this.scheduleReconnect(entry)
      })
    }, delay)
  }
}
