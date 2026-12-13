import { useEffect, useState, type CSSProperties } from 'react'
import type { GpuMetric, TelemetrySnapshot } from '../host/telemetry/probe.ts'

type Call = (method: string, payload?: unknown) => Promise<any>
type Translate = (key: string) => string

const grid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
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
const label: CSSProperties = { fontSize: 12, opacity: 0.65, textTransform: 'uppercase', letterSpacing: '.04em' }
const value: CSSProperties = { fontSize: 22, fontWeight: 600, letterSpacing: '-.02em' }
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
const gpuCard: CSSProperties = { ...card, minHeight: 120 }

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

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) {
    return <div style={{ ...bar, height: 34, opacity: 0.5 }} />
  }
  const width = 240
  const height = 34
  const path = points
    .map((value, index) => {
      const x = (index / (points.length - 1)) * width
      const y = height - (Math.max(0, Math.min(100, value)) / 100) * height
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={34} preserveAspectRatio="none" aria-hidden>
      <path d={path} fill="none" stroke="currentColor" strokeWidth={1.5} opacity={0.65} />
    </svg>
  )
}

function GpuBlock({ gpu, t }: { gpu: GpuMetric; t: Translate }) {
  const memoryPercent = gpu.memoryTotal > 0 ? (gpu.memoryUsed / gpu.memoryTotal) * 100 : 0
  return (
    <div style={gpuCard}>
      <div style={label}>{`${t('gpu')} ${gpu.index} · ${gpu.name}`}</div>
      <div style={{ ...value, ...warn(gpu.utilization) }}>{gpu.utilization}%</div>
      <div style={bar}><div style={fill(gpu.utilization)} /></div>
      <div style={hint}>{`${bytes(gpu.memoryUsed)} / ${bytes(gpu.memoryTotal)} (${memoryPercent.toFixed(0)}%)`}</div>
      <div style={hint}>
        {gpu.temperatureC === undefined ? '' : `${gpu.temperatureC}°C`}
        {gpu.powerW === undefined ? '' : ` · ${gpu.powerW} W`}
      </div>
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
  const cpuHistory = history
    .map((entry) => entry.cpuPercent)
    .filter((entry): entry is number => typeof entry === 'number')
  const cpuPercent = snapshot?.cpuPercent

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
      <div style={grid}>
        <div style={card}>
          <div style={label}>{t('cpu')}</div>
          <div style={{ ...value, ...(cpuPercent === undefined ? {} : warn(cpuPercent)) }}>{cpuPercent === undefined ? '—' : `${cpuPercent}%`}</div>
          <Sparkline points={cpuHistory} />
          <div style={hint}>{snapshot?.load === undefined ? '—' : `load ${snapshot.load.map((n) => n.toFixed(2)).join(' / ')}`}</div>
        </div>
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
      {snapshot?.gpus !== undefined && snapshot.gpus.length > 0 && (
        <div style={grid}>
          {snapshot.gpus.map((gpu) => <GpuBlock key={gpu.index} gpu={gpu} t={t} />)}
        </div>
      )}
      <div style={{ fontSize: 11, opacity: 0.5 }}>{snapshot?.at === undefined ? '' : `${t('lastUpdate')}: ${snapshot.at}`}</div>
    </section>
  )
}
