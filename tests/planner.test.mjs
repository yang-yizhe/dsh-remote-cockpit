import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Planner } from '../dist/host/index.js'

process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'cockpit-planner-test-'))

function fakeStore() {
  const map = new Map()
  return {
    list: async () => [...map.values()],
    get: async (id) => map.get(id),
    put: async (plan) => { map.set(plan.id, plan) },
    delete: async (id) => { map.delete(id) },
    close: async () => undefined,
  }
}

test('plan confirms a prompt through sessionController and advances', async () => {
  const prompts = []
  const ctx = {
    get: (name) => name === 'sessionController'
      ? { prompt: async (request) => { prompts.push(request); return { accepted: true } } }
      : undefined,
  }
  const store = fakeStore()
  const runtime = {
    ctx,
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async () => ({ id: 'job-1' }) },
    pool: {},
  }
  const planner = new Planner(store, runtime)
  const plan = await planner.create({ name: 'demo', serverId: 'srv-1', sessionId: 'session-1' })
  const withFirst = await planner.addStep(plan.id, { title: 'Step 1', kind: 'prompt', prompt: 'analyze {{plan.name}}' })
  assert.equal(withFirst.steps[0].status, 'ready')
  await planner.addStep(plan.id, { title: 'Step 2', kind: 'prompt', prompt: 'continue' })

  const confirmed = await planner.confirm(plan.id, withFirst.steps[0].id)
  assert.match(confirmed.prompt, /^analyze demo/)
  assert.match(confirmed.prompt, /plan_report_step/)
  assert.equal(prompts.length, 1)
  assert.equal(prompts[0].sessionId, 'session-1')
  assert.equal(confirmed.plan.steps[0].status, 'sent')

  const reported = await planner.report(plan.id, withFirst.steps[0].id, true)
  assert.equal(reported.steps[0].status, 'done')
  assert.equal(reported.steps[1].status, 'ready')
  assert.equal(reported.status, 'running')
})

test('shell step starts a job and failure stops the plan', async () => {
  const started = []
  const runtime = {
    ctx: { get: () => undefined },
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async (_pool, _server, command) => { started.push(command); return { id: 'job-1' } } },
    pool: {},
  }
  const planner = new Planner(fakeStore(), runtime)
  const plan = await planner.create({ name: 'run', serverId: 'srv-1', sessionId: 's1' })
  const withStep = await planner.addStep(plan.id, { title: 'Train', kind: 'shell', command: 'python train.py' })
  const ran = await planner.run(plan.id, withStep.steps[0].id)
  assert.equal(ran.steps[0].status, 'running')
  assert.deepEqual(started, ['python train.py'])
  const failed = await planner.report(plan.id, withStep.steps[0].id, false, 'OOM')
  assert.equal(failed.steps[0].status, 'failed')
  assert.equal(failed.status, 'failed')
})

test('at trigger becomes ready on tick', async () => {
  const store = fakeStore()
  const runtime = {
    ctx: { get: () => ({ prompt: async () => ({ accepted: true }) }) },
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async () => ({ id: 'job-1' }) },
    pool: {},
  }
  const planner = new Planner(store, runtime)
  const plan = await planner.create({ name: 'timed', serverId: 'srv-1', sessionId: 's1' })
  const first = await planner.addStep(plan.id, { title: 'first', kind: 'prompt', prompt: 'a', trigger: { kind: 'manual' } })
  await planner.addStep(plan.id, {
    title: 'later',
    kind: 'prompt',
    prompt: 'b',
    trigger: { kind: 'at', at: new Date(Date.now() - 1000).toISOString() },
  })
  await planner.confirm(plan.id, first.steps[0].id)
  await planner.report(plan.id, first.steps[0].id, true)
  const before = await planner.get(plan.id)
  assert.equal(before.steps[1].status, 'pending')
  await planner.tick()
  const after = await planner.get(plan.id)
  assert.equal(after.steps[1].status, 'sent')
})

test('after-failure trigger recovers after a failed step', async () => {
  const store = fakeStore()
  const runtime = {
    ctx: { get: () => undefined },
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async () => ({ id: 'job-1' }) },
    pool: {},
  }
  const planner = new Planner(store, runtime)
  const plan = await planner.create({ name: 'recover', serverId: 'srv-1', sessionId: 's1' })
  const first = await planner.addStep(plan.id, { title: 'train', kind: 'shell', command: 'false' })
  await planner.addStep(plan.id, { title: 'fallback', kind: 'prompt', prompt: 'b', trigger: { kind: 'after-failure' } })
  await planner.run(plan.id, first.steps[0].id)
  const failed = await planner.report(plan.id, first.steps[0].id, false)
  assert.equal(failed.status, 'running')
  assert.equal(failed.steps[1].status, 'ready')
})

const GPU_PROBE = `##os
Linux
##uptime
1.0 0.0
##load
0.1 0.1 0.1
##cpu
cpu  10 0 10 80 0 0 0
##mem
Mem: 1000 500 500 0 0 500
Swap: 0 0 0
##disk
Filesystem 1024-blocks Used Available Capacity Mounted on
/dev/x 1000 100 900 10% /
##gpu
0, RTX 4090, 10, 24564, 1000, 40, 100
##end`

test('gpu-idle trigger requires the hold time', async () => {
  const store = fakeStore()
  const runtime = {
    ctx: { get: () => ({ prompt: async () => ({ accepted: true }) }) },
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async () => ({ id: 'job-1' }) },
    pool: { exec: async () => ({ stdout: GPU_PROBE, stderr: '', code: 0 }) },
  }
  const planner = new Planner(store, runtime)
  const plan = await planner.create({ name: 'gpu', serverId: 'srv-1', sessionId: 's1' })
  const first = await planner.addStep(plan.id, { title: 'first', kind: 'shell', command: 'true' })
  await planner.addStep(plan.id, {
    title: 'gpu wait',
    kind: 'prompt',
    prompt: 'go',
    trigger: { kind: 'gpu-idle', gpuIndex: 0, minFreeMiB: 1000, holdSec: 1 },
  })
  await planner.run(plan.id, first.steps[0].id)
  await planner.report(plan.id, first.steps[0].id, true)
  await planner.tick()
  assert.equal((await planner.get(plan.id)).steps[1].status, 'pending')
  await new Promise((resolve) => setTimeout(resolve, 1100))
  await planner.tick()
  assert.equal((await planner.get(plan.id)).steps[1].status, 'sent')
})

test('plans auto-send ready prompts without an arming step', async () => {
  const store = fakeStore()
  const prompts = []
  const runtime = {
    ctx: { get: () => ({ prompt: async (request) => { prompts.push(request); return { accepted: true } } }) },
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async () => ({ id: 'job-1' }) },
    pool: {},
  }
  const planner = new Planner(store, runtime)
  const plan = await planner.create({ name: 'auto', serverId: 'srv-1', sessionId: 's1' })
  await planner.addStep(plan.id, { title: 'go', kind: 'prompt', prompt: 'auto prompt', trigger: { kind: 'after-success' } })
  await planner.tick()
  assert.equal(prompts.length, 1)
  const after = await planner.get(plan.id)
  assert.equal(after.steps[0].status, 'sent')
  assert.equal(after.autopilot.stepsRun, 1)
  assert.equal(after.status, 'running')
})

test('manual trigger is not auto-consumed', async () => {
  const store = fakeStore()
  const prompts = []
  const runtime = {
    ctx: { get: () => ({ prompt: async (request) => { prompts.push(request); return { accepted: true } } }) },
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async () => ({ id: 'job-1' }) },
    pool: {},
  }
  const planner = new Planner(store, runtime)
  const plan = await planner.create({ name: 'manual', serverId: 'srv-1', sessionId: 's1' })
  await planner.addStep(plan.id, { title: 'hold', kind: 'prompt', prompt: 'wait', trigger: { kind: 'manual' } })
  await planner.tick()
  assert.equal(prompts.length, 0)
  assert.equal((await planner.get(plan.id)).steps[0].status, 'ready')
})

test('safety reset disarms plans after a host restart', async () => {
  const store = fakeStore()
  const runtime = {
    ctx: { get: () => undefined },
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async () => ({ id: 'job-1' }) },
    pool: {},
  }
  const planner = new Planner(store, runtime)
  const plan = await planner.create({ name: 'reset', serverId: 'srv-1', sessionId: 's1' })
  await planner.addStep(plan.id, { title: 'later', kind: 'prompt', prompt: 'x' })
  await planner.arm(plan.id, 3)
  const restarted = new Planner(store, runtime)
  await restarted.safetyReset()
  const after = await restarted.get(plan.id)
  assert.equal(after.autopilot.armed, false)
  assert.equal(after.status, 'paused')
})

test('suggest sends a plan-review prompt to the target session', async () => {
  const prompts = []
  const runtime = {
    ctx: { get: () => ({ prompt: async (request) => { prompts.push(request); return { accepted: true } } }) },
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async () => ({ id: 'job-1' }) },
    pool: {},
  }
  const planner = new Planner(fakeStore(), runtime)
  const plan = await planner.create({ name: 'suggest', serverId: 'srv-1', sessionId: 's1' })
  await planner.suggest(plan.id)
  assert.equal(prompts.length, 1)
  assert.match(prompts[0].content[0].text, /plan_get_status/)
  assert.equal(prompts[0].sessionId, 's1')
})

test('deletes a pending step and reindexes the rest', async () => {
  const store = fakeStore()
  const runtime = {
    ctx: { get: () => undefined },
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async () => ({ id: 'job-1' }) },
    pool: {},
  }
  const planner = new Planner(store, runtime)
  const plan = await planner.create({ name: 'delete-step', serverId: 'srv-1', sessionId: 's1' })
  const first = await planner.addStep(plan.id, { title: 'one', kind: 'prompt', prompt: 'a', trigger: { kind: 'manual' } })
  await planner.addStep(plan.id, { title: 'two', kind: 'prompt', prompt: 'b', trigger: { kind: 'manual' } })
  const updated = await planner.deleteStep(plan.id, first.steps[0].id)
  assert.equal(updated.steps.length, 1)
  assert.equal(updated.steps[0].index, 0)
  assert.equal(updated.steps[0].title, 'two')
})

test('updates and reorders pending steps', async () => {
  const store = fakeStore()
  const runtime = {
    ctx: { get: () => undefined },
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async () => ({ id: 'job-1' }) },
    pool: {},
  }
  const planner = new Planner(store, runtime)
  const plan = await planner.create({ name: 'edit-steps', serverId: 'srv-1', sessionId: 's1' })
  const first = await planner.addStep(plan.id, { title: 'one', kind: 'prompt', prompt: 'a', trigger: { kind: 'manual' } })
  const second = await planner.addStep(plan.id, { title: 'two', kind: 'prompt', prompt: 'b', trigger: { kind: 'manual' } })
  const edited = await planner.updateStep(plan.id, first.steps[0].id, {
    title: 'one-edited',
    prompt: 'changed',
    trigger: { kind: 'after-success' },
  })
  assert.equal(edited.steps[0].title, 'one-edited')
  assert.equal(edited.steps[0].prompt, 'changed')
  const moved = await planner.moveStep(plan.id, first.steps[0].id, 1)
  assert.equal(moved.steps[0].title, 'two')
  assert.equal(moved.steps[1].title, 'one-edited')
  assert.equal(moved.steps[1].index, 1)
})

test('changes the target session only before a step executes', async () => {
  const store = fakeStore()
  const runtime = {
    ctx: { get: () => ({ prompt: async () => ({ accepted: true }) }) },
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async () => ({ id: 'job-1' }) },
    pool: {},
  }
  const planner = new Planner(store, runtime)
  const plan = await planner.create({ name: 'reassign', serverId: 'srv-1', sessionId: 's1' })
  const step = await planner.addStep(plan.id, { title: 'go', kind: 'prompt', prompt: 'a', trigger: { kind: 'manual' } })
  const changed = await planner.changeSession(plan.id, 's2')
  assert.equal(changed.sessionId, 's2')
  await planner.confirm(plan.id, step.steps[0].id)
  await assert.rejects(() => planner.changeSession(plan.id, 's3'))
})

test('scheduled steps at a past time auto-send without Auto-Pilot', async () => {
  const store = fakeStore()
  const prompts = []
  const runtime = {
    ctx: { get: () => ({ prompt: async (request) => { prompts.push(request); return { accepted: true } } }) },
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async () => ({ id: 'job-1' }) },
    pool: {},
  }
  const planner = new Planner(store, runtime)
  const plan = await planner.create({ name: 'scheduled', serverId: 'srv-1', sessionId: 's1' })
  await planner.addStep(plan.id, {
    title: 'nightly',
    kind: 'prompt',
    prompt: 'run the nightly eval',
    trigger: { kind: 'at', at: new Date(Date.now() - 1000).toISOString() },
  })
  await planner.tick()
  assert.equal(prompts.length, 1)
  assert.match(prompts[0].content[0].text, /nightly eval/)
  assert.equal((await planner.get(plan.id)).steps[0].status, 'sent')
})

test('adding a step after the plan finished reopens it', async () => {
  const store = fakeStore()
  const runtime = {
    ctx: { get: () => ({ prompt: async () => ({ accepted: true }) }) },
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async () => ({ id: 'job-1' }) },
    pool: {},
  }
  const planner = new Planner(store, runtime)
  const plan = await planner.create({ name: 'reopen', serverId: 'srv-1', sessionId: 's1' })
  const first = await planner.addStep(plan.id, { title: 'one', kind: 'prompt', prompt: 'a', trigger: { kind: 'manual' } })
  await planner.confirm(plan.id, first.steps[0].id)
  await planner.report(plan.id, first.steps[0].id, true)
  assert.equal((await planner.get(plan.id)).status, 'done')
  const reopened = await planner.addStep(plan.id, {
    title: 'later',
    kind: 'prompt',
    prompt: 'b',
    trigger: { kind: 'at', at: new Date(Date.now() + 60000).toISOString() },
  })
  assert.equal(reopened.status, 'running')
})

test('resumes a paused plan', async () => {
  const store = fakeStore()
  const runtime = {
    ctx: { get: () => ({ prompt: async () => ({ accepted: true }) }) },
    store: { get: async () => ({ id: 'srv-1', securityMode: 'safe-guard' }) },
    jobs: { start: async () => ({ id: 'job-1' }) },
    pool: {},
  }
  const planner = new Planner(store, runtime)
  const plan = await planner.create({ name: 'resume', serverId: 'srv-1', sessionId: 's1' })
  await planner.addStep(plan.id, { title: 'x', kind: 'prompt', prompt: 'x', trigger: { kind: 'manual' } })
  await planner.killAll()
  assert.equal((await planner.get(plan.id)).status, 'paused')
  const resumed = await planner.resume(plan.id)
  assert.equal(resumed.status, 'running')
  assert.equal(resumed.autopilot.pauseReason, undefined)
})
