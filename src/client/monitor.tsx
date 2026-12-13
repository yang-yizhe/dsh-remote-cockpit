import { useEffect, useState, type CSSProperties } from 'react'
import type { GpuMetric, TelemetrySnapshot } from '../host/telemetry/probe.ts'

type Call = (method: string, payload?: unknown) => Promise<any>
type Translate = (key: string) => string

const grid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
  gap: 12,
}
const card: CSSProperties = {
  border: '1px solid rgba(127,127,127,.28)',
  borderRadius: 8,
  padding: 14,
  minHeight: 96,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
}
const hero: CSSProperties = {
  ...card,
  minHeight: 176,
  gap: 10,
}
const label: CSSProperties = { fontSize: 12, opacity: 0.65, textTransform: 'uppercase', letterSpacing: '.04em' }
const value: CSSProperties = { fontSize: 22, fontWeight: 600, letterSpacing: '-.02em' }
const heroValue: CSSProperties = { fontSize: 32, fontWeight: 650, letterSpacing: '-.04em', lineHeight: 1.1 }
const bar: CSSProperties = { height: 6, borderRadius: 3, background: 'rgba(127,127,127,.18)', overflow: 'hidden' }
const fill = (percent: number): CSSProperties => ({
  height: '100%',
  width: `${Math.max(0, Math.min(100, percent))}%`,
  background: percent >= 90 ? '#cf222e' : percent >= 75 ? '#bf8700' : 'currentColor',
  opacity: 0.45,
})
const warn = (percent: number): CSSProperties => ({
  color: percent >= 90 ? '#cf222e' : percent >= 75 ? '#bf8700' : 'inherit',
})
const hint: CSSProperties = { fontSize: 11, opacity: 0.55 }
const button: CSSProperties = {
  border: '1px solid rgba(127,127,127,.45)',
  borderRadius: 6,
  background: 'transparent',
  color: 'inherit',
  padding: '5px 9px',
  cursor: 'pointer',
  fontSize: 12,
}

function bytes(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  let index = 0
  let number = value
  while (number >= 1024 && index < units.length - 1) {
    number /= 1024
    index += 1
  }
  return `${number.toFixed(number >= 100 ? 0 : 1)} ${units[index]}`
}

function duration(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '—'
  const total = Math.floor(seconds)
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

function clock(iso: string | undefined): string {
  if (iso === undefined) return ''
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function UsageChart({ points, times }: { points: number[]; times: string[] }) {
  const width = 600
  const height = 118
  const left = 0
  const right = width
  const top = 4
  const bottom = height - 4
  const usable = points.length >= 2 ? points.slice(-120) : []
  const yFor = (percent: number): number => bottom - (Math.max(0, Math.min(100, percent)) / 100) * (bottom - top)
  const path = usable
    .map((point, index) => {
      const x = left + (index / Math.max(1, usable.length - 1)) * (right - left)
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${yFor(point).toFixed(1)}`
    })
    .join(' ')
  const area = usable.length === 0
    ? ''
    : `${path} L${right},${bottom} L${left},${bottom} Z`
  const firstTime = clock(times[0])
  const lastTime = clock(times[times.length - 1])
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', fontSize: 10, opacity: 0.45, height: 118, width: 30, textAlign: 'right' }}>
        {[100, 80, 60, 40, 20, 0].map((tick) => <span key={tick}>{tick}%</span>)}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" aria-hidden>
          {[0, 20, 40, 60, 80, 100].map((tick) => (
            <line key={tick} x1={0} x2={width} y1={yFor(tick)} y2={yFor(tick)} stroke="currentColor" strokeWidth={0.6} opacity={0.14} />
          ))}
          {usable.length >= 2 && <path d={area} fill="currentColor" opacity={0.06} />}
          {usable.length >= 2 && <path d={path} fill="none" stroke="currentColor" strokeWidth={1.8} opacity={0.7} />}
          {usable.length < 2 && (
            <text x={width / 2} y={height / 2} textAnchor="middle" fill="currentColor" opacity={0.35} fontSize={12}>collecting…</text>
          )}
        </svg>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, opacity: 0.4 }}>
          <span>{firstTime}</span>
          <span>{lastTime}</span>
        </div>
      </div>
    </div>
  )
}

function GpuHero({ gpu, history, t }: { gpu: GpuMetric; history: TelemetrySnapshot[]; t: Translate }) {
  const memoryPercent = gpu.memoryTotal > 0 ? (gpu.memoryUsed / gpu.memoryTotal) * 100 : 0
  const points = history
    .map((entry) => entry.gpus?.find((candidate) => candidate.index === gpu.index)?.utilization)
    .filter((entry): entry is number => typeof entry === 'number')
  return (
    <div style={hero}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={label}>{`${t('gpu')} ${gpu.index} · ${gpu.name}`}</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ ...heroValue, ...warn(gpu.utilization) }}>{gpu.utilization}%</div>
            <div style={hint}>
              {gpu.temperatureC === undefined ? '' : `${gpu.temperatureC}°C`}
              {gpu.powerW === undefined ? '' : ` · ${gpu.powerW} W`}
              {` · ${bytes(gpu.memoryUsed)} / ${bytes(gpu.memoryTotal)} (${memoryPercent.toFixed(0)}%)`}
            </div>
          </div>
        </div>
        <div style={{ alignSelf: 'center', minWidth: 160 }}>
          <div style={bar}><div style={fill(gpu.utilization)} /></div>
        </div>
      </div>
      <UsageChart points={points} times={history.map((entry) => entry.at)} />
    </div>
  )
}

export function Monitor({
  call,
  t,
  serverId,
  online,
  active,
}: {
  call: Call
  t: Translate
  serverId: string | undefined
  online: boolean
  active: boolean
}) {
  const [snapshot, setSnapshot] = useState<TelemetrySnapshot | undefined>(undefined)
  const [history, setHistory] = useState<TelemetrySnapshot[]>([])
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!active || !online || serverId === undefined) return
    let stopped = false
    let inFlight = false
    const tick = async () => {
      if (inFlight) return
      inFlight = true
      try {
        const result = await call('metrics.get', { serverId })
        if (stopped) return
        setSnapshot(result?.snapshot)
        setHistory(result?.history ?? [])
        setError('')
      } catch (caught: unknown) {
        if (!stopped) setError(caught instanceof Error ? caught.message : String(caught))
      } finally {
        inFlight = false
      }
    }
    void tick()
    const timer = setInterval(() => void tick(), 2500)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [active, online, serverId, call])

  if (!online) {
    return (
      <div style={{ border: '1px dashed rgba(127,127,127,.35)', borderRadius: 8, padding: 22, fontSize: 13, opacity: 0.75 }}>
        {t('monitorEmpty')}
      </div>
    )
  }

  const memory = snapshot?.memory
  const memoryPercent = memory === undefined || memory.total === 0 ? 0 : (memory.used / memory.total) * 100
  const cpuPercent = snapshot?.cpuPercent
  const cpuHistory = history
    .map((entry) => entry.cpuPercent)
    .filter((entry): entry is number => typeof entry === 'number')
  const times = history.map((entry) => entry.at)

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
        <div style={{ fontSize: 15, fontWeight: 600 }}>{t('monitorTitle')}</div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {error.length > 0 && <span style={{ fontSize: 11, opacity: 0.7 }}>{error}</span>}
          <button
            style={button}
            onClick={() => {
              void navigator.clipboard?.writeText(JSON.stringify(snapshot ?? {}, null, 2))
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }}
          >
            {copied ? t('copied') : t('copySnapshot')}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={hero}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={label}>{t('cpu')}</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ ...heroValue, ...(cpuPercent === undefined ? {} : warn(cpuPercent)) }}>{cpuPercent === undefined ? '—' : `${cpuPercent}%`}</div>
                <div style={hint}>{snapshot?.load === undefined ? '—' : `load ${snapshot.load.map((n) => n.toFixed(2)).join(' / ')}`}</div>
              </div>
            </div>
            <div style={{ alignSelf: 'center', minWidth: 160 }}>
              <div style={bar}><div style={fill(cpuPercent ?? 0)} /></div>
            </div>
          </div>
          <UsageChart points={cpuHistory} times={times} />
        </div>

        {snapshot?.gpus?.map((gpu) => <GpuHero key={gpu.index} gpu={gpu} history={history} t={t} />)}
      </div>

      <div style={grid}>
        <div style={card}>
          <div style={label}>{t('memory')}</div>
          <div style={{ ...value, ...(memory === undefined ? {} : warn(memoryPercent)) }}>{memory === undefined ? '—' : `${memoryPercent.toFixed(0)}%`}</div>
          <div style={bar}><div style={fill(memoryPercent)} /></div>
          <div style={hint}>
            {memory === undefined ? '—' : `${bytes(memory.used)} / ${bytes(memory.total)}`}
            {memory === undefined || memory.swapTotal === 0 ? '' : ` · swap ${bytes(memory.swapUsed)}`}
          </div>
        </div>
        {snapshot?.disks.map((disk) => (
          <div style={card} key={disk.mount}>
            <div style={label}>{`${t('disk')} · ${disk.mount}`}</div>
            <div style={{ ...value, ...warn(disk.percent) }}>{disk.percent}%</div>
            <div style={bar}><div style={fill(disk.percent)} /></div>
            <div style={hint}>{`${bytes(disk.used)} / ${bytes(disk.total)}`}</div>
          </div>
        ))}
        {snapshot?.network !== undefined && (
          <div style={card}>
            <div style={label}>{t('network')}</div>
            <div style={value}>{`${bytes(snapshot.network.rxBytesPerSec)}/s`}</div>
            <div style={hint}>{`↓ ${bytes(snapshot.network.rxBytesPerSec)}/s · ↑ ${bytes(snapshot.network.txBytesPerSec)}/s`}</div>
          </div>
        )}
        <div style={card}>
          <div style={label}>{t('uptime')}</div>
          <div style={value}>{duration(snapshot?.uptimeSec)}</div>
          <div style={hint}>{snapshot?.os ?? '—'}</div>
        </div>
      </div>
      <div style={{ fontSize: 11, opacity: 0.5 }}>{snapshot?.at === undefined ? '' : `${t('lastUpdate')}: ${snapshot.at}`}</div>
    </section>
  )
}
