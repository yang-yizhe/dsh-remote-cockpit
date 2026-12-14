import { useEffect, useState, type CSSProperties } from 'react'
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
function TrashIcon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/><path d="M10 11v5M14 11v5"/></svg>
}

function AutoSwitch({ on, busy, onToggle }: { on: boolean; busy: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={busy}
      onClick={onToggle}
      style={{
        width: 34,
        height: 18,
        borderRadius: 9,
        border: '1px solid ' + (on ? '#2da44e' : 'rgba(127,127,127,.45)'),
        background: on ? 'rgba(45,164,78,.35)' : 'rgba(127,127,127,.15)',
        padding: 1,
        cursor: busy ? 'default' : 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: on ? 'flex-end' : 'flex-start',
        transition: 'background .15s ease',
      }}
    >
      <span style={{ width: 14, height: 14, borderRadius: 7, background: on ? '#2da44e' : 'rgba(127,127,127,.75)', display: 'block' }} />
    </button>
  )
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
  const [maxSteps, setMaxSteps] = useState(2)
  const [showAddStep, setShowAddStep] = useState(false)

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
      setNotice(t('stepAdded'))
      await refresh()
    } catch (error: unknown) {
      setStepError(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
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
        <button style={button} disabled={busy} onClick={() => void refresh()}>{t('refresh')}</button>
        <button style={button} disabled={busy} onClick={() => void act('plans.killAll', {})}>{t('killAll')}</button>
        {notice.length > 0 && <span style={{ fontSize: 11, opacity: 0.75 }}>{notice}</span>}
      </div>

      <div style={createCard}>
        <div style={label}>{t('createPlan')}</div>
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
        </div>
        <div style={row}>
          <select style={{ ...input, flex: 1, minWidth: 140 }} value={workspace} onChange={(event) => { setWorkspace(event.target.value); setCreateError('') }}>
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
          <div style={{ ...row, justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ fontWeight: 600 }}>{plan.name}</div>
              <div style={{ fontSize: 11, opacity: 0.5 }}>{plan.status} · {plan.steps.length} {t('steps')}</div>
            </div>
            <div style={{ ...row, gap: 6 }}>
              <span style={{ fontSize: 11, opacity: plan.autopilot?.armed === true ? 0.9 : 0.45 }}>{t('autoPilot')}</span>
              <AutoSwitch
                on={plan.autopilot?.armed === true}
                busy={busy}
                onToggle={() => {
                  if (plan.autopilot?.armed === true) void act('plans.disarm', { planId: plan.id })
                  else if (window.confirm(t('armConfirm'))) void act('plans.arm', { planId: plan.id, maxSteps })
                }}
              />
              {plan.autopilot?.armed === true ? (
                <span style={{ fontSize: 10, opacity: 0.55 }}>{plan.autopilot.stepsRun}/{plan.autopilot.maxSteps}</span>
              ) : (
                <input
                  style={{ ...input, width: 48, padding: '3px 5px' }}
                  type="number"
                  min={1}
                  max={20}
                  value={maxSteps}
                  title={t('maxSteps')}
                  onChange={(event) => setMaxSteps(Number(event.target.value))}
                />
              )}
            </div>
          </div>

          <div style={hintText}>
            {plan.autopilot?.armed === true ? t('plannerHelpOn') : t('plannerHelpOff')}
            {plan.autopilot?.pauseReason === undefined ? '' : ` · ${plan.autopilot.pauseReason}`}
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
                  <span style={{ fontSize: 10, opacity: 0.45 }}>{step.kind} · {step.trigger?.kind ?? 'after-success'}</span>
                  <span style={{ flex: 1 }} />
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
              <div style={hintText}>{t(`triggerHelp_${triggerKind}`)}</div>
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
            <button style={{ ...button, color: '#cf222e', borderColor: 'rgba(207,34,46,.45)' }} disabled={busy} onClick={() => void act('plans.delete', { planId: plan.id })}>{t('deletePlan')}</button>
          </div>
        </div>
      )}
    </section>
  )
}
