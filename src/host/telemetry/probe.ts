import type { SshPool } from '../ssh/pool.ts'

export interface GpuMetric {
  index: number
  name: string
  utilization: number
  memoryTotal: number
  memoryUsed: number
  temperatureC?: number
  powerW?: number
}

export interface TelemetrySnapshot {
  serverId: string
  at: string
  os: string
  uptimeSec?: number
  load?: [number, number, number]
  cpuPercent?: number
  memory?: { total: number; used: number; available: number; swapTotal: number; swapUsed: number }
  disks: Array<{ mount: string; total: number; used: number; available: number; percent: number }>
  gpus?: GpuMetric[]
  network?: { rxBytesPerSec: number; txBytesPerSec: number }
  unknownLines?: string[]
}

const previousCpu = new Map<string, { total: number; idle: number }>()
const previousNet = new Map<string, { rx: number; tx: number; at: number }>()

const PROBE = [
  'echo "##os"',
  'uname -s 2>/dev/null',
  'echo "##uptime"',
  'cat /proc/uptime 2>/dev/null',
  'echo "##now"',
  'date +%s 2>/dev/null',
  'echo "##pid1start"',
  'stat -c %Y /proc/1 2>/dev/null',
  'echo "##load"',
  'cat /proc/loadavg 2>/dev/null',
  'echo "##cpu"',
  "grep '^cpu ' /proc/stat 2>/dev/null",
  'echo "##mem"',
  'free -b 2>/dev/null',
  'echo "##disk"',
  'df -Pk -x tmpfs -x devtmpfs -x squashfs 2>/dev/null | head -n 40',
  'echo "##net"',
  'cat /proc/net/dev 2>/dev/null',
  'echo "##gpu"',
  'command -v nvidia-smi >/dev/null 2>&1 && nvidia-smi --query-gpu=index,name,utilization.gpu,memory.total,memory.used,temperature.gpu,power.draw --format=csv,noheader,nounits 2>/dev/null',
  'echo "##end"',
].join('; ')

function sections(text: string): Record<string, string[]> {
  const result: Record<string, string[]> = {}
  let current = 'head'
  result[current] = []
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('##')) {
      current = line.slice(2).trim()
      result[current] = []
      continue
    }
    result[current]?.push(line)
  }
  return result
}

function numbers(line: string): number[] {
  return line.trim().split(/\s+/).map(Number).filter((value) => Number.isFinite(value))
}

function parseMemory(lines: string[]): TelemetrySnapshot['memory'] {
  const mem = lines.find((line) => line.startsWith('Mem:'))
  const swap = lines.find((line) => line.startsWith('Swap:'))
  if (mem === undefined) return undefined
  const values = numbers(mem)
  if (values.length < 3) return undefined
  const swapValues = swap === undefined ? [] : numbers(swap)
  return {
    total: values[0] ?? 0,
    used: values[1] ?? 0,
    available: values[5] ?? values[2] ?? 0,
    swapTotal: swapValues[0] ?? 0,
    swapUsed: swapValues[1] ?? 0,
  }
}

function parseDisks(lines: string[]): TelemetrySnapshot['disks'] {
  const disks: TelemetrySnapshot['disks'] = []
  const seen = new Set<string>()
  for (const line of lines.slice(1)) {
    const fields = line.trim().split(/\s+/)
    if (fields.length < 6) continue
    const mount = fields.slice(5).join(' ')
    if (mount.endsWith('/shm') || /^\/(etc|dev|proc|sys|run)(\/|$)/.test(mount)) continue
    if (seen.has(mount)) continue
    const total = Number(fields[1]) * 1024
    const used = Number(fields[2]) * 1024
    const available = Number(fields[3]) * 1024
    if (!Number.isFinite(total) || total <= 0) continue
    seen.add(mount)
    disks.push({
      mount,
      total,
      used,
      available,
      percent: Math.round((used / total) * 100),
    })
  }
  // Data mounts are more useful than the container root; show them first.
  return disks.sort((a, b) => (a.mount === '/' ? 1 : 0) - (b.mount === '/' ? 1 : 0) || a.mount.localeCompare(b.mount))
}

function parseNetwork(serverId: string, lines: string[]): TelemetrySnapshot['network'] {
  let rx = 0
  let tx = 0
  let found = false
  for (const line of lines) {
    const match = /^\s*([^:]+):\s*(.*)$/.exec(line)
    if (match === null) continue
    const name = match[1]!.trim()
    if (name === 'lo') continue
    const fields = match[2]!.trim().split(/\s+/).map(Number)
    if (fields.length < 9) continue
    rx += fields[0] ?? 0
    tx += fields[8] ?? 0
    found = true
  }
  if (!found) return undefined
  const now = Date.now()
  const previous = previousNet.get(serverId)
  previousNet.set(serverId, { rx, tx, at: now })
  if (previous === undefined || now <= previous.at) return undefined
  const seconds = (now - previous.at) / 1000
  return {
    rxBytesPerSec: Math.max(0, Math.round((rx - previous.rx) / seconds)),
    txBytesPerSec: Math.max(0, Math.round((tx - previous.tx) / seconds)),
  }
}

function parseGpus(lines: string[]): TelemetrySnapshot['gpus'] {
  const gpus: GpuMetric[] = []
  for (const line of lines) {
    if (!line.includes(',')) continue
    const parts = line.split(',').map((part) => part.trim())
    const index = Number(parts[0])
    if (!Number.isFinite(index)) continue
    gpus.push({
      index,
      name: parts[1] ?? `GPU ${index}`,
      utilization: Number(parts[2]) || 0,
      memoryTotal: (Number(parts[3]) || 0) * 1024 * 1024,
      memoryUsed: (Number(parts[4]) || 0) * 1024 * 1024,
      ...(Number.isFinite(Number(parts[5])) ? { temperatureC: Number(parts[5]) } : {}),
      ...(Number.isFinite(Number(parts[6])) ? { powerW: Number(parts[6]) } : {}),
    })
  }
  return gpus.length > 0 ? gpus : undefined
}

export async function collectMetrics(pool: SshPool, serverId: string): Promise<TelemetrySnapshot> {
  const result = await pool.exec(serverId, PROBE, 12_000)
  const parsed = sections(result.stdout)
  const os = parsed.os?.[0]?.trim() || 'unknown'
  const hostUptime = numbers(parsed.uptime?.[0] ?? '')[0]
  const remoteNow = numbers(parsed.now?.[0] ?? '')[0]
  const pid1Start = numbers(parsed.pid1start?.[0] ?? '')[0]
  const uptime = remoteNow !== undefined && pid1Start !== undefined && pid1Start > 0
    ? Math.max(0, remoteNow - pid1Start)
    : hostUptime
  const loadValues = numbers(parsed.load?.[0] ?? '').slice(0, 3)
  const load = loadValues.length === 3 ? (loadValues as [number, number, number]) : undefined

  const cpuLine = parsed.cpu?.[0]
  let cpuPercent: number | undefined
  if (cpuLine !== undefined) {
    const values = numbers(cpuLine.replace(/^cpu\s+/, ''))
    if (values.length >= 4) {
      const total = values.reduce((sum, value) => sum + value, 0)
      const idle = (values[3] ?? 0) + (values[4] ?? 0)
      const previous = previousCpu.get(serverId)
      if (previous !== undefined && total > previous.total) {
        const totalDelta = total - previous.total
        const idleDelta = idle - previous.idle
        cpuPercent = Math.max(0, Math.min(100, Math.round((1 - idleDelta / totalDelta) * 100)))
      }
      previousCpu.set(serverId, { total, idle })
    }
  }

  const unknownLines = [
    ...(parsed.uptime ?? []).filter((line) => line.trim().length > 0 && !line.includes('.')).slice(0, 2),
  ]

  const memory = parseMemory(parsed.mem ?? [])
  const gpus = parseGpus(parsed.gpu ?? [])
  const network = parseNetwork(serverId, parsed.net ?? [])
  return {
    serverId,
    at: new Date().toISOString(),
    os,
    ...(uptime === undefined ? {} : { uptimeSec: uptime }),
    ...(load === undefined ? {} : { load }),
    ...(cpuPercent === undefined ? {} : { cpuPercent }),
    ...(memory === undefined ? {} : { memory }),
    disks: parseDisks(parsed.disk ?? []),
    ...(gpus === undefined ? {} : { gpus }),
    ...(network === undefined ? {} : { network }),
    ...(unknownLines.length === 0 ? {} : { unknownLines }),
  }
}
