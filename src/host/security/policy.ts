import type { SecurityMode } from '../../shared/models.ts'

export type CommandDecision = 'allow' | 'ask' | 'deny'

export interface CommandVerdict {
  action: CommandDecision
  reason: string
}

const HIGH_RISK = [
  /\brm\s+-(?:rf|fr)\b/i,
  /\bmkfs(?:\.\w+)?\b/i,
  /\bdd\s+[^\n]*of=\/dev\//i,
  /\b(?:reboot|shutdown|poweroff)\b/i,
  /\bkill\s+-9\b/i,
  /\bpkill\b/i,
  /\bchmod\s+777\b/i,
  /\bchown\s+-R\b/i,
  />\s*\/etc\//,
  /\bsystemctl\s+(?:stop|disable)\b/i,
  /\bdocker\s+(?:rm|rmi)\b/i,
  /\bcrontab\s+-r\b/i,
  /:\(\)\s*\{/,
]

/** Decide how a remote command is admitted under one server's security mode. */
export function classifyCommand(mode: SecurityMode, command: string): CommandVerdict {
  if (mode === 'read-only') {
    return { action: 'deny', reason: 'This server is in read-only mode; remote execution is disabled.' }
  }
  if (mode === 'yolo') return { action: 'allow', reason: 'YOLO mode allows the command.' }
  const matched = HIGH_RISK.find((pattern) => pattern.test(command))
  if (matched !== undefined) {
    return {
      action: 'ask',
      reason: `High-risk remote command: ${command.slice(0, 200)}`,
    }
  }
  return { action: 'allow', reason: 'Safe-guard mode allows ordinary commands.' }
}
