import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { SecretBundle, SecretMode } from '../../shared/models.ts'
import { RpcError } from '../errors.ts'

const MAGIC = 'DSHCOCKPIT'
const VERSION = 1
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

export interface SecretStatus {
  mode: SecretMode
  locked: boolean
  vaultConfigured: boolean
  vaultPath: string
  credentialsAvailable: boolean
}

interface VaultState {
  key: Buffer
  salt: Buffer
  data: Record<string, SecretBundle>
}

function vaultPath(): string {
  return join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'dsh-cockpit', 'vault.enc')
}

function open(passphrase: string, bytes: Buffer): VaultState {
  let envelope: any
  try {
    envelope = JSON.parse(bytes.toString('utf8'))
  } catch {
    throw new RpcError('cockpit/vault-corrupt', 'The vault file is not valid JSON')
  }
  if (envelope?.magic !== MAGIC || envelope?.version !== VERSION || envelope?.kdf?.name !== 'scrypt') {
    throw new RpcError('cockpit/vault-corrupt', 'The vault file has an unsupported format')
  }
  const salt = Buffer.from(envelope.kdf.salt, 'base64')
  const key = scryptSync(passphrase, salt, 32, {
    N: envelope.kdf.N,
    r: envelope.kdf.r,
    p: envelope.kdf.p,
    maxmem: SCRYPT.maxmem,
  })
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.cipher.iv, 'base64'))
    decipher.setAuthTag(Buffer.from(envelope.cipher.tag, 'base64'))
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
      decipher.final(),
    ]).toString('utf8')
    const parsed = JSON.parse(plaintext)
    return { key, salt, data: parsed?.servers ?? {} }
  } catch {
    throw new RpcError('cockpit/vault-invalid-passphrase', 'Cannot unlock the vault with this passphrase')
  }
}

/**
 * Three secret backends. The default keeps secrets in Host memory only; the
 * vault encrypts them with a user passphrase; credentials reuses DSH's local
 * credential file (readable by the same OS user, labelled accordingly).
 */
const MEMORY_KEY = Symbol.for('dsh-remote-cockpit.process-memory-secrets')

/** Process-scoped cache: plugin reloads keep secrets, quitting DSH clears them. */
function processMemory(): Map<string, SecretBundle> {
  const carrier = globalThis as typeof globalThis & { [MEMORY_KEY]?: Map<string, SecretBundle> }
  carrier[MEMORY_KEY] ??= new Map()
  return carrier[MEMORY_KEY]
}

export class SecretStore {
  private modeValue: SecretMode = 'memory'
  private readonly memory = processMemory()
  private vault: VaultState | undefined

  constructor(private readonly ctx: any) {}

  mode(): SecretMode {
    return this.modeValue
  }

  status(): SecretStatus {
    return {
      mode: this.modeValue,
      locked: this.modeValue === 'vault' && this.vault === undefined,
      vaultConfigured: existsSync(vaultPath()),
      vaultPath: vaultPath(),
      credentialsAvailable: this.ctx.get('credentials') !== undefined,
    }
  }

  async setMode(mode: SecretMode, passphrase?: string): Promise<SecretStatus> {
    if (mode === 'memory') {
      this.modeValue = 'memory'
      this.vault = undefined
      return this.status()
    }
    if (mode === 'credentials') {
      if (this.ctx.get('credentials') === undefined) {
        throw new RpcError('cockpit/credentials-unavailable', 'The DSH credential service is unavailable')
      }
      this.modeValue = 'credentials'
      this.vault = undefined
      return this.status()
    }
    if (passphrase !== undefined && passphrase.length > 0) {
      await this.unlock(passphrase)
      return this.status()
    }
    if (this.vault === undefined) {
      throw new RpcError('cockpit/vault-locked', 'Unlock the vault with its passphrase first')
    }
    this.modeValue = 'vault'
    return this.status()
  }

  async unlock(passphrase: string): Promise<SecretStatus> {
    if (passphrase.length === 0) throw new RpcError('cockpit/vault-locked', 'A passphrase is required')
    const path = vaultPath()
    if (existsSync(path)) {
      this.vault = open(passphrase, readFileSync(path))
    } else {
      const salt = randomBytes(16)
      this.vault = { key: scryptSync(passphrase, salt, 32, SCRYPT), salt, data: {} }
      this.writeVault()
    }
    this.modeValue = 'vault'
    return this.status()
  }

  lock(): SecretStatus {
    this.vault = undefined
    return this.status()
  }

  async get(serverId: string): Promise<SecretBundle | undefined> {
    if (this.modeValue === 'memory') return this.memory.get(serverId)
    if (this.modeValue === 'vault') {
      if (this.vault === undefined) throw new RpcError('cockpit/vault-locked', 'Unlock the vault first')
      return this.vault.data[serverId]
    }
    const credentials = this.ctx.get('credentials')
    if (credentials === undefined) throw new RpcError('cockpit/credentials-unavailable', 'Credentials are unavailable')
    const record = await credentials.readRecord(this.credentialKey(serverId))
    return record?.kind === 'grant' ? (record.payload as SecretBundle) : undefined
  }

  async set(serverId: string, secret: SecretBundle): Promise<void> {
    if (this.modeValue === 'memory') {
      this.memory.set(serverId, secret)
      return
    }
    if (this.modeValue === 'vault') {
      if (this.vault === undefined) throw new RpcError('cockpit/vault-locked', 'Unlock the vault first')
      this.vault.data[serverId] = secret
      this.writeVault()
      return
    }
    const credentials = this.ctx.get('credentials')
    if (credentials === undefined) throw new RpcError('cockpit/credentials-unavailable', 'Credentials are unavailable')
    await credentials.modifyRecord(this.credentialKey(serverId), async () => ({
      kind: 'grant',
      payload: secret,
    }))
  }

  async delete(serverId: string): Promise<void> {
    this.memory.delete(serverId)
    if (this.vault !== undefined && this.vault.data[serverId] !== undefined) {
      delete this.vault.data[serverId]
      this.writeVault()
    }
    const credentials = this.ctx.get('credentials')
    if (credentials !== undefined) {
      try {
        await credentials.deleteRecord(this.credentialKey(serverId))
      } catch {
        // A missing record is a no-op for deletion.
      }
    }
  }

  async valuesFor(serverId: string): Promise<string[]> {
    const secret = await this.get(serverId).catch(() => undefined)
    if (secret === undefined) return []
    return Object.values(secret).filter((value): value is string => typeof value === 'string' && value.length > 0)
  }

  dispose(): void {
    // Keep the process-scoped memory cache across plugin reloads. Quitting the
    // DSH process is what clears it; vault/credentials modes persist separately.
    this.vault = undefined
  }

  private credentialKey(serverId: string): any {
    return `dsh-remote-cockpit/${serverId}` as any
  }

  private writeVault(): void {
    if (this.vault === undefined) return
    const path = vaultPath()
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    const bytes = sealBytes(this.vault.key, this.vault.salt, this.vault.data)
    const tmp = `${path}.tmp`
    writeFileSync(tmp, bytes, { mode: 0o600 })
    chmodSync(tmp, 0o600)
    renameSync(tmp, path)
    chmodSync(path, 0o600)
  }
}

function sealBytes(key: Buffer, salt: Buffer, data: Record<string, SecretBundle>): Buffer {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify({ servers: data }), 'utf8'), cipher.final()])
  return Buffer.from(JSON.stringify({
    magic: MAGIC,
    version: VERSION,
    kdf: { name: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, salt: salt.toString('base64') },
    cipher: { name: 'aes-256-gcm', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') },
    ciphertext: ciphertext.toString('base64'),
  }))
}
