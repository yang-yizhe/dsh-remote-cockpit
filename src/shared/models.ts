export type SecurityMode = 'read-only' | 'safe-guard' | 'yolo'
export type SecretMode = 'memory' | 'vault' | 'credentials'
export type AuthKind = 'password' | 'key' | 'agent'
export type ConnectionState = 'offline' | 'connecting' | 'online' | 'lost'

export interface AuthSpec {
  kind: AuthKind
  keyPath?: string
  hasPassphrase?: boolean
}

export interface JumpSpec {
  host: string
  port: number
  username: string
  auth: AuthSpec
}

export interface ServerRecord {
  id: string
  alias: string
  group?: string
  host: string
  port: number
  username: string
  auth: AuthSpec
  jump?: JumpSpec
  tags: string[]
  securityMode: SecurityMode
  createdAt: string
  lastConnectedAt?: string
}

export interface ServerSummary extends ServerRecord {
  connection: ConnectionState
  latencyMs?: number
  error?: string
}

export interface ParsedSsh {
  host: string
  port: number
  username: string
  keyPath?: string
  jump?: { host: string; port: number; username: string }
  warnings: string[]
}

export interface SecretBundle {
  password?: string
  passphrase?: string
  jumpPassword?: string
  jumpPassphrase?: string
}

export interface HostKeyInfo {
  host: string
  port: number
  fingerprint: string
  keyType: string
}

export interface ServerDraft {
  alias: string
  group?: string
  host: string
  port: number
  username: string
  auth: AuthSpec
  jump?: JumpSpec
  tags?: string[]
  securityMode?: SecurityMode
}

export type PlanStatus = 'draft' | 'running' | 'paused' | 'done' | 'failed'
export type PlanStepKind = 'shell' | 'prompt'
export type PlanStepStatus = 'pending' | 'ready' | 'awaiting-confirm' | 'sent' | 'running' | 'done' | 'failed' | 'skipped'

export type PlanTrigger =
  | { kind: 'after-success' }
  | { kind: 'after-failure' }
  | { kind: 'manual' }
  | { kind: 'at'; at: string }
  | { kind: 'gpu-idle'; gpuIndex: number; minFreeMiB: number; holdSec: number }

export interface PlanStep {
  id: string
  index: number
  title: string
  kind: PlanStepKind
  command?: string
  prompt?: string
  status: PlanStepStatus
  trigger: PlanTrigger
  jobId?: string
  outcome?: { exitCode?: number; summary?: string }
  updatedAt: string
}

export interface PlanAutopilot {
  armed: boolean
  maxSteps: number
  stepsRun: number
  pauseReason?: string
}

export interface Plan {
  id: string
  name: string
  serverId: string
  sessionId: string
  mode: 'copilot' | 'autopilot'
  status: PlanStatus
  autopilot: PlanAutopilot
  steps: PlanStep[]
  createdAt: string
  updatedAt: string
}
