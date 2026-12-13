import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export interface AuditEntry {
  at: string
  serverId: string
  command: string
  exitCode: number
  redactions: number
}

function auditPath(): string {
  return join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'dsh-cockpit', 'audit.jsonl')
}

export function appendAudit(entry: AuditEntry): void {
  try {
    const path = auditPath()
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    appendFileSync(path, `${JSON.stringify(entry)}\n`, { mode: 0o600 })
    chmodSync(path, 0o600)
  } catch {
    // Auditing must not break a remote command.
  }
}

export function readAudit(limit = 100): AuditEntry[] {
  const path = auditPath()
  if (!existsSync(path)) return []
  try {
    if (statSync(path).size > 4 * 1024 * 1024) return []
    const lines = readFileSync(path, 'utf8').trim().split('\n')
    return lines
      .slice(-limit)
      .map((line) => {
        try {
          return JSON.parse(line) as AuditEntry
        } catch {
          return undefined
        }
      })
      .filter((entry): entry is AuditEntry => entry !== undefined)
      .reverse()
  } catch {
    return []
  }
}
