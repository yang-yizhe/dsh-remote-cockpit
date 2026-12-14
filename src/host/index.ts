import { ssh2Ready } from './ssh/runtime.ts'
import { RpcError } from './errors.ts'
import { parseSshCommand, SshParseError } from './ssh/parse.ts'
import { hostKeyFingerprint, hostKeyType } from './ssh/fingerprint.ts'
import { ServerStore, parseServerDraft } from './storage.ts'
import { SshPool } from './ssh/pool.ts'
import type { SecretBundle, SecretMode, SecurityMode, ServerRecord } from '../shared/models.ts'
import { SecretStore } from './secrets/store.ts'
import { registerTools } from './tools.ts'
import { appendAudit } from './audit.ts'
import { readAudit } from './audit.ts'
import { boundOutput, redact } from './secrets/redactor.ts'
import { JobManager } from './jobs/manager.ts'
import { collectMetrics, type TelemetrySnapshot } from './telemetry/probe.ts'
import { JobStore } from './jobs/store.ts'
import { PlanStore } from './plans/store.ts'
import { Planner } from './plans/planner.ts'
import { TunnelManager, discoverServices } from './tunnels.ts'

export const inject = ['connection']

const CHANNEL = '/cockpit'
const PROTOCOL_VERSION = 1

type RpcOk = { ok: true; value: unknown }
type RpcErr = { ok: false; error: { code: string; message: string; details: Record<string, unknown> } }
type RpcResult = RpcOk | RpcErr

export interface CockpitRuntime {
  store: ServerStore
  pool: SshPool
  secrets: SecretStore
  modes: Map<string, SecurityMode>
  jobs: JobManager
  metrics: Map<string, TelemetrySnapshot[]>
  plans: Planner
  tunnels: TunnelManager
  ctx: any
}

function ok(value: unknown): RpcOk {
  return { ok: true, value }
}

function err(code: string, message: string, details: Record<string, unknown> = {}): RpcErr {
  return { ok: false, error: { code, message, details } }
}

function pickSecrets(payload: any): SecretBundle {
  const out: SecretBundle = {}
  for (const key of ['password', 'passphrase', 'jumpPassword', 'jumpPassphrase'] as const) {
    const value = payload?.[key]
    if (typeof value === 'string' && value.length > 0) out[key] = value
  }
  return out
}

function mergeSecrets(current: SecretBundle | undefined, next: SecretBundle): SecretBundle {
  return { ...current, ...next }
}

function summaryFor(runtime: CockpitRuntime, record: ServerRecord) {
  return { ...record, ...runtime.pool.status(record.id) }
}

function rememberModes(runtime: CockpitRuntime, records: readonly ServerRecord[]): void {
  for (const record of records) runtime.modes.set(record.id, record.securityMode)
}

/**
 * Dispatch one cockpit RPC request. Exported so contract tests can exercise the
 * exact handler without a browser transport.
 */
export async function handleCockpitRpc(
  ctx: any,
  method: string,
  payload: any,
  signal?: AbortSignal,
  peer?: any,
  runtime?: CockpitRuntime,
): Promise<RpcResult> {
  if (peer?.principal?.kind !== 'owner') {
    return err('cockpit/forbidden', 'Cockpit requests require owner access.')
  }
  try {
    signal?.throwIfAborted?.()
    switch (method) {
      case 'health':
        return ok({
          ok: true,
          protocol: PROTOCOL_VERSION,
          host: process.versions.electron === undefined ? 'node' : 'electron',
          ssh2: ssh2Ready(),
          storage: ctx.get('storageDomain') !== undefined,
          now: Date.now(),
        })
      case 'servers.parse':
        return ok(parseSshCommand(String(payload?.command ?? '')))
      case 'servers.overview': {
        const active = requireRuntime(runtime)
        const records = await active.store.list()
        rememberModes(active, records)
        return ok({ servers: active.pool.summarize(records) })
      }
      case 'servers.create': {
        const active = requireRuntime(runtime)
        const record = await active.store.create(parseServerDraft(payload?.draft))
        const secret = pickSecrets(payload)
        if (Object.keys(secret).length > 0) await active.secrets.set(record.id, secret)
        rememberModes(active, [record])
        return ok(summaryFor(active, record))
      }
      case 'servers.update': {
        const active = requireRuntime(runtime)
        const id = String(payload?.id ?? '')
        const record = await active.store.update(id, parseServerDraft(payload?.draft))
        if (active.pool.status(id).connection !== 'offline') await active.pool.disconnect(id)
        const secret = pickSecrets(payload)
        if (Object.keys(secret).length > 0) {
          await active.secrets.set(id, mergeSecrets(await active.secrets.get(id), secret))
        }
        rememberModes(active, [record])
        return ok(summaryFor(active, record))
      }
      case 'servers.delete': {
        const active = requireRuntime(runtime)
        const id = String(payload?.id ?? '')
        await active.pool.disconnect(id)
        await active.tunnels.closeServer(id)
        await active.secrets.delete(id)
        active.modes.delete(id)
        await active.store.remove(id)
        return ok({ deleted: true })
      }
      case 'servers.ping': {
        const active = requireRuntime(runtime)
        const id = String(payload?.id ?? '')
        const latencyMs = await active.pool.ping(id)
        return ok({ latencyMs })
      }
      case 'servers.connect': {
        const active = requireRuntime(runtime)
        const id = String(payload?.id ?? '')
        const record = await active.store.get(id)
        if (record === undefined) throw new RpcError('cockpit/server-not-found', `Unknown server ${id}`)
        const secret = mergeSecrets(await active.secrets.get(id), pickSecrets(payload))
        if (Object.keys(secret).length > 0) await active.secrets.set(id, secret)
        rememberModes(active, [record])
        await active.pool.connect(record, secret)
        void ensureJupyter(active, id).catch(() => undefined)
        return ok(summaryFor(active, record))
      }
      case 'servers.disconnect': {
        const active = requireRuntime(runtime)
        const id = String(payload?.id ?? '')
        await active.pool.disconnect(id)
        await active.tunnels.closeServer(id)
        const record = await active.store.get(id)
        return ok(record === undefined ? { connection: 'offline' } : summaryFor(active, record))
      }
      case 'servers.trust': {
        const active = requireRuntime(runtime)
        const id = String(payload?.id ?? '')
        const record = await active.store.get(id)
        if (record === undefined) throw new RpcError('cockpit/server-not-found', `Unknown server ${id}`)
        const pending = active.pool.pendingHostKey(id)
        if (pending === undefined) {
          throw new RpcError('cockpit/host-key-not-pending', 'Reconnect the server and confirm the host key again')
        }
        const host = String(payload?.host ?? '')
        const port = Number(payload?.port ?? 0)
        const fingerprint = String(payload?.fingerprint ?? '')
        if (host !== pending.host || port !== pending.port || fingerprint !== pending.fingerprint) {
          throw new RpcError('cockpit/host-key-mismatch', 'Host key details do not match the pending challenge')
        }
        await active.store.trust({
          host: pending.host,
          port: pending.port,
          fingerprint: pending.fingerprint,
          keyType: pending.keyType,
        })
        const secret = await active.secrets.get(id)
        await active.pool.connect(record, secret)
        void ensureJupyter(active, id).catch(() => undefined)
        return ok(summaryFor(active, record))
      }
      case 'metrics.get': {
        const active = requireRuntime(runtime)
        const id = String(payload?.serverId ?? '')
        if (active.pool.status(id).connection !== 'online') {
          throw new RpcError('cockpit/not-connected', 'Connect the server before reading metrics')
        }
        const snapshot = await collectMetrics(active.pool, id)
        const history = active.metrics.get(id) ?? []
        history.push(snapshot)
        if (history.length > 120) history.splice(0, history.length - 120)
        active.metrics.set(id, history)
        return ok({ snapshot, history })
      }
      case 'jobs.list': {
        const active = requireRuntime(runtime)
        const records = await active.jobs.list()
        const servers = await active.store.list()
        const aliases = new Map(servers.map((server) => [server.id, server.alias]))
        const output = []
        for (const job of records) {
          const secrets = [
            ...new Set([...active.pool.secretValues(job.serverId), ...(await active.secrets.valuesFor(job.serverId).catch(() => []))]),
          ]
          output.push({
            ...job,
            alias: aliases.get(job.serverId) ?? job.serverId,
            command: redact(job.command, secrets).text,
          })
        }
        return ok({ jobs: output })
      }
      case 'jobs.logs': {
        const active = requireRuntime(runtime)
        const result = await active.jobs.logs(active.pool, String(payload?.jobId ?? ''), Number(payload?.lines) || 200)
        const secrets = [
          ...new Set([...active.pool.secretValues(result.job.serverId), ...(await active.secrets.valuesFor(result.job.serverId).catch(() => []))]),
        ]
        const bounded = boundOutput(result.output)
        const clean = redact(bounded.text, secrets)
        return ok({ job: result.job, output: clean.text, redactions: clean.redactions, truncated: bounded.truncated })
      }
      case 'jobs.status': {
        const active = requireRuntime(runtime)
        return ok(await active.jobs.refresh(active.pool, String(payload?.jobId ?? '')))
      }
      case 'jobs.stop': {
        const active = requireRuntime(runtime)
        return ok(await active.jobs.stop(active.pool, String(payload?.jobId ?? '')))
      }
      case 'jobs.delete':
        await requireRuntime(runtime).jobs.delete(String(payload?.jobId ?? ''))
        return ok({ deleted: true })
      case 'jobs.restart': {
        const active = requireRuntime(runtime)
        const job = await active.jobs.find(String(payload?.jobId ?? ''))
        if (job === undefined) throw new RpcError('cockpit/job-not-found', 'Unknown job')
        const server = await active.store.get(job.serverId)
        if (server === undefined) throw new RpcError('cockpit/server-not-found', 'The job server no longer exists')
        return ok(await active.jobs.restart(active.pool, server, job.id))
      }
      case 'plans.list':
        return ok({ plans: await requireRuntime(runtime).plans.list() })
      case 'plans.create': {
        const active = requireRuntime(runtime)
        const plan = await active.plans.create({
          name: String(payload?.name ?? ''),
          serverId: String(payload?.serverId ?? ''),
          sessionId: String(payload?.sessionId ?? ''),
        })
        return ok({ plan })
      }
      case 'plans.addStep': {
        const active = requireRuntime(runtime)
        const plan = await active.plans.addStep(String(payload?.planId ?? ''), {
          title: String(payload?.title ?? ''),
          kind: payload?.kind === 'shell' ? 'shell' : 'prompt',
          command: typeof payload?.command === 'string' ? payload.command : undefined,
          prompt: typeof payload?.prompt === 'string' ? payload.prompt : undefined,
          trigger: payload?.trigger,
        })
        return ok({ plan })
      }
      case 'plans.resume':
        return ok({ plan: await requireRuntime(runtime).plans.resume(String(payload?.planId ?? '')) })
      case 'plans.killAll':
        await requireRuntime(runtime).plans.killAll()
        return ok({ stopped: true })
      case 'plans.suggest':
        return ok(await requireRuntime(runtime).plans.suggest(String(payload?.planId ?? '')))
      case 'plans.tick':
        await requireRuntime(runtime).plans.tick()
        return ok({ plans: await requireRuntime(runtime).plans.list() })
      case 'plans.changeSession':
        return ok({ plan: await requireRuntime(runtime).plans.changeSession(
          String(payload?.planId ?? ''),
          String(payload?.sessionId ?? ''),
        ) })
      case 'plans.updateStep':
        return ok({ plan: await requireRuntime(runtime).plans.updateStep(
          String(payload?.planId ?? ''),
          String(payload?.stepId ?? ''),
          {
            ...(typeof payload?.title === 'string' ? { title: payload.title } : {}),
            ...(payload?.kind === 'shell' || payload?.kind === 'prompt' ? { kind: payload.kind } : {}),
            ...(typeof payload?.prompt === 'string' ? { prompt: payload.prompt } : {}),
            ...(typeof payload?.command === 'string' ? { command: payload.command } : {}),
            ...(payload?.trigger === undefined ? {} : { trigger: payload.trigger }),
          },
        ) })
      case 'plans.moveStep':
        return ok({ plan: await requireRuntime(runtime).plans.moveStep(
          String(payload?.planId ?? ''),
          String(payload?.stepId ?? ''),
          Number(payload?.direction) === -1 ? -1 : 1,
        ) })
      case 'plans.deleteStep':
        return ok({ plan: await requireRuntime(runtime).plans.deleteStep(String(payload?.planId ?? ''), String(payload?.stepId ?? '')) })
      case 'plans.delete':
        await requireRuntime(runtime).plans.delete(String(payload?.planId ?? ''))
        return ok({ deleted: true })
      case 'plans.confirm':
        return ok(await requireRuntime(runtime).plans.confirm(String(payload?.planId ?? ''), String(payload?.stepId ?? '')))
      case 'plans.run':
        return ok({ plan: await requireRuntime(runtime).plans.run(String(payload?.planId ?? ''), String(payload?.stepId ?? '')) })
      case 'plans.report':
        return ok({
          plan: await requireRuntime(runtime).plans.report(
            String(payload?.planId ?? ''),
            String(payload?.stepId ?? ''),
            payload?.success === true,
            typeof payload?.summary === 'string' ? payload.summary : undefined,
            typeof payload?.exitCode === 'number' ? payload.exitCode : undefined,
          ),
        })
      case 'workspaces.resolve': {
        const registry = ctx.get('workspaceRegistry')
        if (registry?.resolveByPath === undefined) {
          throw new RpcError('cockpit/workspaces-unavailable', 'Workspace registry is unavailable')
        }
        const path = String(payload?.path ?? '')
        const workspace = await registry.resolveByPath(path)
        if (workspace === undefined) throw new RpcError('cockpit/workspace-not-found', `Unknown workspace path ${path}`)
        return ok({ id: workspace.id, path: workspace.path, title: workspace.title ?? workspace.path })
      }
      case 'files.mkdir': {
        const active = requireRuntime(runtime)
        const id = String(payload?.serverId ?? '')
        if (active.pool.status(id).connection !== 'online') {
          throw new RpcError('cockpit/not-connected', 'Connect the server before creating folders')
        }
        const path = String(payload?.path ?? '')
        const name = String(payload?.name ?? '').trim()
        const created = await active.pool.makeDirectory(id, path, name)
        appendAudit({ at: new Date().toISOString(), serverId: id, command: `[mkdir] ${created}`, exitCode: 0, redactions: 0 })
        return ok({ path: created })
      }
      case 'files.upload': {
        const active = requireRuntime(runtime)
        const id = String(payload?.serverId ?? '')
        if (active.pool.status(id).connection !== 'online') {
          throw new RpcError('cockpit/not-connected', 'Connect the server before uploading files')
        }
        const path = String(payload?.path ?? '')
        const name = String(payload?.name ?? '').trim()
        if (name.length === 0 || name.includes('/') || name === '.' || name === '..') {
          throw new RpcError('cockpit/file-invalid', 'File name must be one path segment')
        }
        const data = Buffer.from(String(payload?.data ?? ''), 'base64')
        if (data.length > 8 * 1024 * 1024) throw new RpcError('cockpit/file-too-large', 'Uploads are limited to 8 MiB')
        const target = path === '/' ? `/${name}` : `${path}/${name}`
        await active.pool.writeFile(id, target, data)
        appendAudit({ at: new Date().toISOString(), serverId: id, command: `[upload] ${target}`, exitCode: 0, redactions: 0 })
        return ok({ path: target, size: data.length })
      }
      case 'files.list': {
        const active = requireRuntime(runtime)
        const id = String(payload?.serverId ?? '')
        if (active.pool.status(id).connection !== 'online') {
          throw new RpcError('cockpit/not-connected', 'Connect the server before browsing files')
        }
        return ok(await active.pool.listDirectory(id, String(payload?.path ?? '')))
      }
      case 'files.write': {
        const active = requireRuntime(runtime)
        const id = String(payload?.serverId ?? '')
        if (active.pool.status(id).connection !== 'online') {
          throw new RpcError('cockpit/not-connected', 'Connect the server before editing files')
        }
        const record = await active.store.get(id)
        if (record?.securityMode === 'read-only') throw new RpcError('cockpit/read-only', 'This server is read-only')
        const path = String(payload?.path ?? '')
        const content = String(payload?.content ?? '')
        const size = Buffer.byteLength(content, 'utf8')
        if (path.length === 0) throw new RpcError('cockpit/file-invalid', 'A file path is required')
        if (size > 1024 * 1024) throw new RpcError('cockpit/file-too-large', 'Editing is limited to 1 MiB')
        await active.pool.writeTextFile(id, path, content)
        appendAudit({ at: new Date().toISOString(), serverId: id, command: `[write] ${path}`, exitCode: 0, redactions: 0 })
        return ok({ path, size })
      }
      case 'files.read': {
        const active = requireRuntime(runtime)
        const id = String(payload?.serverId ?? '')
        if (active.pool.status(id).connection !== 'online') {
          throw new RpcError('cockpit/not-connected', 'Connect the server before reading files')
        }
        const path = String(payload?.path ?? '')
        const result = await active.pool.readTextFile(id, path)
        appendAudit({
          at: new Date().toISOString(),
          serverId: id,
          command: `[file] ${path}`,
          exitCode: 0,
          redactions: 0,
        })
        return ok(result)
      }
      case 'tunnels.jupyter': {
        const active = requireRuntime(runtime)
        const id = String(payload?.serverId ?? '')
        if (active.pool.status(id).connection !== 'online') {
          throw new RpcError('cockpit/not-connected', 'Connect the server before opening Jupyter')
        }
        const jupyter = await ensureJupyter(active, id)
        if (jupyter === undefined) throw new RpcError('cockpit/jupyter-not-found', 'No Jupyter server was found on this host')
        return ok(jupyter)
      }
      case 'tunnels.list':
        return ok({ tunnels: requireRuntime(runtime).tunnels.list() })
      case 'tunnels.discover': {
        const active = requireRuntime(runtime)
        const id = String(payload?.serverId ?? '')
        if (active.pool.status(id).connection !== 'online') {
          throw new RpcError('cockpit/not-connected', 'Connect the server before discovering services')
        }
        return ok({ services: await discoverServices(active.pool, id) })
      }
      case 'tunnels.open': {
        const active = requireRuntime(runtime)
        const id = String(payload?.serverId ?? '')
        if (active.pool.status(id).connection !== 'online') {
          throw new RpcError('cockpit/not-connected', 'Connect the server before opening a tunnel')
        }
        const tunnel = await active.tunnels.open(id, Number(payload?.remotePort), String(payload?.remoteHost ?? '127.0.0.1'))
        let url = tunnel.url
        try {
          const services = await discoverServices(active.pool, id)
          const match = services.find((service) => service.port === Number(payload?.remotePort))
          if (match?.token !== undefined) {
            const base = tunnel.url.replace(/\/$/, '')
            const path = (match.path ?? '/').startsWith('/') ? (match.path ?? '/') : `/${match.path}`
            url = `${base}${path}?token=${encodeURIComponent(match.token)}`
          }
        } catch {
          // Discovery is best-effort; the local port still opens.
        }
        return ok({ ...tunnel, url })
      }
      case 'tunnels.openReverse': {
        const active = requireRuntime(runtime)
        const serverId = String(payload?.serverId ?? '')
        if (active.pool.status(serverId).connection !== 'online') {
          throw new RpcError('cockpit/not-connected', 'Connect the server before adding a reverse tunnel')
        }
        const remotePort = Number(payload?.remotePort)
        const localHost = String(payload?.localHost ?? '127.0.0.1')
        const localPort = Number(payload?.localPort)
        if (!Number.isInteger(remotePort) || remotePort < 1 || remotePort > 65535 ||
            !Number.isInteger(localPort) || localPort < 1 || localPort > 65535) {
          throw new RpcError('cockpit/tunnel-invalid', 'Ports must be 1-65535')
        }
        await active.pool.openReverse(serverId, remotePort, localHost, localPort)
        return ok({ serverId, remotePort, localHost, localPort })
      }
      case 'tunnels.closeReverse':
        await requireRuntime(runtime).pool.closeReverse(String(payload?.serverId ?? ''), Number(payload?.remotePort))
        return ok({ closed: true })
      case 'tunnels.close':
        await requireRuntime(runtime).tunnels.close(String(payload?.tunnelId ?? ''))
        return ok({ closed: true })
      case 'security.status':
        return ok(requireRuntime(runtime).secrets.status())
      case 'security.setMode': {
        const active = requireRuntime(runtime)
        const mode = String(payload?.mode ?? '')
        if (mode !== 'memory' && mode !== 'vault' && mode !== 'credentials') {
          throw new RpcError('cockpit/mode-invalid', `Unknown secret mode ${mode}`)
        }
        const passphrase = typeof payload?.passphrase === 'string' ? payload.passphrase : undefined
        return ok(await active.secrets.setMode(mode as SecretMode, passphrase))
      }
      case 'security.unlock': {
        const active = requireRuntime(runtime)
        return ok(await active.secrets.unlock(String(payload?.passphrase ?? '')))
      }
      case 'security.lock':
        return ok(requireRuntime(runtime).secrets.lock())
      case 'security.audit':
        return ok({ entries: readAudit(Math.min(500, Math.max(1, Number(payload?.limit) || 100))) })
      default:
        return err('cockpit/unknown-method', `Unknown endpoint: ${method}`)
    }
  } catch (error: unknown) {
    if (signal?.aborted) throw error
    if (error instanceof RpcError) return err(error.code, error.message, error.details)
    if (error instanceof SshParseError) return err('cockpit/parse-failed', error.message)
    return err('cockpit/request-failed', error instanceof Error ? error.message : String(error))
  }
}

const jupyterCache = new Map<string, { value: any; at: number }>()
const jupyterPending = new Map<string, Promise<any | undefined>>()
const JUPYTER_TTL_MS = 5 * 60_000

async function ensureJupyter(active: CockpitRuntime, serverId: string): Promise<any | undefined> {
  const cached = jupyterCache.get(serverId)
  if (cached !== undefined && Date.now() - cached.at < JUPYTER_TTL_MS &&
      active.tunnels.list().some((tunnel) => tunnel.id === cached.value.id)) {
    return cached.value
  }
  const pending = jupyterPending.get(serverId)
  if (pending !== undefined) return pending
  const task = (async () => {
    const services = await discoverServices(active.pool, serverId)
    const jupyter = services.find((service) => service.kind === 'jupyter')
    if (jupyter === undefined) return undefined
    let tunnel = active.tunnels.list().find(
      (candidate) => candidate.serverId === serverId && candidate.remotePort === jupyter.port,
    )
    if (tunnel === undefined) tunnel = await active.tunnels.open(serverId, jupyter.port)
    const base = tunnel.url.replace(/\/$/, '')
    const path = (jupyter.path ?? '/').startsWith('/') ? (jupyter.path ?? '/') : `/${jupyter.path}`
    const url = jupyter.token === undefined ? tunnel.url : `${base}${path}?token=${encodeURIComponent(jupyter.token)}`
    const value = { ...tunnel, url }
    jupyterCache.set(serverId, { value, at: Date.now() })
    return value
  })()
  jupyterPending.set(serverId, task)
  try {
    return await task
  } finally {
    jupyterPending.delete(serverId)
  }
}

function requireRuntime(runtime: CockpitRuntime | undefined): CockpitRuntime {
  if (runtime === undefined) throw new RpcError('cockpit/runtime-unavailable', 'Cockpit runtime is not initialized')
  return runtime
}

/**
 * Host half. Step 1 is the installable shell; Step 2 replaces the empty
 * registration point with the server registry, SSH pool, and telemetry.
 */
export function apply(ctx: any): void {
  ctx.logger?.info?.('dsh-remote-cockpit: host loaded')
  const store = new ServerStore(ctx)
  const pool = new SshPool(ctx, store)
  const runtime: CockpitRuntime = {
    store,
    pool,
    secrets: new SecretStore(ctx),
    modes: new Map(),
    jobs: new JobManager(new JobStore(ctx)),
    metrics: new Map(),
    plans: undefined as unknown as Planner,
    tunnels: new TunnelManager(pool),
    ctx,
  }
  runtime.plans = new Planner(new PlanStore(ctx), runtime)
  registerTools(ctx, runtime)
  const timer = setInterval(() => {
    void runtime.plans.tick().catch((error: unknown) => {
      ctx.logger?.warn?.(`dsh-remote-cockpit: planner tick failed: ${String(error)}`)
    })
  }, 5000)
  ctx.effect(() => () => {
    clearInterval(timer)
    runtime.secrets.dispose()
    runtime.modes.clear()
    runtime.metrics.clear()
    return Promise.all([
      runtime.plans.dispose(),
      runtime.tunnels.closeAll(),
      runtime.jobs.dispose(),
      pool.dispose(),
      store.close(),
    ]).then(() => undefined)
  }, 'dsh-remote-cockpit: shutdown')
  const mountRpc = (connection: any): void => {
    const dispose = connection.rpc.handle(
      CHANNEL,
      (method: string, payload: unknown, signal: AbortSignal, peer: any) =>
        handleCockpitRpc(ctx, method, payload, signal, peer, runtime),
    )
    ctx.effect(() => () => {
      void dispose()
    }, 'dsh-remote-cockpit: RPC channel')
  }
  // Desktop hosts may not expose `webServer` at all; RPC channels only need
  // it when the Host actually serves the Web UI. Wait for it when present,
  // but keep the plugin (and its tools) active either way.
  const mountWhenReady = (): void => {
    if (ctx.get('webServer') === undefined) return
    mountRpc(ctx.connection)
  }
  if (ctx.get('webServer') === undefined) {
    ctx.inject(['webServer'], () => mountWhenReady())
  } else {
    mountWhenReady()
  }
}

export { parseSshCommand } from './ssh/parse.ts'
export { hostKeyFingerprint, hostKeyType } from './ssh/fingerprint.ts'
export { SshPool } from './ssh/pool.ts'
export { SecretStore } from './secrets/store.ts'
export { boundOutput, redact, sanitizeOutput } from './secrets/redactor.ts'
export { classifyCommand } from './security/policy.ts'
export { appendAudit, readAudit } from './audit.ts'
export { collectMetrics } from './telemetry/probe.ts'
export { JobManager } from './jobs/manager.ts'
export { Planner } from './plans/planner.ts'
export { TunnelManager, discoverServices } from './tunnels.ts'
