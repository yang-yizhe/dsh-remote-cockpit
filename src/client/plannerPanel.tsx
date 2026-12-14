import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Plan, PlanStep } from '../shared/models.ts'

type Call = (method: string, payload?: unknown) => Promise<any>
type Translate = (key: string) => string

const box: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10 }
const row: CSSProperties = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }
const card: CSSProperties = {
  border: '1px solid rgba(127,127,127,.28)',
  borderRadius: 8,
  padding: 12,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
}
const createCard: CSSProperties = { ...card, background: 'rgba(127,127,127,.035)' }
const stepCard: CSSProperties = {
  border: '1px solid rgba(127,127,127,.2)',
  borderRadius: 6,
  padding: 8,
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
}
const button: CSSProperties = {
  border: '1px solid rgba(127,127,127,.4)',
  borderRadius: 6,
  background: 'transparent',
  color: 'inherit',
  padding: '5px 9px',
  cursor: 'pointer',
  fontSize: 12,
}
const input: CSSProperties = {
  padding: '5px 8px',
  borderRadius: 6,
  border: '1px solid rgba(127,127,127,.35)',
  background: 'transparent',
  color: 'inherit',
  fontSize: 12,
}
const label: CSSProperties = { fontSize: 11, opacity: 0.55, textTransform: 'uppercase', letterSpacing: '.04em' }
const hintText: CSSProperties = { fontSize: 11, opacity: 0.55, lineHeight: 1.5 }
const errorText: CSSProperties = { fontSize: 11, color: '#cf222e' }

const iconButton: CSSProperties = {
  width: 28,
  height: 28,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  border: '1px solid rgba(127,127,127,.35)',
  borderRadius: 6,
  background: 'transparent',
  color: 'inherit',
  cursor: 'pointer',
  padding: 0,
}

function PlannerIconButton({ label: text, disabled, onClick, children }: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  const [hover, setHover] = useState(false)
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <button type="button" aria-label={text} disabled={disabled} onClick={onClick} style={iconButton}>{children}</button>
      {hover && !disabled && (
        <span style={{ position: 'absolute', top: 'calc(100% + 5px)', left: 0, whiteSpace: 'nowrap', background: 'rgba(20,20,24,.95)', color: '#fff', border: '1px solid rgba(255,255,255,.15)', borderRadius: 5, padding: '3px 7px', fontSize: 11, zIndex: 50, pointerEvents: 'none' }}>{text}</span>
      )}
    </span>
  )
}

function PlusIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
}
function PencilIcon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10Z"/><path d="m14 6 4 4"/></svg>
}
function UpIcon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 14 6-6 6 6"/></svg>
}
function DownIcon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 10 6 6 6-6"/></svg>
}
function RefreshIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>
}
function PauseIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 5v14M15 5v14"/></svg>
}
function ImportIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v11"/><path d="m8 10 4 4 4-4"/><path d="M4 17v3h16v-3"/></svg>
}
function TrashIcon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/><path d="M10 11v5M14 11v5"/></svg>
}

function toLocalInput(iso: string | undefined): string {
  if (iso === undefined) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function triggerLabel(trigger: PlanStep['trigger']): string {
  if (trigger.kind === 'at') {
    const date = new Date(trigger.at)
    return Number.isNaN(date.getTime()) ? 'at' : `at ${date.toLocaleString()}`
  }
  return trigger.kind
}

interface ImportedStep {
  title: string
  kind: 'prompt' | 'shell'
  body: string
  trigger: PlanStep['trigger']
}

const IMPORT_TEMPLATE = `# My plan
# kind: prompt / shell
# trigger: after-success / after-failure / manual / at 2026-12-14T23:00:00+08:00 / gpu-idle 0 20000 30
# Use "## " for each step. Lines after the metadata are the prompt or shell command.

## Train
kind: shell
trigger: manual

cd /root/project
python train.py

## Wait for GPU
kind: prompt
trigger: gpu-idle 0 20000 30

Run nvidia-smi and report free GPU memory.

## Analyze
kind: prompt
trigger: at 2026-12-14T23:00:00+08:00

Read eval.log and summarize the accuracy.
`

function parseTrigger(value: string): PlanStep['trigger'] {
  const trimmed = value.trim()
  if (trimmed === 'manual' || trimmed === 'after-failure' || trimmed === 'after-success') return { kind: trimmed }
  if (trimmed.startsWith('at ')) {
    const date = new Date(trimmed.slice(3))
    if (!Number.isNaN(date.getTime())) return { kind: 'at', at: date.toISOString() }
  }
  if (trimmed.startsWith('gpu-idle')) {
    const [index, minFree, hold] = trimmed.split(/\s+/).slice(1).map(Number)
    if (Number.isInteger(index) && Number.isFinite(minFree) && Number.isFinite(hold) && hold > 0) {
      return { kind: 'gpu-idle', gpuIndex: index!, minFreeMiB: minFree!, holdSec: hold }
    }
  }
  throw new Error(`Unknown trigger: ${value}`)
}

function parsePlanMarkdown(text: string): { name?: string; steps: ImportedStep[] } {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  let name: string | undefined
  const steps: ImportedStep[] = []
  let current: { title: string; kind: 'prompt' | 'shell'; trigger: PlanStep['trigger']; body: string[] } | undefined
  let stage: 'meta' | 'body' = 'meta'

  const flush = () => {
    if (current === undefined) return
    steps.push({ title: current.title, kind: current.kind, body: current.body.join('\n').trim(), trigger: current.trigger })
    current = undefined
  }

  for (const line of lines) {
    if (line.startsWith('# ') && name === undefined && current === undefined) {
      name = line.slice(2).trim()
      continue
    }
    if (line.startsWith('## ')) {
      flush()
      current = { title: line.slice(3).trim(), kind: 'prompt', trigger: { kind: 'after-success' }, body: [] }
      stage = 'meta'
      continue
    }
    if (current === undefined) continue
    if (stage === 'meta') {
      if (line.trim().length === 0) {
        stage = 'body'
        continue
      }
      if (line.toLowerCase().startsWith('kind:')) {
        const value = line.slice(5).trim()
        if (value !== 'prompt' && value !== 'shell') throw new Error(`Unknown kind: ${value}`)
        current.kind = value
        continue
      }
      if (line.toLowerCase().startsWith('trigger:')) {
        current.trigger = parseTrigger(line.slice(8))
        continue
      }
      stage = 'body'
    }
    current.body.push(line)
  }
  flush()
  return { ...(name === undefined ? {} : { name }), steps }
}

const stepColor = (status: PlanStep['status']): string =>
  status === 'done'
    ? '#2da44e'
    : status === 'failed'
      ? '#cf222e'
      : status === 'ready' || status === 'awaiting-confirm'
        ? '#bf8700'
        : status === 'sent' || status === 'running'
          ? '#1f6feb'
          : 'inherit'

export function PlannerPanel({
  call,
  t,
  serverId,
  active,
  sessionOptions,
  createSessionInWorkspace,
}: {
  call: Call
  t: Translate
  serverId: string | undefined
  active: boolean
  sessionOptions: Array<{ id: string; title: string; cwd?: string }>
  createSessionInWorkspace: (path: string) => Promise<string>
}) {
  const [plans, setPlans] = useState<Plan[]>([])
  const [selected, setSelected] = useState<string | undefined>(undefined)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [newName, setNewName] = useState('')
  const [sessionId, setSessionId] = useState('')
  const [workspace, setWorkspace] = useState('')
  const [createError, setCreateError] = useState('')
  const [stepTitle, setStepTitle] = useState('')
  const [stepKind, setStepKind] = useState<'shell' | 'prompt'>('prompt')
  const [stepBody, setStepBody] = useState('')
  const [stepError, setStepError] = useState('')
  const [triggerKind, setTriggerKind] = useState<'after-success' | 'after-failure' | 'manual' | 'at' | 'gpu-idle'>('after-success')
  const [triggerAt, setTriggerAt] = useState('')
  const [gpuIndex, setGpuIndex] = useState(0)
  const [minFreeMiB, setMinFreeMiB] = useState(20000)
  const [holdSec, setHoldSec] = useState(30)
  const [showAddStep, setShowAddStep] = useState(false)
  const [showCreatePlan, setShowCreatePlan] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [importError, setImportError] = useState('')
  const importRef = useRef<HTMLInputElement>(null)
  const [targetWorkspace, setTargetWorkspace] = useState('')
  const [targetSession, setTargetSession] = useState('')
  const [editingStepId, setEditingStepId] = useState<string | undefined>(undefined)
  const [editTitle, setEditTitle] = useState('')
  const [editKind, setEditKind] = useState<'shell' | 'prompt'>('prompt')
  const [editBody, setEditBody] = useState('')
  const [editTriggerKind, setEditTriggerKind] = useState<'after-success' | 'after-failure' | 'manual' | 'at' | 'gpu-idle'>('after-success')
  const [editTriggerAt, setEditTriggerAt] = useState('')
  const [editGpuIndex, setEditGpuIndex] = useState(0)
  const [editMinFreeMiB, setEditMinFreeMiB] = useState(20000)
  const [editHoldSec, setEditHoldSec] = useState(30)
  const [editError, setEditError] = useState('')

  const refresh = async () => {
    try {
      const result = await call('plans.list', {})
      const next: Plan[] = (result?.plans ?? []).filter(
        (plan: Plan) => serverId !== undefined && plan.serverId === serverId,
      )
      setPlans(next)
      setSelected((current) =>
        current !== undefined && next.some((plan) => plan.id === current) ? current : next[0]?.id,
      )
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  useEffect(() => {
    if (!active) return
    void refresh()
  }, [active, call, serverId])

  const workspacePaths = [...new Set(sessionOptions.map((session) => session.cwd ?? t('defaultWorkspace')))]
  const workspaceSessions = sessionOptions.filter((session) => (session.cwd ?? t('defaultWorkspace')) === workspace)

  useEffect(() => {
    if (workspace.length === 0 && workspacePaths.length > 0) setWorkspace(workspacePaths[0]!)
  }, [workspace, workspacePaths.join('|')])

  useEffect(() => {
    if (workspaceSessions.length === 0) return
    if (sessionId !== '__new__' && !workspaceSessions.some((session) => session.id === sessionId)) {
      setSessionId(workspaceSessions[0]!.id)
    }
  }, [workspace, sessionId, workspaceSessions.length])

  const plan = plans.find((candidate) => candidate.id === selected)

  useEffect(() => {
    if (plan !== undefined && plan.steps.length === 0) setShowAddStep(true)
  }, [plan?.id])

  const targetLocked = plan?.steps.some((step) => step.status === 'sent' || step.status === 'running' || step.status === 'done' || step.status === 'failed') === true
  const targetSessions = sessionOptions.filter((session) => (session.cwd ?? t('defaultWorkspace')) === targetWorkspace)

  useEffect(() => {
    if (plan === undefined) return
    const cwd = sessionOptions.find((session) => session.id === plan.sessionId)?.cwd ?? workspacePaths[0] ?? ''
    setTargetWorkspace(cwd)
    setTargetSession(plan.sessionId)
  }, [plan?.id, plan?.sessionId])

  const createPlan = async () => {
    setCreateError('')
    if (newName.trim().length === 0) {
      setCreateError(t('planNameRequired'))
      return
    }
    if (serverId === undefined) {
      setCreateError(t('selectServerFirst'))
      return
    }
    if (workspace.length === 0) {
      setCreateError(t('chooseWorkspace'))
      return
    }
    if (sessionId.length === 0) {
      setCreateError(t('chooseSession'))
      return
    }
    setBusy(true)
    try {
      let targetSessionId = sessionId
      if (targetSessionId === '__new__') {
        targetSessionId = await createSessionInWorkspace(workspace)
        setSessionId(targetSessionId)
      }
      const result = await call('plans.create', { name: newName.trim(), serverId, sessionId: targetSessionId })
      setNewName('')
      setSelected(result.plan.id)
      setShowCreatePlan(false)
      await refresh()
    } catch (error: unknown) {
      setCreateError(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const addStep = async () => {
    if (plan === undefined) return
    setStepError('')
    if (stepTitle.trim().length === 0) {
      setStepError(t('stepTitleRequired'))
      return
    }
    if (stepBody.trim().length === 0) {
      setStepError(t('stepBodyRequired'))
      return
    }
    if (triggerKind === 'at' && triggerAt.length === 0) {
      setStepError(t('timeRequired'))
      return
    }
    setBusy(true)
    try {
      await call('plans.addStep', {
        planId: plan.id,
        title: stepTitle.trim(),
        kind: stepKind,
        ...(stepKind === 'shell' ? { command: stepBody } : { prompt: stepBody }),
        trigger:
          triggerKind === 'at'
            ? { kind: 'at', at: triggerAt.length === 0 ? new Date().toISOString() : new Date(triggerAt).toISOString() }
            : triggerKind === 'gpu-idle'
              ? { kind: 'gpu-idle', gpuIndex, minFreeMiB, holdSec }
              : { kind: triggerKind },
      })
      setStepTitle('')
      setStepBody('')
      setShowAddStep(false)
      setNotice(t('stepAdded'))
      await refresh()
    } catch (error: unknown) {
      setStepError(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const startEdit = (step: PlanStep) => {
    setEditingStepId(step.id)
    setEditTitle(step.title)
    setEditKind(step.kind)
    setEditBody(step.kind === 'shell' ? step.command ?? '' : step.prompt ?? '')
    setEditTriggerKind(step.trigger?.kind ?? 'after-success')
    setEditTriggerAt(step.trigger?.kind === 'at' ? toLocalInput(step.trigger.at) : '')
    setEditGpuIndex(step.trigger?.kind === 'gpu-idle' ? step.trigger.gpuIndex : 0)
    setEditMinFreeMiB(step.trigger?.kind === 'gpu-idle' ? step.trigger.minFreeMiB : 20000)
    setEditHoldSec(step.trigger?.kind === 'gpu-idle' ? step.trigger.holdSec : 30)
    setEditError('')
  }

  const saveEdit = async () => {
    if (plan === undefined || editingStepId === undefined) return
    if (editTitle.trim().length === 0) {
      setEditError(t('stepTitleRequired'))
      return
    }
    if (editBody.trim().length === 0) {
      setEditError(t('stepBodyRequired'))
      return
    }
    if (editTriggerKind === 'at' && editTriggerAt.length === 0) {
      setEditError(t('timeRequired'))
      return
    }
    const trigger = editTriggerKind === 'at'
      ? { kind: 'at' as const, at: editTriggerAt.length === 0 ? new Date().toISOString() : new Date(editTriggerAt).toISOString() }
      : editTriggerKind === 'gpu-idle'
        ? { kind: 'gpu-idle' as const, gpuIndex: editGpuIndex, minFreeMiB: editMinFreeMiB, holdSec: editHoldSec }
        : { kind: editTriggerKind }
    setBusy(true)
    setEditError('')
    try {
      await call('plans.updateStep', {
        planId: plan.id,
        stepId: editingStepId,
        title: editTitle.trim(),
        kind: editKind,
        ...(editKind === 'shell' ? { command: editBody } : { prompt: editBody }),
        trigger,
      })
      setEditingStepId(undefined)
      await refresh()
    } catch (error: unknown) {
      setEditError(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const changeTargetSession = async (value: string) => {
    if (plan === undefined || targetLocked) return
    setTargetSession(value)
    setNotice('')
    if (value === '__new__') {
      if (targetWorkspace.length === 0) {
        setNotice(t('chooseWorkspace'))
        return
      }
      setBusy(true)
      try {
        const created = await createSessionInWorkspace(targetWorkspace)
        await call('plans.changeSession', { planId: plan.id, sessionId: created })
        setTargetSession(created)
        await refresh()
      } catch (error: unknown) {
        setNotice(error instanceof Error ? error.message : String(error))
      } finally {
        setBusy(false)
      }
      return
    }
    await act('plans.changeSession', { planId: plan.id, sessionId: value })
  }

  const changeTargetWorkspace = async (nextWorkspace: string) => {
    setTargetWorkspace(nextWorkspace)
    const sessions = sessionOptions.filter((session) => (session.cwd ?? t('defaultWorkspace')) === nextWorkspace)
    if (sessions.length === 0) {
      setTargetSession('')
      return
    }
    if (plan === undefined || targetLocked) return
    await changeTargetSession(sessions[0]!.id)
  }

  const downloadTemplate = () => {
    const blob = new Blob([IMPORT_TEMPLATE], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'cockpit-plan-template.md'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const importFile = async (file: File) => {
    setImportError('')
    setBusy(true)
    try {
      const parsed = parsePlanMarkdown(await file.text())
      if (parsed.steps.length === 0) throw new Error(t('importEmpty'))
      let targetPlanId = plan?.id
      if (targetPlanId === undefined) {
        if (serverId === undefined) throw new Error(t('selectServerFirst'))
        if (workspace.length === 0) throw new Error(t('chooseWorkspace'))
        if (sessionId.length === 0) throw new Error(t('chooseSession'))
        let targetSessionId = sessionId
        if (targetSessionId === '__new__') {
          targetSessionId = await createSessionInWorkspace(workspace)
          setSessionId(targetSessionId)
        }
        const created = await call('plans.create', {
          name: (parsed.name ?? newName).trim() || 'Imported plan',
          serverId,
          sessionId: targetSessionId,
        })
        targetPlanId = created.plan.id
        setSelected(targetPlanId)
      }
      for (const step of parsed.steps) {
        await call('plans.addStep', {
          planId: targetPlanId,
          title: step.title,
          kind: step.kind,
          ...(step.kind === 'shell' ? { command: step.body } : { prompt: step.body }),
          trigger: step.trigger,
        })
      }
      setShowImport(false)
      setNotice(t('importDone'))
      await refresh()
    } catch (error: unknown) {
      setImportError(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
      if (importRef.current !== null) importRef.current.value = ''
    }
  }

  const act = async (method: string, payload: Record<string, unknown>) => {
    setBusy(true)
    setNotice('')
    try {
      await call(method, payload)
      await refresh()
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section style={box}>
      <div style={row}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>{t('plannerTitle')}</span>
        <PlannerIconButton label={t('newPlan')} disabled={busy} onClick={() => setShowCreatePlan((value) => !value)}><PlusIcon /></PlannerIconButton>
        <PlannerIconButton label={t('refresh')} disabled={busy} onClick={() => void refresh()}><RefreshIcon /></PlannerIconButton>
        <PlannerIconButton label={t('killAll')} disabled={busy} onClick={() => void act('plans.killAll', {})}><PauseIcon /></PlannerIconButton>
        <PlannerIconButton label={t('importPlan')} disabled={busy} onClick={() => setShowImport((value) => !value)}><ImportIcon /></PlannerIconButton>
        {notice.length > 0 && <span style={{ fontSize: 11, opacity: 0.75 }}>{notice}</span>}
      </div>

      {showImport && (
        <div style={createCard}>
          <div style={label}>{t('importPlan')}</div>
          <div style={hintText}>{t('importHint')}</div>
          <pre style={{ margin: 0, padding: 8, border: '1px solid rgba(127,127,127,.2)', borderRadius: 6, maxHeight: 150, overflow: 'auto', fontSize: 11, whiteSpace: 'pre-wrap' }}>{IMPORT_TEMPLATE}</pre>
          <div style={row}>
            <button style={button} disabled={busy} onClick={downloadTemplate}>{t('downloadTemplate')}</button>
            <button style={button} disabled={busy} onClick={() => importRef.current?.click()}>{t('chooseFile')}</button>
            <button style={button} disabled={busy} onClick={() => setShowImport(false)}>{t('cancel')}</button>
          </div>
          <input
            ref={importRef}
            type="file"
            accept=".md,.markdown,.txt,text/markdown,text/plain"
            hidden
            onChange={(event) => {
              const chosen = event.target.files?.[0]
              if (chosen !== undefined) void importFile(chosen)
            }}
          />
          {importError.length > 0 && <div style={errorText}>{importError}</div>}
        </div>
      )}

      {showCreatePlan && (
        <div style={createCard}>
          <div style={label}>{t('newPlan')}</div>
          <div style={row}>
            <input
              style={{ ...input, flex: 1, minWidth: 180 }}
              placeholder={t('planName')}
              value={newName}
              onChange={(event) => { setNewName(event.target.value); setCreateError('') }}
            />
            <button style={button} disabled={busy} onClick={() => void createPlan()}>
              {t('createPlan')}
            </button>
            <button style={button} disabled={busy} onClick={() => setShowCreatePlan(false)}>{t('cancel')}</button>
          </div>
          <div style={row}>
            <select style={{ ...input, flex: 1, minWidth: 140 }} value={workspace} onChange={(event) => { setWorkspace(event.target.value); setCreateError(''); setSessionId('') }}>
              <option value="">{t('chooseWorkspace')}</option>
              {workspacePaths.map((path) => <option key={path} value={path}>{path}</option>)}
            </select>
            <select style={{ ...input, flex: 1, minWidth: 140 }} value={sessionId} onChange={(event) => { setSessionId(event.target.value); setCreateError('') }}>
              <option value="">{t('chooseSession')}</option>
              <option value="__new__">＋ {t('newSession')}</option>
              {workspaceSessions.map((session) => <option key={session.id} value={session.id}>{session.title}</option>)}
            </select>
          </div>
          {createError.length > 0 && <div style={errorText}>{createError}</div>}
        </div>
      )}

      {plan === undefined && plans.length === 0 && (
        <div style={{ border: '1px dashed rgba(127,127,127,.35)', borderRadius: 8, padding: 18, fontSize: 13, opacity: 0.7 }}>
          {t('plannerEmpty')}
        </div>
      )}

      {plans.length > 0 && (
        <div style={row}>
          {plans.map((candidate) => (
            <button
              key={candidate.id}
              style={{ ...button, fontWeight: candidate.id === selected ? 600 : 400, borderColor: candidate.id === selected ? 'currentColor' : undefined }}
              onClick={() => setSelected(candidate.id)}
            >
              {candidate.name} · {candidate.status}
            </button>
          ))}
        </div>
      )}

      {plan !== undefined && (
        <div style={card}>
          <div style={row}>
            <div>
              <div style={{ fontWeight: 600 }}>{plan.name}</div>
              <div style={{ fontSize: 11, opacity: 0.5 }}>{plan.status} · {plan.steps.length} {t('steps')}</div>
            </div>
            {plan.pauseReason !== undefined && (
              <span style={{ fontSize: 11, opacity: 0.65 }}>{plan.pauseReason}</span>
            )}
            {plan.status === 'paused' && (
              <button style={button} disabled={busy} onClick={() => void act('plans.resume', { planId: plan.id })}>{t('resumePlan')}</button>
            )}
          </div>

          <div style={row}>
            <span style={label}>{t('targetSession')}</span>
            <select
              style={{ ...input, minWidth: 180 }}
              value={targetWorkspace}
              disabled={targetLocked}
              onChange={(event) => void changeTargetWorkspace(event.target.value)}
            >
              <option value="">{t('chooseWorkspace')}</option>
              {workspacePaths.map((path) => <option key={path} value={path}>{path}</option>)}
            </select>
            <select
              style={{ ...input, minWidth: 200 }}
              value={targetSession}
              disabled={targetLocked}
              onChange={(event) => void changeTargetSession(event.target.value)}
            >
              <option value="">{t('chooseSession')}</option>
              <option value="__new__">＋ {t('newSession')}</option>
              {targetSession !== '' && !targetSessions.some((session) => session.id === targetSession) && targetSession !== '__new__' ? (
                <option value={targetSession}>{targetSession}</option>
              ) : null}
              {targetSessions.map((session) => <option key={session.id} value={session.id}>{session.title}</option>)}
            </select>
          </div>
          <div style={{ ...row, justifyContent: 'space-between' }}>
            <div style={label}>{t('steps')}</div>
            <PlannerIconButton label={t('addStep')} disabled={busy} onClick={() => setShowAddStep((value) => !value)}>
              <PlusIcon />
            </PlannerIconButton>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {plan.steps.map((step) => (
              <div style={stepCard} key={step.id}>
                <div style={row}>
                  <span style={{ color: stepColor(step.status), fontWeight: 600, fontSize: 11 }}>{step.status}</span>
                  <span style={{ fontSize: 13 }}>{`${step.index + 1}. ${step.title}`}</span>
                  <span style={{ fontSize: 10, opacity: 0.45 }}>{step.kind} · {step.trigger === undefined ? 'after-success' : triggerLabel(step.trigger)}</span>
                  <span style={{ flex: 1 }} />
                  {(step.status === 'pending' || step.status === 'ready') && (
                    <>
                      <PlannerIconButton
                        label={t('moveUp')}
                        disabled={busy || step.index === 0}
                        onClick={() => void act('plans.moveStep', { planId: plan.id, stepId: step.id, direction: -1 })}
                      >
                        <UpIcon />
                      </PlannerIconButton>
                      <PlannerIconButton
                        label={t('moveDown')}
                        disabled={busy || step.index === plan.steps.length - 1}
                        onClick={() => void act('plans.moveStep', { planId: plan.id, stepId: step.id, direction: 1 })}
                      >
                        <DownIcon />
                      </PlannerIconButton>
                      <PlannerIconButton
                        label={t('editStep')}
                        disabled={busy}
                        onClick={() => { if (editingStepId === step.id) setEditingStepId(undefined); else startEdit(step) }}
                      >
                        <PencilIcon />
                      </PlannerIconButton>
                    </>
                  )}
                  <PlannerIconButton
                    label={t('deleteStep')}
                    disabled={busy || step.status === 'running' || step.status === 'sent'}
                    onClick={() => {
                      if (window.confirm(t('deleteStepConfirm'))) void act('plans.deleteStep', { planId: plan.id, stepId: step.id })
                    }}
                  >
                    <TrashIcon />
                  </PlannerIconButton>
                </div>
                {step.kind === 'prompt' && step.prompt !== undefined && step.prompt.length > 0 && (
                  <div style={{ fontSize: 12, opacity: 0.75, whiteSpace: 'pre-wrap' }}>{step.prompt}</div>
                )}
                {step.kind === 'shell' && step.command !== undefined && (
                  <div style={{ fontFamily: 'ui-monospace, monospace', fontSize: 11, opacity: 0.7 }}>{step.command}</div>
                )}
                <div style={row}>
                  {step.status === 'ready' && step.kind === 'prompt' && (
                    <button style={button} disabled={busy} onClick={() => void act('plans.confirm', { planId: plan.id, stepId: step.id })}>{t('confirmSend')}</button>
                  )}
                  {step.status === 'ready' && step.kind === 'shell' && (
                    <button style={button} disabled={busy} onClick={() => void act('plans.run', { planId: plan.id, stepId: step.id })}>{t('runStep')}</button>
                  )}
                  {(step.status === 'sent' || step.status === 'running') && (
                    <>
                      <button style={button} disabled={busy} onClick={() => void act('plans.report', { planId: plan.id, stepId: step.id, success: true })}>{t('markDone')}</button>
                      <button style={button} disabled={busy} onClick={() => void act('plans.report', { planId: plan.id, stepId: step.id, success: false })}>{t('markFailed')}</button>
                    </>
                  )}
                  {step.jobId !== undefined && <span style={{ fontSize: 10, opacity: 0.45 }}>job {step.jobId}</span>}
                </div>

                {editingStepId === step.id && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid rgba(127,127,127,.18)', paddingTop: 6 }}>
                    <div style={row}>
                      <input style={{ ...input, flex: 1, minWidth: 150 }} value={editTitle} onChange={(event) => setEditTitle(event.target.value)} />
                      <select style={input} value={editKind} onChange={(event) => setEditKind(event.target.value as 'shell' | 'prompt')}>
                        <option value="prompt">{t('promptStep')}</option>
                        <option value="shell">{t('shellStep')}</option>
                      </select>
                    </div>
                    <div style={row}>
                      <select style={input} value={editTriggerKind} onChange={(event) => setEditTriggerKind(event.target.value as typeof editTriggerKind)}>
                        <option value="after-success">{t('triggerAfterSuccess')}</option>
                        <option value="after-failure">{t('triggerAfterFailure')}</option>
                        <option value="manual">{t('triggerManual')}</option>
                        <option value="at">{t('triggerAt')}</option>
                        <option value="gpu-idle">{t('triggerGpuIdle')}</option>
                      </select>
                      {editTriggerKind === 'at' && (
                        <input style={input} type="datetime-local" value={editTriggerAt} onChange={(event) => setEditTriggerAt(event.target.value)} />
                      )}
                      {editTriggerKind === 'gpu-idle' && (
                        <>
                          <input style={{ ...input, width: 74 }} type="number" title={t('gpuIndex')} value={editGpuIndex} onChange={(event) => setEditGpuIndex(Number(event.target.value))} />
                          <input style={{ ...input, width: 100 }} type="number" title={t('minFreeMiB')} value={editMinFreeMiB} onChange={(event) => setEditMinFreeMiB(Number(event.target.value))} />
                          <input style={{ ...input, width: 80 }} type="number" title={t('holdSec')} value={editHoldSec} onChange={(event) => setEditHoldSec(Number(event.target.value))} />
                        </>
                      )}
                    </div>
                    {editTriggerKind !== 'at' && <div style={hintText}>{t(`triggerHelp_${editTriggerKind}`)}</div>}
                    <textarea
                      style={{ ...input, minHeight: 54, resize: 'vertical', fontFamily: editKind === 'shell' ? 'ui-monospace, monospace' : 'inherit' }}
                      value={editBody}
                      onChange={(event) => setEditBody(event.target.value)}
                    />
                    {editError.length > 0 && <div style={errorText}>{editError}</div>}
                    <div style={row}>
                      <button style={button} disabled={busy} onClick={() => void saveEdit()}>{t('save')}</button>
                      <button style={button} disabled={busy} onClick={() => setEditingStepId(undefined)}>{t('cancel')}</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
            {plan.steps.length === 0 && <div style={hintText}>{t('plannerEmpty')}</div>}
          </div>

          {showAddStep && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid rgba(127,127,127,.2)', paddingTop: 8 }}>
              <div style={label}>{t('addStep')}</div>
              <div style={row}>
                <input style={{ ...input, flex: 1, minWidth: 150 }} placeholder={t('stepTitle')} value={stepTitle} onChange={(event) => { setStepTitle(event.target.value); setStepError('') }} />
                <select style={input} value={stepKind} onChange={(event) => setStepKind(event.target.value as 'shell' | 'prompt')}>
                  <option value="prompt">{t('promptStep')}</option>
                  <option value="shell">{t('shellStep')}</option>
                </select>
              </div>
              <div style={row}>
                <select style={input} value={triggerKind} onChange={(event) => setTriggerKind(event.target.value as typeof triggerKind)}>
                  <option value="after-success">{t('triggerAfterSuccess')}</option>
                  <option value="after-failure">{t('triggerAfterFailure')}</option>
                  <option value="manual">{t('triggerManual')}</option>
                  <option value="at">{t('triggerAt')}</option>
                  <option value="gpu-idle">{t('triggerGpuIdle')}</option>
                </select>
                {triggerKind === 'at' && (
                  <input style={input} type="datetime-local" value={triggerAt} onChange={(event) => setTriggerAt(event.target.value)} />
                )}
                {triggerKind === 'gpu-idle' && (
                  <>
                    <input style={{ ...input, width: 80 }} type="number" title={t('gpuIndex')} value={gpuIndex} onChange={(event) => setGpuIndex(Number(event.target.value))} />
                    <input style={{ ...input, width: 110 }} type="number" title={t('minFreeMiB')} value={minFreeMiB} onChange={(event) => setMinFreeMiB(Number(event.target.value))} />
                    <input style={{ ...input, width: 90 }} type="number" title={t('holdSec')} value={holdSec} onChange={(event) => setHoldSec(Number(event.target.value))} />
                  </>
                )}
              </div>
              {triggerKind !== 'at' && <div style={hintText}>{t(`triggerHelp_${triggerKind}`)}</div>}
              <textarea
                style={{ ...input, minHeight: 58, resize: 'vertical', fontFamily: stepKind === 'shell' ? 'ui-monospace, monospace' : 'inherit' }}
                placeholder={stepKind === 'shell' ? t('commandPlaceholder') : t('promptPlaceholder')}
                value={stepBody}
                onChange={(event) => { setStepBody(event.target.value); setStepError('') }}
              />
              {stepError.length > 0 && <div style={errorText}>{stepError}</div>}
              <div style={row}>
                <button style={button} disabled={busy} onClick={() => void addStep()}>{t('addStep')}</button>
                <button style={button} disabled={busy} onClick={() => setShowAddStep(false)}>{t('cancel')}</button>
              </div>
            </div>
          )}

          <div style={{ ...row, borderTop: '1px solid rgba(127,127,127,.18)', paddingTop: 8, justifyContent: 'space-between' }}>
            <button style={button} disabled={busy} onClick={() => void act('plans.suggest', { planId: plan.id })}>{t('suggestSteps')}</button>
            <button style={{ ...button, color: '#cf222e', borderColor: 'rgba(207,34,46,.45)' }} disabled={busy} onClick={() => { if (window.confirm(t('deletePlanConfirm'))) void act('plans.delete', { planId: plan.id }) }}>{t('deletePlan')}</button>
          </div>
        </div>
      )}
    </section>
  )
}
