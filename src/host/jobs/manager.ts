import { randomUUID } from 'node:crypto'
import type { ServerRecord } from '../../shared/models.ts'
import type { SshPool } from '../ssh/pool.ts'
import { JobStore } from './store.ts'

export type JobStatus = 'running' | 'completed' | 'failed' | 'killed' | 'unknown'

export interface JobRecord {
  id: string
  serverId: string
  command: string
  logPath: string
  statusPath: string
  tmuxSession: string
  mode: 'tmux' | 'nohup'
  pid?: number
  status: JobStatus
  exitCode?: number
  startedAt: string
  endedAt?: string
}

function quote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

/**
 * Durable remote job runner: tmux when available, nohup otherwise. Job
 * records are persisted in the `cockpit_jobs` domain so a DSH restart can
 * reattach by tmux session name or status file.
 */
export class JobManager {
  private readonly jobs = new Map<string, JobRecord>()
  private hydrated = false

  constructor(private readonly store?: JobStore) {}

  async list(): Promise<JobRecord[]> {
    await this.hydrate()
    return [...this.jobs.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  }

  get(id: string): JobRecord | undefined {
    return this.jobs.get(id)
  }

  async find(id: string): Promise<JobRecord | undefined> {
    await this.hydrate()
    return this.jobs.get(id)
  }

  async start(pool: SshPool, server: ServerRecord, command: string, cwd?: string): Promise<JobRecord> {
    await this.hydrate()
    const id = `job-${randomUUID()}`
    const name = `dsh-${id}`
    const base = `$HOME/.dsh-cockpit/jobs/${id}`
    const logPath = `${base}.log`
    const statusPath = `${base}.status`
    const scriptPath = `${base}.sh`
    const script = [
      cwd === undefined || cwd.length === 0 ? 'cd "$HOME" || exit 97' : `cd ${quote(cwd)} || exit 97`,
      command,
      'code=$?',
      `echo "$code" > "${statusPath}"`,
      'exit "$code"',
      '',
    ].join('\n')
    const encoded = Buffer.from(script, 'utf8').toString('base64')
    const remote = [
      'mkdir -p "$HOME/.dsh-cockpit/jobs"',
      `printf %s ${quote(encoded)} | base64 -d > "${scriptPath}"`,
      `if command -v tmux >/dev/null 2>&1; then tmux new-session -d -s ${name} "sh ${scriptPath} > ${logPath} 2>&1" && echo tmux && tmux list-panes -t ${name} -F '#{pane_pid}' | head -n 1; else nohup sh "${scriptPath}" > "${logPath}" 2>&1 & echo nohup:$!; fi`,
    ].join('; ')
    const result = await pool.exec(server.id, remote, 20_000)
    const lines = result.stdout.trim().split(/\r?\n/).filter((line) => line.length > 0)
    const mode: JobRecord['mode'] = lines[0]?.trim() === 'tmux' ? 'tmux' : 'nohup'
    const pidText = mode === 'tmux'
      ? lines[1]
      : lines[0]?.includes(':') ? lines[0].split(':')[1] : lines[0]
    const pid = Number(pidText)
    const record: JobRecord = {
      id,
      serverId: server.id,
      command,
      logPath,
      statusPath,
      tmuxSession: name,
      mode,
      ...(Number.isInteger(pid) && pid > 0 ? { pid } : {}),
      status: 'running',
      startedAt: new Date().toISOString(),
    }
    this.jobs.set(id, record)
    await this.store?.put(record)
    return record
  }

  async logs(pool: SshPool, id: string, lines = 200): Promise<{ job: JobRecord; output: string }> {
    await this.hydrate()
    const job = this.require(id)
    const count = Math.min(2000, Math.max(1, Math.floor(lines)))
    const result = await pool.exec(job.serverId, `tail -n ${count} "${job.logPath}" 2>/dev/null`, 15_000)
    return { job, output: result.stdout }
  }

  async refresh(pool: SshPool, id: string): Promise<JobRecord> {
    await this.hydrate()
    const job = this.require(id)
    if (job.status !== 'running') return job
    const check =
      job.mode === 'tmux'
        ? `tmux has-session -t ${job.tmuxSession} 2>/dev/null && echo running || (cat "${job.statusPath}" 2>/dev/null || echo unknown)`
        : job.pid === undefined
          ? `cat "${job.statusPath}" 2>/dev/null || echo unknown`
          : `if kill -0 ${job.pid} 2>/dev/null; then echo running; else cat "${job.statusPath}" 2>/dev/null || echo unknown; fi`
    const result = await pool.exec(job.serverId, check, 10_000)
    const value = result.stdout.trim()
    if (value === 'running') return job
    const code = Number(value)
    job.status = Number.isFinite(code) ? (code === 0 ? 'completed' : 'failed') : 'unknown'
    if (Number.isFinite(code)) job.exitCode = code
    job.endedAt = new Date().toISOString()
    await this.store?.put(job)
    return job
  }

  async stop(pool: SshPool, id: string): Promise<JobRecord> {
    await this.hydrate()
    const job = this.require(id)
    if (job.status !== 'running') return job
    if (job.mode === 'tmux') {
      await pool.exec(job.serverId, `tmux kill-session -t ${job.tmuxSession} 2>/dev/null; true`, 10_000)
    } else if (job.pid !== undefined) {
      await pool.exec(
        job.serverId,
        `kill -TERM ${job.pid} 2>/dev/null; sleep 1; kill -KILL ${job.pid} 2>/dev/null; true`,
        10_000,
      )
    }
    job.status = 'killed'
    job.endedAt = new Date().toISOString()
    await this.store?.put(job)
    return job
  }

  async delete(id: string): Promise<void> {
    await this.hydrate()
    const job = this.require(id)
    if (job.status === 'running') throw new Error('Stop the job before deleting it')
    this.jobs.delete(id)
    await this.store?.remove(id)
  }

  async restart(pool: SshPool, server: ServerRecord, id: string): Promise<JobRecord> {
    await this.hydrate()
    const old = this.require(id)
    return this.start(pool, server, old.command)
  }

  async dispose(): Promise<void> {
    await this.store?.close()
  }

  private async hydrate(): Promise<void> {
    if (this.hydrated) return
    this.hydrated = true
    if (this.store === undefined) return
    for (const record of await this.store.list()) this.jobs.set(record.id, record)
  }

  private require(id: string): JobRecord {
    const job = this.jobs.get(id)
    if (job === undefined) throw new Error(`Unknown job ${id}`)
    return job
  }
}
