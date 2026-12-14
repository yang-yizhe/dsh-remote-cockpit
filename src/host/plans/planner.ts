import { randomUUID } from 'node:crypto'
import type { Plan, PlanStep, PlanTrigger } from '../../shared/models.ts'
import { collectMetrics } from '../telemetry/probe.ts'
import { classifyCommand } from '../security/policy.ts'
import { appendAudit } from '../audit.ts'
import { redact } from '../secrets/redactor.ts'
import { RpcError } from '../errors.ts'
import type { CockpitRuntime } from '../index.ts'
import { PlanStore } from './store.ts'

export interface AddStepInput {
  title: string
  kind: 'shell' | 'prompt'
  command?: string
  prompt?: string
  trigger?: PlanTrigger
}

function template(text: string, plan: Plan, step: PlanStep): string {
  const previous = plan.steps[step.index - 1]
  return text
    .replaceAll('{{plan.name}}', plan.name)
    .replaceAll('{{step.title}}', step.title)
    .replaceAll('{{prev.exitCode}}', previous?.outcome?.exitCode === undefined ? 'unknown' : String(previous.outcome.exitCode))
    .replaceAll('{{prev.summary}}', previous?.outcome?.summary ?? '')
}

export class Planner {
  private ticking = false
  private readonly holds = new Map<string, number>()
  private readonly locks = new Map<string, Promise<void>>()

  constructor(
    private readonly store: PlanStore,
    private readonly runtime: CockpitRuntime,
  ) {}

  async dispose(): Promise<void> {
    await this.store.close()
  }

  async list(): Promise<Plan[]> {
    return (await this.store.list()).map((plan) => this.normalize(plan))
  }

  async get(id: string): Promise<Plan | undefined> {
    const plan = await this.store.get(id)
    return plan === undefined ? undefined : this.normalize(plan)
  }

  private async secretsFor(serverId: string): Promise<string[]> {
    const stored = await this.runtime.secrets?.valuesFor?.(serverId).catch(() => undefined) ?? []
    const live = this.runtime.pool?.secretValues?.(serverId) ?? []
    return [...new Set([...live, ...stored])]
  }

  private async audit(serverId: string, command: string): Promise<void> {
    appendAudit({
      at: new Date().toISOString(),
      serverId,
      command: redact(command, await this.secretsFor(serverId)).text,
      exitCode: -1,
      redactions: 0,
    })
  }

  async create(input: { name: string; serverId: string; sessionId: string }): Promise<Plan> {
    if (input.name.trim().length === 0) throw new RpcError('cockpit/plan-invalid', 'Plan name is required')
    const now = new Date().toISOString()
    const plan: Plan = {
      id: `plan-${randomUUID()}`,
      name: input.name.trim(),
      serverId: input.serverId,
      sessionId: input.sessionId,
      mode: 'copilot',
      status: 'draft',
      autopilot: { armed: false, maxSteps: 2, stepsRun: 0 },
      steps: [],
      createdAt: now,
      updatedAt: now,
    }
    await this.store.put(plan)
    return plan
  }

  async addStep(planId: string, input: AddStepInput): Promise<Plan> {
    const plan = await this.require(planId)
    const now = new Date().toISOString()
    const step: PlanStep = {
      id: `step-${randomUUID()}`,
      index: plan.steps.length,
      title: input.title.trim() || `Step ${plan.steps.length + 1}`,
      kind: input.kind,
      ...(input.kind === 'shell' ? { command: input.command ?? '' } : { prompt: input.prompt ?? '' }),
      status: plan.steps.length === 0 && (input.trigger === undefined || input.trigger.kind === 'manual' || input.trigger.kind === 'after-success')
        ? 'ready'
        : 'pending',
      trigger: input.trigger ?? (plan.steps.length === 0 ? { kind: 'manual' } : { kind: 'after-success' }),
      updatedAt: now,
    }
    plan.steps.push(step)
    // Adding a step always reopens a finished plan; paused plans stay paused.
    plan.status = plan.status === 'paused' ? 'paused' : 'running'
    plan.updatedAt = now
    await this.store.put(plan)
    return plan
  }

  async arm(planId: string, maxSteps: number): Promise<Plan> {
    const plan = await this.require(planId)
    plan.mode = 'autopilot'
    plan.autopilot = {
      armed: true,
      maxSteps: Math.min(20, Math.max(1, Math.floor(maxSteps) || 2)),
      stepsRun: 0,
    }
    plan.status = 'running'
    plan.updatedAt = new Date().toISOString()
    await this.store.put(plan)
    return plan
  }

  async disarm(planId: string): Promise<Plan> {
    const plan = await this.require(planId)
    plan.autopilot.armed = false
    plan.updatedAt = new Date().toISOString()
    await this.store.put(plan)
    return plan
  }

  async resume(planId: string): Promise<Plan> {
    const plan = await this.require(planId)
    plan.status = 'running'
    plan.autopilot.pauseReason = undefined
    plan.updatedAt = new Date().toISOString()
    await this.store.put(plan)
    return plan
  }

  async killAll(): Promise<void> {
    for (const plan of await this.list()) {
      if (!plan.autopilot.armed && plan.status !== 'running' && plan.status !== 'paused') continue
      plan.autopilot.armed = false
      plan.autopilot.pauseReason = 'Stopped by the user'
      plan.status = 'paused'
      plan.updatedAt = new Date().toISOString()
      for (const step of plan.steps) {
        if (step.status === 'running' && step.jobId !== undefined) {
          await this.runtime.jobs.stop(this.runtime.pool, step.jobId).catch(() => undefined)
        }
      }
      await this.store.put(plan)
    }
  }

  /** Host restart disarms every Auto-Pilot plan for safety. */
  async safetyReset(): Promise<void> {
    for (const plan of await this.list()) {
      if (!plan.autopilot.armed) continue
      plan.autopilot.armed = false
      plan.autopilot.pauseReason = 'Auto-Pilot reset on Host start'
      plan.status = 'paused'
      plan.updatedAt = new Date().toISOString()
      await this.store.put(plan)
    }
  }

  async suggest(planId: string): Promise<{ sent: boolean }> {
    const plan = await this.require(planId)
    if (plan.sessionId.length === 0) throw new RpcError('cockpit/session-required', 'Open a Session first')
    const controller = this.runtime.ctx.get('sessionController')
    if (controller === undefined) throw new RpcError('cockpit/session-unavailable', 'sessionController is unavailable')
    const text = `Review the Cockpit plan "${plan.name}" (${plan.id}) with plan_get_status, then propose no more than three follow-up steps. Add each with plan_add_step; do not execute them.`
    await controller.prompt(
      { requestId: randomUUID(), sessionId: plan.sessionId, mode: 'queue', content: [{ type: 'text', text }] },
      new AbortController().signal,
    )
    await this.audit(plan.serverId, `[copilot] suggest steps for ${plan.name}`)
    return { sent: true }
  }

  async changeSession(planId: string, sessionId: string): Promise<Plan> {
    const plan = await this.require(planId)
    if (sessionId.trim().length === 0) throw new RpcError('cockpit/session-required', 'A target Session is required')
    if (plan.steps.some((step) => step.status === 'sent' || step.status === 'running' || step.status === 'done' || step.status === 'failed')) {
      throw new RpcError('cockpit/plan-started', 'This plan already has an executed step; its target Session is locked')
    }
    plan.sessionId = sessionId
    plan.updatedAt = new Date().toISOString()
    await this.store.put(plan)
    return plan
  }

  async updateStep(
    planId: string,
    stepId: string,
    input: { title?: string; kind?: 'shell' | 'prompt'; prompt?: string; command?: string; trigger?: PlanTrigger },
  ): Promise<Plan> {
    const plan = await this.require(planId)
    const step = plan.steps.find((candidate) => candidate.id === stepId)
    if (step === undefined) throw new RpcError('cockpit/step-not-found', 'Unknown step')
    if (step.status !== 'pending' && step.status !== 'ready') {
      throw new RpcError('cockpit/step-active', 'Only pending or ready steps can be edited')
    }
    const title = input.title?.trim()
    if (title !== undefined && title.length === 0) throw new RpcError('cockpit/step-invalid', 'Step title is required')
    if (title !== undefined) step.title = title
    if (input.kind !== undefined) {
      step.kind = input.kind
      if (input.kind === 'prompt') step.command = undefined
      else step.prompt = undefined
    }
    if (input.prompt !== undefined) step.prompt = input.prompt
    if (input.command !== undefined) step.command = input.command
    if (input.trigger !== undefined) step.trigger = input.trigger
    step.updatedAt = new Date().toISOString()
    plan.updatedAt = step.updatedAt
    await this.store.put(plan)
    return plan
  }

  async moveStep(planId: string, stepId: string, direction: -1 | 1): Promise<Plan> {
    const plan = await this.require(planId)
    const index = plan.steps.findIndex((step) => step.id === stepId)
    if (index < 0) throw new RpcError('cockpit/step-not-found', 'Unknown step')
    const step = plan.steps[index]!
    if (step.status !== 'pending' && step.status !== 'ready') {
      throw new RpcError('cockpit/step-active', 'Only pending or ready steps can be moved')
    }
    const target = index + direction
    if (target < 0 || target >= plan.steps.length) return plan
    const other = plan.steps[target]!
    if (other.status === 'running' || other.status === 'sent') {
      throw new RpcError('cockpit/step-active', 'Cannot move past an active step')
    }
    plan.steps[index] = other
    plan.steps[target] = step
    plan.steps.forEach((candidate, position) => {
      candidate.index = position
    })
    plan.updatedAt = new Date().toISOString()
    await this.store.put(plan)
    return plan
  }

  async deleteStep(planId: string, stepId: string): Promise<Plan> {
    const plan = await this.require(planId)
    const index = plan.steps.findIndex((step) => step.id === stepId)
    if (index < 0) throw new RpcError('cockpit/step-not-found', 'Unknown step')
    const step = plan.steps[index]!
    if (step.status === 'running' || step.status === 'sent') {
      throw new RpcError('cockpit/step-active', 'Stop or finish this step before deleting it')
    }
    plan.steps.splice(index, 1)
    plan.steps.forEach((candidate, position) => {
      candidate.index = position
    })
    if (plan.steps.length === 0) plan.status = 'draft'
    plan.updatedAt = new Date().toISOString()
    await this.store.put(plan)
    return plan
  }

  async delete(planId: string): Promise<void> {
    await this.store.delete(planId)
  }

  async confirm(planId: string, stepId: string): Promise<{ plan: Plan; prompt: string }> {
    return this.withLock(planId, () => this.confirmUnlocked(planId, stepId))
  }

  private async confirmUnlocked(planId: string, stepId: string): Promise<{ plan: Plan; prompt: string }> {
    const plan = await this.require(planId)
    const step = this.step(plan, stepId)
    if (step.kind !== 'prompt') throw new RpcError('cockpit/step-kind', 'Only prompt steps can be confirmed')
    if (step.status !== 'ready' && step.status !== 'awaiting-confirm') {
      throw new RpcError('cockpit/step-not-ready', 'This step is not waiting for confirmation')
    }
    if (plan.sessionId.length === 0) throw new RpcError('cockpit/session-required', 'Open a Session before confirming a prompt')
    const controller = this.runtime.ctx.get('sessionController')
    if (controller === undefined) throw new RpcError('cockpit/session-unavailable', 'sessionController is unavailable')
    const prompt = `${template(step.prompt ?? '', plan, step)}\n\n[Planner] When this step is finished, call plan_report_step with planId="${plan.id}", stepId="${step.id}", success=true and a short summary. On failure use success=false. Do not start the next plan step yourself.`
    await controller.prompt(
      {
        requestId: randomUUID(),
        sessionId: plan.sessionId,
        mode: 'queue',
        content: [{ type: 'text', text: prompt }],
      },
      new AbortController().signal,
    )
    await this.audit(plan.serverId, `[copilot] prompt ${step.title}`)
    step.status = 'sent'
    step.updatedAt = new Date().toISOString()
    plan.status = 'running'
    plan.updatedAt = step.updatedAt
    await this.store.put(plan)
    return { plan, prompt }
  }

  async run(planId: string, stepId: string): Promise<Plan> {
    return this.withLock(planId, () => this.runUnlocked(planId, stepId))
  }

  private async runUnlocked(planId: string, stepId: string): Promise<Plan> {
    const plan = await this.require(planId)
    const step = this.step(plan, stepId)
    if (step.kind !== 'shell') throw new RpcError('cockpit/step-kind', 'Only shell steps can be started')
    if (step.status !== 'ready') throw new RpcError('cockpit/step-not-ready', 'This step is not ready')
    const server = await this.runtime.store.get(plan.serverId)
    if (server === undefined) throw new RpcError('cockpit/server-not-found', 'The plan server no longer exists')
    if (server.securityMode === 'read-only') throw new RpcError('cockpit/read-only', 'This server is read-only')
    const verdict = classifyCommand(server.securityMode, step.command ?? '')
    if (verdict.action !== 'allow') throw new RpcError('cockpit/security', verdict.reason)
    const job = await this.runtime.jobs.start(this.runtime.pool, server, step.command ?? '')
    await this.audit(plan.serverId, `[copilot] ${step.command ?? ''}`)
    step.status = 'running'
    step.jobId = job.id
    step.updatedAt = new Date().toISOString()
    plan.status = 'running'
    plan.updatedAt = step.updatedAt
    await this.store.put(plan)
    return plan
  }

  async report(
    planId: string,
    stepId: string,
    success: boolean,
    summary?: string,
    exitCode?: number,
  ): Promise<Plan> {
    return this.withLock(planId, () => this.reportUnlocked(planId, stepId, success, summary, exitCode))
  }

  private async reportUnlocked(
    planId: string,
    stepId: string,
    success: boolean,
    summary?: string,
    exitCode?: number,
  ): Promise<Plan> {
    const plan = await this.require(planId)
    const step = this.step(plan, stepId)
    if (step.status === 'pending' || step.status === 'ready') {
      throw new RpcError('cockpit/step-not-started', 'Start or send this step before reporting it')
    }
    if (step.status === 'done' || step.status === 'failed' || step.status === 'skipped') {
      throw new RpcError('cockpit/step-finished', 'This step already has a terminal outcome')
    }
    step.status = success ? 'done' : 'failed'
    step.outcome = {
      ...(exitCode === undefined ? {} : { exitCode }),
      ...(summary === undefined ? {} : { summary }),
    }
    step.updatedAt = new Date().toISOString()
    const next = plan.steps.find((candidate) => candidate.status === 'pending')
    if (success) {
      if (next !== undefined && (next.trigger.kind === 'after-success' || next.trigger.kind === 'manual')) {
        next.status = 'ready'
        plan.status = 'running'
      } else if (next !== undefined) {
        plan.status = 'running'
      } else {
        plan.status = 'done'
      }
    } else {
      const recovery = plan.steps.find(
        (candidate) => candidate.status === 'pending' && candidate.trigger.kind === 'after-failure',
      )
      if (recovery !== undefined) {
        recovery.status = 'ready'
        plan.status = 'running'
      } else {
        plan.status = 'failed'
      }
    }
    plan.updatedAt = step.updatedAt
    await this.store.put(plan)
    return plan
  }

  /** Advance running plans from job outcomes, timers, and telemetry conditions. */
  async tick(): Promise<void> {
    if (this.ticking) return
    this.ticking = true
    try {
      const plans = await this.list()
      for (const plan of plans) {
        let changed = false
        const hasPending = plan.steps.some((step) => step.status === 'pending' || step.status === 'ready')
        if ((plan.status === 'done' || plan.status === 'failed') && hasPending) {
          plan.status = 'running'
          changed = true
        }
        if (plan.status !== 'running') continue
        for (const step of plan.steps) {
          if (step.status === 'running' && step.jobId !== undefined) {
            try {
              const job = await this.runtime.jobs.refresh(this.runtime.pool, step.jobId)
              if (job.status !== 'running') {
                await this.report(
                  plan.id,
                  step.id,
                  job.status === 'completed',
                  job.status,
                  job.exitCode,
                )
                changed = false
                break
              }
            } catch {
              // Job or connection is gone; leave the step running for manual review.
            }
          }
          if (step.status !== 'pending') continue
          if (step.trigger.kind === 'at') {
            const at = Date.parse(step.trigger.at)
            if (Number.isFinite(at) && at <= Date.now()) {
              step.status = 'ready'
              step.updatedAt = new Date().toISOString()
              changed = true
            }
          } else if (step.trigger.kind === 'gpu-idle') {
            const key = `${plan.id}:${step.id}`
            try {
              const snapshot = await collectMetrics(this.runtime.pool, plan.serverId)
              const target = snapshot.gpus?.find((candidate) => step.trigger.kind === 'gpu-idle' && candidate.index === step.trigger.gpuIndex)
              if (target === undefined) {
                this.holds.delete(key)
                continue
              }
              const freeMiB = (target.memoryTotal - target.memoryUsed) / (1024 * 1024)
              if (freeMiB < step.trigger.minFreeMiB) {
                this.holds.delete(key)
                continue
              }
              const started = this.holds.get(key) ?? Date.now()
              this.holds.set(key, started)
              if (Date.now() - started >= step.trigger.holdSec * 1000) {
                step.status = 'ready'
                step.updatedAt = new Date().toISOString()
                this.holds.delete(key)
                changed = true
              }
            } catch {
              this.holds.delete(key)
            }
          }
        }
        // Persist trigger transitions before Auto-Pilot reloads the plan.
        if (changed) {
          plan.updatedAt = new Date().toISOString()
          await this.store.put(plan)
          changed = false
        }
        // A step scheduled with an absolute time runs automatically when due,
        // even when Auto-Pilot is off. Prompt confirmation uses queue mode, so
        // a busy target Session receives it after its current turn.
        const scheduled = plan.steps.find((step) => step.status === 'ready' && step.trigger.kind === 'at')
        if (scheduled !== undefined && plan.status === 'running') {
          try {
            if (scheduled.kind === 'prompt') {
              await this.confirm(plan.id, scheduled.id)
              await this.audit(plan.serverId, `[scheduled] prompt ${scheduled.title}`)
            } else {
              const server = await this.runtime.store.get(plan.serverId)
              const verdict = server === undefined
                ? { action: 'deny' as const, reason: 'Server missing' }
                : classifyCommand(server.securityMode, scheduled.command ?? '')
              if (verdict.action !== 'allow') {
                plan.autopilot.armed = false
                plan.autopilot.pauseReason = verdict.reason
                plan.status = 'paused'
                changed = true
              } else {
                await this.run(plan.id, scheduled.id)
                await this.audit(plan.serverId, `[scheduled] ${scheduled.command ?? ''}`)
              }
            }
            changed = false
          } catch (error: unknown) {
            plan.autopilot.armed = false
            plan.autopilot.pauseReason = error instanceof Error ? error.message : String(error)
            plan.status = 'paused'
            changed = true
          }
          break
        }

        // Plans execute ready steps automatically. A manual trigger is the
        // explicit exception; scheduled steps were handled above.
        const ready = plan.steps.find((step) => step.status === 'ready' && step.trigger.kind !== 'manual')
        if (ready !== undefined && plan.status === 'running') {
          try {
            const nextRun = (plan.autopilot?.stepsRun ?? 0) + 1
            if (nextRun > 50) {
              plan.autopilot.armed = false
              plan.autopilot.pauseReason = 'Safety limit reached'
              plan.status = 'paused'
              changed = true
            } else if (ready.kind === 'prompt') {
              const confirmed = await this.confirm(plan.id, ready.id)
              confirmed.plan.autopilot.stepsRun = nextRun
              confirmed.plan.updatedAt = new Date().toISOString()
              await this.store.put(confirmed.plan)
              await this.audit(plan.serverId, `[auto] prompt ${ready.title}`)
              changed = false
            } else {
              const server = await this.runtime.store.get(plan.serverId)
              const verdict = server === undefined
                ? { action: 'deny' as const, reason: 'Server missing' }
                : classifyCommand(server.securityMode, ready.command ?? '')
              if (verdict.action !== 'allow') {
                plan.autopilot.armed = false
                plan.autopilot.pauseReason = verdict.reason
                plan.status = 'paused'
                changed = true
              } else {
                const ran = await this.run(plan.id, ready.id)
                ran.autopilot.stepsRun = nextRun
                ran.updatedAt = new Date().toISOString()
                await this.store.put(ran)
                await this.audit(plan.serverId, `[auto] ${ready.command ?? ''}`)
                changed = false
              }
            }
          } catch (error: unknown) {
            plan.autopilot.armed = false
            plan.autopilot.pauseReason = error instanceof Error ? error.message : String(error)
            plan.status = 'paused'
            changed = true
          }
          break
        }

        if (changed) {
          plan.updatedAt = new Date().toISOString()
          await this.store.put(plan)
        }
      }
    } finally {
      this.ticking = false
    }
  }

  private withLock<T>(planId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(planId) ?? Promise.resolve()
    const result = previous.then(operation, operation)
    this.locks.set(planId, result.then(() => undefined, () => undefined))
    return result
  }

  private normalize(plan: Plan): Plan {
    plan.autopilot ??= { armed: false, maxSteps: 2, stepsRun: 0 }
    for (const step of plan.steps) step.trigger ??= { kind: 'after-success' }
    return plan
  }

  private async require(id: string): Promise<Plan> {
    const plan = await this.store.get(id)
    if (plan === undefined) throw new RpcError('cockpit/plan-not-found', `Unknown plan ${id}`)
    return this.normalize(plan)
  }

  private step(plan: Plan, stepId: string): PlanStep {
    const step = plan.steps.find((candidate) => candidate.id === stepId)
    if (step === undefined) throw new RpcError('cockpit/step-not-found', `Unknown step ${stepId}`)
    return step
  }
}
