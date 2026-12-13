import { Client } from 'ssh2'

/** Whether the bundled ssh2 client is present. Step 2 builds the pool on it. */
export function ssh2Ready(): boolean {
  return typeof Client === 'function'
}
