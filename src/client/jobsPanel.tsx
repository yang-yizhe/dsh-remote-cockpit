import { useEffect, useState, type CSSProperties } from 'react'

type Call = (method: string, payload?: unknown) => Promise<any>
type Translate = (key: string) => string

interface JobView {
  id: string
  serverId: string
  alias?: string
  command: string
  logPath: string
  status: 'running' | 'completed' | 'failed' | 'killed' | 'unknown'
  exitCode?: number
  startedAt: string
  endedAt?: string
}

const box: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10 }
const row: CSSProperties = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }
const card: CSSProperties = {
  border: '1px solid rgba(127,127,127,.28)',
  borderRadius: 8,
  padding: 12,
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
}
const button: CSSProperties = {
  border: '1px solid rgba(127,127,127,.45)',
  borderRadius: 6,
  background: 'transparent',
  color: 'inherit',
  padding: '5px 9px',
  cursor: 'pointer',
  fontSize: 12,
}
const mono: CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 12,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  maxHeight: 240,
  overflow: 'auto',
  border: '1px solid rgba(127,127,127,.25)',
  borderRadius: 6,
  padding: 8,
}

const color = (status: JobView['status']): string =>
  status === 'running'
    ? '#2da44e'
    : status === 'completed'
      ? '#1f6feb'
      : status === 'failed'
        ? '#cf222e'
        : status === 'killed'
          ? '#bf8700'
          : 'inherit'

export function JobsPanel({ call, t, active }: { call: Call; t: Translate; active: boolean }) {
  const [jobs, setJobs] = useState<JobView[]>([])
  const [selected, setSelected] = useState<string | undefined>(undefined)
  const [logs, setLogs] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = async () => {
    try {
      const result = await call('jobs.list', {})
      const next: JobView[] = result?.jobs ?? []
      setJobs(next)
      setSelected((current) =>
        current !== undefined && next.some((job) => job.id === current) ? current : next[0]?.id,
      )
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  useEffect(() => {
    if (!active) return
    let stopped = false
    const tick = () => {
      if (!stopped) void refresh()
    }
    tick()
    const timer = setInterval(tick, 3000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [active, call])

  const run = async (method: string, payload: Record<string, unknown>) => {
    setBusy(true)
    setNotice('')
    try {
      await call(method, payload)
      await refresh()
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const loadLogs = async (jobId: string) => {
    setSelected(jobId)
    setBusy(true)
    try {
      const result = await call('jobs.logs', { jobId, lines: 400 })
      setLogs(result?.output ?? '')
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section style={box}>
      <div style={row}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>{t('jobsTitle')}</span>
        <button style={button} disabled={busy} onClick={() => void refresh()}>{t('refresh')}</button>
        {notice.length > 0 && <span style={{ fontSize: 11, opacity: 0.7 }}>{notice}</span>}
      </div>
      {jobs.length === 0 && (
        <div style={{ border: '1px dashed rgba(127,127,127,.35)', borderRadius: 8, padding: 22, fontSize: 13, opacity: 0.75 }}>
          {t('jobsEmpty')}
        </div>
      )}
      {jobs.map((job) => (
        <div style={card} key={job.id}>
          <div style={{ ...row, justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ color: color(job.status), fontWeight: 600 }}>{job.status}</span>
              <span style={{ fontSize: 12, opacity: 0.65 }}>{job.alias ?? job.serverId}</span>
              <span style={{ fontSize: 12, opacity: 0.5 }}>{job.id}</span>
            </div>
            <div style={row}>
              <button style={button} disabled={busy} onClick={() => void loadLogs(job.id)}>{t('logs')}</button>
              {job.status === 'running' && (
                <button style={button} disabled={busy} onClick={() => void run('jobs.stop', { jobId: job.id })}>{t('stop')}</button>
              )}
              <button style={button} disabled={busy} onClick={() => void run('jobs.restart', { jobId: job.id })}>{t('restart')}</button>
              {job.status !== 'running' && (
                <button
                  style={button}
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Delete this job record?')) void run('jobs.delete', { jobId: job.id })
                  }}
                >
                  {t('delete')}
                </button>
              )}
            </div>
          </div>
          <div style={{ ...mono, maxHeight: 64 }}>{job.command}</div>
          <div style={{ fontSize: 11, opacity: 0.55 }}>
            {job.startedAt}
            {job.exitCode === undefined ? '' : ` · exit ${job.exitCode}`}
            {job.endedAt === undefined ? '' : ` · ${job.endedAt}`}
            {' · '}{job.logPath}
          </div>
          {selected === job.id && logs.length > 0 && <div style={mono}>{logs}</div>}
        </div>
      ))}
    </section>
  )
}
