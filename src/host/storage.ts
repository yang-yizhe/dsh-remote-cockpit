import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { HostKeyInfo, ServerDraft, ServerRecord } from '../shared/models.ts'
import { RpcError } from './errors.ts'

const authSchema = z.object({
  kind: z.enum(['password', 'key', 'agent']),
  keyPath: z.string().min(1).optional(),
  hasPassphrase: z.boolean().optional(),
})

const jumpSchema = z.object({
  host: z.string().min(1),
  port: z.number().int().min(1).max(65535),
  username: z.string().min(1),
  auth: authSchema,
})

const serverSchema = z.object({
  id: z.string().min(1),
  alias: z.string().min(1).max(80),
  group: z.string().max(80).optional(),
  host: z.string().min(1),
  port: z.number().int().min(1).max(65535),
  username: z.string().min(1),
  auth: authSchema,
  jump: jumpSchema.optional(),
  tags: z.array(z.string().min(1).max(40)).max(20).default([]),
  securityMode: z.enum(['read-only', 'safe-guard', 'yolo']).default('safe-guard'),
  createdAt: z.string().min(1),
  lastConnectedAt: z.string().optional(),
})

const knownHostSchema = z.object({
  host: z.string().min(1),
  port: z.number().int().min(1).max(65535),
  fingerprint: z.string().min(1),
  keyType: z.string().min(1),
  addedAt: z.string().min(1),
})

const draftSchema = z.object({
  alias: z.string().min(1).max(80),
  group: z.string().max(80).optional(),
  host: z.string().min(1),
  port: z.number().int().min(1).max(65535),
  username: z.string().min(1),
  auth: authSchema,
  jump: jumpSchema.optional(),
  tags: z.array(z.string().min(1).max(40)).max(20).optional(),
  securityMode: z.enum(['read-only', 'safe-guard', 'yolo']).optional(),
})

const spec = {
  name: 'cockpit',
  version: 1,
  tables: {
    servers: { valueSchema: serverSchema },
    known_hosts: { valueSchema: knownHostSchema },
  },
} as const

export type KnownHostRecord = z.infer<typeof knownHostSchema>

/**
 * Domain-backed server registry. Records never contain passwords, passphrases,
 * or private-key contents.
 */
export class ServerStore {
  private domainHandle: any
  private opening: Promise<any> | undefined

  constructor(private readonly ctx: any) {}

  private async domain(): Promise<any> {
    if (this.domainHandle !== undefined) return this.domainHandle
    if (this.opening !== undefined) return this.opening
    const facility = this.ctx.get('storageDomain')
    if (facility === undefined) {
      throw new RpcError('cockpit/storage-unavailable', 'storageDomain is unavailable in this profile')
    }
    this.opening = facility
      .open(spec)
      .then((handle: any) => {
        this.domainHandle = handle
        return handle
      })
      .catch((error: unknown) => {
        this.opening = undefined
        throw error
      })
    return this.opening
  }

  async list(): Promise<ServerRecord[]> {
    const table = (await this.domain()).table('servers')
    const records: ServerRecord[] = []
    for (const [, value] of table.entries()) records.push(value as ServerRecord)
    return records.sort((a, b) => a.alias.localeCompare(b.alias))
  }

  /** Ensure the domain is open before a synchronous `knownHost` lookup. */
  async ensure(): Promise<void> {
    await this.domain()
  }

  async get(id: string): Promise<ServerRecord | undefined> {
    return (await this.domain()).table('servers').get(id) as ServerRecord | undefined
  }

  async create(draft: ServerDraft): Promise<ServerRecord> {
    const parsed = draftSchema.parse(draft) as ServerDraft
    const record = serverSchema.parse({
      ...parsed,
      id: `srv-${randomUUID()}`,
      tags: parsed.tags ?? [],
      securityMode: parsed.securityMode ?? 'safe-guard',
      createdAt: new Date().toISOString(),
    }) as ServerRecord
    await (await this.domain()).table('servers').put(record.id, record)
    return record
  }

  async update(id: string, patch: Partial<ServerDraft>): Promise<ServerRecord> {
    const current = await this.get(id)
    if (current === undefined) throw new RpcError('cockpit/server-not-found', `Unknown server ${id}`)
    const merged = serverSchema.parse({ ...current, ...patch, id: current.id, createdAt: current.createdAt }) as ServerRecord
    await (await this.domain()).table('servers').put(id, merged)
    return merged
  }

  async touch(id: string): Promise<void> {
    const current = await this.get(id)
    if (current === undefined) return
    await (await this.domain()).table('servers').put(id, {
      ...current,
      lastConnectedAt: new Date().toISOString(),
    })
  }

  async remove(id: string): Promise<void> {
    await (await this.domain()).table('servers').delete(id)
  }

  knownHost(host: string, port: number): KnownHostRecord | undefined {
    if (this.domainHandle === undefined) return undefined
    return this.domainHandle.table('known_hosts').get(`${host}:${port}`) as KnownHostRecord | undefined
  }

  async trust(info: HostKeyInfo): Promise<void> {
    const record: KnownHostRecord = {
      host: info.host,
      port: info.port,
      fingerprint: info.fingerprint,
      keyType: info.keyType,
      addedAt: new Date().toISOString(),
    }
    await (await this.domain()).table('known_hosts').put(`${info.host}:${info.port}`, record)
  }

  async close(): Promise<void> {
    if (this.domainHandle !== undefined) {
      const handle = this.domainHandle
      this.domainHandle = undefined
      await handle.close()
    }
  }
}

export function parseServerDraft(input: unknown): ServerDraft {
  return draftSchema.parse(input) as ServerDraft
}
