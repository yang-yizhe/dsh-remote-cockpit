import assert from 'node:assert/strict'
import test from 'node:test'
import { JobManager, collectMetrics } from '../dist/host/index.js'

const PROBE_OUTPUT = `##os
Linux
##uptime
123.45 0.00
##now
100000
##pid1start
92800
##load
0.10 0.20 0.30 1/100 123
##cpu
cpu  100 0 100 800 0 0 0
##mem
              total        used        free      shared  buff/cache   available
Mem:     1000000000 400000000 500000000 0 100000000 600000000
Swap:    200000000 100000000 100000000
##disk
Filesystem 1024-blocks Used Available Capacity Mounted on
/dev/sda1 1000000 400000 600000 40% /
##gpu
0, NVIDIA GeForce RTX 4090, 82, 24564, 19400, 65, 320.5
##end`

test('parses a telemetry probe snapshot', async () => {
  const pool = { exec: async () => ({ stdout: PROBE_OUTPUT, stderr: '', code: 0 }) }
  const snapshot = await collectMetrics(pool, 'srv-1')
  assert.equal(snapshot.os, 'Linux')
  assert.equal(snapshot.load[0], 0.1)
  assert.equal(snapshot.memory.total, 1_000_000_000)
  assert.equal(snapshot.memory.available, 600_000_000)
  assert.equal(snapshot.uptimeSec, 7200)
  assert.equal(snapshot.disks[0].percent, 40)
  assert.equal(snapshot.gpus[0].name, 'NVIDIA GeForce RTX 4090')
  assert.equal(snapshot.gpus[0].memoryUsed, 19400 * 1024 * 1024)
})

test('job manager starts, refreshes, reads logs, and stops', async () => {
  const calls = []
  const pool = {
    exec: async (_serverId, command) => {
      calls.push(command)
      if (command.includes('nohup')) return { stdout: '4242\n', stderr: '', code: 0 }
      if (command.includes('tail -n')) return { stdout: 'epoch 1 loss 0.5\n', stderr: '', code: 0 }
      if (command.includes('kill -0')) return { stdout: '0\n', stderr: '', code: 0 }
      return { stdout: '', stderr: '', code: 0 }
    },
  }
  const manager = new JobManager()
  const job = await manager.start(pool, { id: 'srv-1' }, 'python train.py')
  assert.equal(job.pid, 4242)
  assert.equal(job.status, 'running')
  const logs = await manager.logs(pool, job.id, 50)
  assert.match(logs.output, /loss/)
  const refreshed = await manager.refresh(pool, job.id)
  assert.equal(refreshed.status, 'completed')
  assert.equal(refreshed.exitCode, 0)
  await manager.delete(refreshed.id)
  assert.equal((await manager.list()).some((entry) => entry.id === refreshed.id), false)
  const runningJob = await manager.start(pool, { id: 'srv-1' }, 'sleep 60')
  await assert.rejects(() => manager.delete(runningJob.id))
  const stopped = await manager.stop(pool, runningJob.id)
  await manager.delete(runningJob.id)
  assert.equal(stopped.status, 'killed')
  assert.ok(calls.some((command) => command.includes('nohup')))
  assert.ok(calls.some((command) => command.includes('sh "$HOME/.dsh-cockpit/jobs/')))
  assert.ok(calls.some((command) => command.includes('> "$HOME/.dsh-cockpit/jobs/')))
})

test('job records hydrate from the persisted store', async () => {
  const stored = new Map()
  const store = {
    list: async () => [...stored.values()],
    put: async (record) => { stored.set(record.id, record) },
    remove: async (id) => { stored.delete(id) },
    close: async () => undefined,
  }
  const pool = { exec: async () => ({ stdout: '1000\n', stderr: '', code: 0 }) }
  const first = new JobManager(store)
  const job = await first.start(pool, { id: 'srv-1' }, 'python train.py')
  const second = new JobManager(store)
  const listed = await second.list()
  assert.equal(listed.length, 1)
  assert.equal(listed[0].id, job.id)
  assert.equal(listed[0].status, 'running')
  const completed = await second.refresh(pool, job.id)
  await second.delete(completed.id)
  assert.equal((await new JobManager(store).list()).length, 0)
})

test('uses tmux when the remote reports it', async () => {
  const calls = []
  const pool = {
    exec: async (_serverId, command) => {
      calls.push(command)
      return { stdout: 'tmux\n777\n', stderr: '', code: 0 }
    },
  }
  const manager = new JobManager()
  const job = await manager.start(pool, { id: 'srv-1' }, 'sleep 60')
  assert.equal(job.mode, 'tmux')
  assert.equal(job.pid, 777)
  assert.ok(calls[0].includes('tmux new-session -d -s dsh-job-'))
})
