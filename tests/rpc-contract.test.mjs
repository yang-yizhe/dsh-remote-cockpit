import assert from 'node:assert/strict'
import test from 'node:test'
import { handleCockpitRpc } from '../dist/host/index.js'

const ctx = { get: () => undefined }
const owner = { principal: { kind: 'owner' } }
const stranger = { principal: { kind: 'other' } }

test('health is owner-only and reports the protocol', async () => {
  const result = await handleCockpitRpc(ctx, 'health', {}, undefined, owner)
  assert.equal(result.ok, true)
  assert.equal(result.value.ok, true)
  assert.equal(result.value.protocol, 1)
  assert.equal(result.value.ssh2, true)
})

test('non-owner is rejected', async () => {
  const result = await handleCockpitRpc(ctx, 'health', {}, undefined, stranger)
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'cockpit/forbidden')
})

test('unknown endpoint is a stable error', async () => {
  const result = await handleCockpitRpc(ctx, 'does.not.exist', {}, undefined, owner)
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'cockpit/unknown-method')
})

test('aborted signal rejects instead of returning a value', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(() => handleCockpitRpc(ctx, 'health', {}, controller.signal, owner))
})
