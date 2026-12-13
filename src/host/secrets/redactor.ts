export interface RedactionResult {
  text: string
  redactions: number
}

const PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, label: 'private-key' },
  { re: /\bssh-(?:rsa|ed25519|dss) AAAA[0-9A-Za-z+/=]{20,}/g, label: 'public-key' },
  { re: /\bAKIA[0-9A-Z]{16}\b/g, label: 'aws-key' },
  { re: /\bsk-[A-Za-z0-9_-]{16,}\b/g, label: 'api-key' },
  { re: /\bghp_[A-Za-z0-9]{20,}\b/g, label: 'github-token' },
  { re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, label: 'slack-token' },
  { re: /(https?:\/\/[^\s:/@]+):[^\s@/]+@/g, label: 'url-userinfo' },
  { re: /\b(password|passwd|passphrase|token|secret|api[_-]?key)\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi, label: 'assignment' },
]

/** Remove ANSI escapes and dangerous control characters from remote output. */
export function sanitizeOutput(text: string): string {
  return text
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
}

/** Redact known secret values and recognizable credential shapes. */
export function redact(text: string, secrets: readonly string[] = []): RedactionResult {
  let redactions = 0
  let output = sanitizeOutput(text)
  const ordered = [...secrets].filter((value) => value.length > 0).sort((a, b) => b.length - a.length)
  for (const secret of ordered) {
    if (!output.includes(secret)) continue
    const parts = output.split(secret)
    redactions += parts.length - 1
    output = parts.join('[REDACTED]')
  }
  for (const pattern of PATTERNS) {
    output = output.replace(pattern.re, (_match, ...args) => {
      redactions += 1
      if (pattern.label === 'assignment') {
        const key = String(args[0] ?? 'secret')
        return `${key}=[REDACTED]`
      }
      return '[REDACTED]'
    })
  }
  return { text: output, redactions }
}

/** Bound one remote stream before it reaches the model. */
export function boundOutput(text: string, maxBytes = 256 * 1024): { text: string; truncated: boolean } {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return { text, truncated: false }
  const buffer = Buffer.from(text, 'utf8').subarray(0, maxBytes)
  return { text: `${buffer.toString('utf8')}\n[TRUNCATED]`, truncated: true }
}
