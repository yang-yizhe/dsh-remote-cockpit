import { z } from 'zod'
import type { JobRecord } from './manager.ts'

const jobSchema = z.object({
  id: z.string().min(1),
  serverId: z.string().min(1),
  command: z.string(),
  logPath: z.string().min(1),
  statusPath: z.string().min(1),
  tmuxSession: z.string().min(1),
  mode: z.enum(['tmux', 'nohup']),
  pid: z.number().int().positive().optional(),
  status: z.enum(['running', 'completed', 'failed', 'killed', 'unknown']),
  exitCode: z.number().optional(),
  startedAt: z.string().min(1),
  endedAt: z.string().optional(),
})

const spec = {
  name: 'cockpit_jobs',
  version: 1,
  tables: {
    jobs: { valueSchema: jobSchema },
  },
} as const

export class JobStore {
  private handle: any
  private opening: Promise<any> | undefined

  constructor(private readonly ctx: any) {}

  private async domain(): Promise<any> {
    if (this.handle !== undefined) return this.handle
    if (this.opening !== undefined) return this.opening
    const facility = this.ctx.get('storageDomain')
    if (facility === undefined) return undefined
    this.opening = facility
      .open(spec)
      .then((handle: any) => {
        this.handle = handle
        return handle
      })
      .catch((error: unknown) => {
        this.opening = undefined
        throw error
      })
    return this.opening
  }

  async list(): Promise<JobRecord[]> {
    const handle = await this.domain()
    if (handle === undefined) return []
    const records: JobRecord[] = []
    for (const [, value] of handle.table('jobs').entries()) records.push(value as JobRecord)
    return records
  }

  async put(record: JobRecord): Promise<void> {
    const parsed = jobSchema.parse(record) as JobRecord
    const handle = await this.domain()
    if (handle === undefined) return
    await handle.table('jobs').put(parsed.id, parsed)
  }

  async remove(id: string): Promise<void> {
    const handle = await this.domain()
    if (handle === undefined) return
    await handle.table('jobs').delete(id)
  }

  async close(): Promise<void> {
    if (this.handle !== undefined) {
      const handle = this.handle
      this.handle = undefined
      await handle.close()
    }
  }
}
