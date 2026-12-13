import type { ParsedSsh } from '../../shared/models.ts'

export class SshParseError extends Error {}

function tokenize(input: string): string[] {
  const tokens: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  let escaped = false
  for (const character of input) {
    if (escaped) {
      current += character
      escaped = false
      continue
    }
    if (character === '\\' && quote !== "'") {
      escaped = true
      continue
    }
    if (quote !== null) {
      if (character === quote) quote = null
      else current += character
      continue
    }
    if (character === '"' || character === "'") {
      quote = character
      continue
    }
    if (/\s/.test(character)) {
      if (current.length > 0) {
        tokens.push(current)
        current = ''
      }
      continue
    }
    current += character
  }
  if (quote !== null) throw new SshParseError('Unterminated quote in SSH command')
  if (escaped) current += '\\'
  if (current.length > 0) tokens.push(current)
  return tokens
}

function parseDestination(value: string, defaultUser: string): { host: string; port?: number; username: string } {
  const at = value.lastIndexOf('@')
  const username = at >= 0 ? value.slice(0, at) : defaultUser
  const rest = at >= 0 ? value.slice(at + 1) : value
  if (rest.length === 0) throw new SshParseError('SSH command has no host')
  // Support host:port for convenience; IPv6 literals require ssh:// or -p.
  const match = /^([^:]+):(\d+)$/.exec(rest)
  if (match !== null) {
    return { host: match[1]!, port: Number(match[2]), username }
  }
  return { host: rest, username }
}

function parseJump(value: string, defaultUser: string): { host: string; port: number; username: string } {
  const first = value.split(',')[0]!
  const parsed = parseDestination(first, defaultUser)
  return { host: parsed.host, port: parsed.port ?? 22, username: parsed.username }
}

/**
 * Parse one pasted SSH command without executing anything.
 * Supports `-p`, `-l`, `-i`, `-J`, `user@host`, `host:port`, and `ssh://`.
 */
export function parseSshCommand(input: string, defaultUser = process.env.USER ?? 'root'): ParsedSsh {
  const text = input.trim()
  if (text.length === 0) throw new SshParseError('SSH command is empty')
  const warnings: string[] = []

  if (/^ssh:\/\//i.test(text)) {
    let url: URL
    try {
      url = new URL(text)
    } catch {
      throw new SshParseError('Invalid ssh:// URL')
    }
    if (url.hostname.length === 0) throw new SshParseError('ssh:// URL has no host')
    return {
      host: url.hostname,
      port: url.port.length > 0 ? Number(url.port) : 22,
      username: decodeURIComponent(url.username) || defaultUser,
      warnings,
    }
  }

  const tokens = tokenize(text)
  if (tokens[0] === 'ssh' || tokens[0] === 'ssh.exe') tokens.shift()
  let port: number | undefined
  let username: string | undefined
  let keyPath: string | undefined
  let jump: { host: string; port: number; username: string } | undefined
  let destination: string | undefined

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!
    if (token === '--') {
      destination = tokens[index + 1]
      break
    }
    if (token === '-p') {
      const value = tokens[index + 1]
      if (value === undefined || !/^\d+$/.test(value)) throw new SshParseError('-p needs a numeric port')
      port = Number(value)
      index += 1
      continue
    }
    if (token === '-l') {
      username = tokens[index + 1]
      if (username === undefined) throw new SshParseError('-l needs a user')
      index += 1
      continue
    }
    if (token === '-i') {
      keyPath = tokens[index + 1]
      if (keyPath === undefined) throw new SshParseError('-i needs a key path')
      index += 1
      continue
    }
    if (token === '-J') {
      const value = tokens[index + 1]
      if (value === undefined) throw new SshParseError('-J needs a jump host')
      jump = parseJump(value, defaultUser)
      index += 1
      continue
    }
    if (token === '-o') {
      index += 1
      warnings.push('Ignored -o option; configure it in ~/.ssh/config')
      continue
    }
    if (token === '-L' || token === '-R' || token === '-D') {
      index += 1
      warnings.push(`Ignored ${token} tunnel option; use the Cockpit tunnel panel`)
      continue
    }
    if (token.startsWith('-')) {
      if (token === '-v' || token === '-4' || token === '-6' || token === '-A' || token === '-T' || token === '-q') {
        continue
      }
      warnings.push(`Ignored unknown option ${token}`)
      continue
    }
    if (destination === undefined) destination = token
    else warnings.push(`Ignored extra argument ${token}`)
  }

  if (destination === undefined) throw new SshParseError('SSH command has no destination')
  const parsed = parseDestination(destination, username ?? defaultUser)
  return {
    host: parsed.host,
    port: port ?? parsed.port ?? 22,
    username: username ?? parsed.username,
    ...(keyPath === undefined ? {} : { keyPath }),
    ...(jump === undefined ? {} : { jump }),
    warnings,
  }
}
