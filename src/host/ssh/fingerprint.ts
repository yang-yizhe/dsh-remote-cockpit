import { createHash } from 'node:crypto'

/** OpenSSH-style SHA256 fingerprint without the trailing base64 padding. */
export function hostKeyFingerprint(key: Buffer): string {
  return `SHA256:${createHash('sha256').update(key).digest('base64').replace(/=+$/, '')}`
}

/** Read the SSH key algorithm from the key blob's leading length-prefixed name. */
export function hostKeyType(key: Buffer): string {
  if (key.length < 4) return 'unknown'
  const length = key.readUInt32BE(0)
  if (length <= 0 || length > 64 || key.length < 4 + length) return 'unknown'
  return key.subarray(4, 4 + length).toString('ascii')
}
