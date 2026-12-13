import { z } from 'zod'
import type { Plan } from '../../shared/models.ts'

const triggerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('after-success') }),
  z.object({ kind: z.literal('after-failure') }),
  z.object({ kind: z.literal('manual') }),
  z.object({ kind: z.literal('at'), at: z.string().min(1) }),
  z.object({ kind: z.literal('gpu-idle'), gpuIndex: z.number().int().min(0), minFreeMiB: z.number().min(0), holdSec: z.number().min(1) }),
])

const stepSchema = z.object({
  id: z.string().min(1),
  index: z.number().int().min(0),
  title: z.string().min(1).max(120),
  kind: z.enum(['shell', 'prompt']),
  command: z.string().optional(),
  prompt: z.string().optional(),
  status: z.enum(['pending', 'ready', 'awaiting-confirm', 'sent', 'running', 'done', 'failed', 'skipped']),
  trigger: triggerSchema.default({ kind: 'after-success' }),
  jobId: z.string().optional(),
  outcome: z.object({ exitCode: z.number().optional(), summary: z.string().optional() }).optional(),
  updatedAt: z.string().min(1),
})

const autopilotSchema = z.object({
  armed: z.boolean(),
  maxSteps: z.number().int().min(1).max(50),
  stepsRun: z.number().int().min(0),
  pauseReason: z.string().optional(),
}).default({ armed: false, maxSteps: 2, stepsRun: 0 })

const planSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  serverId: z.string().min(1),
  sessionId: z.string(),
  mode: z.enum(['copilot', 'autopilot']),
  status: z.enum(['draft', 'running', 'paused', 'done', 'failed']),
  autopilot: autopilotSchema,
  steps: z.array(stepSchema),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
})

const spec = {
  name: 'cockpit_plans',
  version: 1,
  layout: 'per-record',
  tables: {
    plans: { valueSchema: planSchema },
  },
} as const

export class PlanStore {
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

  async list(): Promise<Plan[]> {
    const handle = await this.domain()
    if (handle === undefined) return []
    const plans: Plan[] = []
    for (const [, value] of handle.table('plans').entries()) plans.push(value as Plan)
    return plans.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async get(id: string): Promise<Plan | undefined> {
    const handle = await this.domain()
    return handle?.table('plans').get(id) as Plan | undefined
  }

  async put(plan: Plan): Promise<void> {
    const parsed = planSchema.parse(plan) as Plan
    const handle = await this.domain()
    await handle?.table('plans').put(parsed.id, parsed)
  }

  async delete(id: string): Promise<void> {
    const handle = await this.domain()
    await handle?.table('plans').delete(id)
  }

  async close(): Promise<void> {
    if (this.handle !== undefined) {
      const handle = this.handle
      this.handle = undefined
      await handle.close()
    }
  }
}
