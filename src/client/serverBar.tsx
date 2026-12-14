import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { HostKeyInfo, SecurityMode, ServerDraft, ServerSummary } from '../shared/models.ts'

export type Call = (method: string, payload?: unknown) => Promise<any>
type Translate = (key: string) => string

interface FormState {
  id?: string
  alias: string
  group: string
  host: string
  port: number
  username: string
  authKind: 'password' | 'key' | 'agent'
  securityMode: SecurityMode
  keyPath: string
  password: string
  passphrase: string
  jumpEnabled: boolean
  jumpHost: string
  jumpPort: number
  jumpUsername: string
  jumpPassword: string
}

const emptyForm = (): FormState => ({
  alias: '',
  group: '',
  host: '',
  port: 22,
  username: 'root',
  authKind: 'password',
  securityMode: 'safe-guard',
  keyPath: '',
  password: '',
  passphrase: '',
  jumpEnabled: false,
  jumpHost: '',
  jumpPort: 22,
  jumpUsername: '',
  jumpPassword: '',
})

export interface ServerState {
  servers: ServerSummary[]
  selectedId: string | undefined
  selected: ServerSummary | undefined
  busy: boolean
  notice: string
  pending: (HostKeyInfo & { serverId: string }) | undefined
  form: FormState | undefined
  paste: string
  setSelected: (id: string) => void
  setPaste: (value: string) => void
  setForm: (patch: Partial<FormState>) => void
  openAdd: () => void
  openEdit: () => void
  closeForm: () => void
  saveForm: () => Promise<void>
  parsePaste: () => Promise<void>
  connect: (id: string) => Promise<void>
  disconnect: (id: string) => Promise<void>
  ping: (id: string) => Promise<void>
  remove: (id: string) => Promise<void>
  trust: () => Promise<void>
  refresh: () => Promise<void>
}

function draftOf(form: FormState): ServerDraft {
  const auth =
    form.authKind === 'key'
      ? { kind: 'key' as const, keyPath: form.keyPath, hasPassphrase: form.passphrase.length > 0 }
      : form.authKind === 'agent'
        ? { kind: 'agent' as const }
        : { kind: 'password' as const }
  return {
    alias: form.alias.trim() || form.host,
    host: form.host.trim(),
    port: Number(form.port),
    username: form.username.trim(),
    group: form.group.trim() || undefined,
    auth,
    securityMode: form.securityMode,
    ...(form.jumpEnabled && form.jumpHost.trim().length > 0
      ? {
          jump: {
            host: form.jumpHost.trim(),
            port: Number(form.jumpPort),
            username: form.jumpUsername.trim() || 'root',
            auth: { kind: 'password' as const },
          },
        }
      : {}),
  }
}

export function useServers(call: Call): ServerState {
  const [servers, setServers] = useState<ServerSummary[]>([])
  const [selectedId, setSelectedId] = useState<string | undefined>(() => {
    try {
      return localStorage.getItem('cockpit.selectedServer') ?? undefined
    } catch {
      return undefined
    }
  })
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [pending, setPending] = useState<(HostKeyInfo & { serverId: string }) | undefined>(undefined)
  const [form, setFormState] = useState<FormState | undefined>(undefined)
  const [paste, setPaste] = useState('')

  const refresh = async () => {
    try {
      const result = await call('servers.overview', {})
      const next: ServerSummary[] = result?.servers ?? []
      setServers(next)
      setSelectedId((current) =>
        current !== undefined && next.some((server) => server.id === current) ? current : next[0]?.id,
      )
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  useEffect(() => {
    try {
      if (selectedId !== undefined) localStorage.setItem('cockpit.selectedServer', selectedId)
    } catch {
      // Selection persistence is best-effort.
    }
  }, [selectedId])

  useEffect(() => {
    let stopped = false
    const tick = () => {
      if (!stopped) void refresh()
    }
    tick()
    const timer = setInterval(tick, 4000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [call])

  const setForm = (patch: Partial<FormState>) => {
    setFormState((current) => ({ ...(current ?? emptyForm()), ...patch }))
  }

  const openAdd = () => {
    setPending(undefined)
    setNotice('')
    setFormState(emptyForm())
  }

  const openEditFor = (id: string) => {
    const server = servers.find((item) => item.id === id)
    if (server === undefined) return
    setSelectedId(id)
    setPending(undefined)
    setNotice('')
    setFormState({
      id: server.id,
      alias: server.alias,
      group: server.group ?? '',
      host: server.host,
      port: server.port,
      username: server.username,
      authKind: server.auth.kind,
      securityMode: server.securityMode,
      keyPath: server.auth.keyPath ?? '',
      password: '',
      passphrase: '',
      jumpEnabled: server.jump !== undefined,
      jumpHost: server.jump?.host ?? '',
      jumpPort: server.jump?.port ?? 22,
      jumpUsername: server.jump?.username ?? '',
      jumpPassword: '',
    })
  }

  const openEdit = () => {
    if (selectedId !== undefined) openEditFor(selectedId)
  }

  const closeForm = () => setFormState(undefined)

  const saveForm = async () => {
    if (form === undefined) return
    setBusy(true)
    setNotice('')
    let targetId: string | undefined = form.id
    try {
      const payload: Record<string, unknown> = {
        draft: draftOf(form),
        ...(form.password.length > 0 ? { password: form.password } : {}),
        ...(form.passphrase.length > 0 ? { passphrase: form.passphrase } : {}),
        ...(form.jumpPassword.length > 0 ? { jumpPassword: form.jumpPassword } : {}),
      }
      const saved = form.id === undefined
        ? await call('servers.create', payload)
        : await call('servers.update', { id: form.id, ...payload })
      targetId = saved.id
      setSelectedId(saved.id)
      await refresh()
      const credentials = {
        ...(form.password.length > 0 ? { password: form.password } : {}),
        ...(form.passphrase.length > 0 ? { passphrase: form.passphrase } : {}),
        ...(form.jumpPassword.length > 0 ? { jumpPassword: form.jumpPassword } : {}),
      }
      // Close the form before the SSH handshake so a slow link doesn't look stuck.
      setFormState(undefined)
      setNotice('Connecting…')
      await call('servers.connect', { id: saved.id, ...credentials })
      setNotice('Connected.')
      await refresh()
    } catch (error: unknown) {
      handleError(error, targetId)
    } finally {
      setBusy(false)
    }
  }

  const handleError = (error: unknown, serverId: string | undefined) => {
    const code = (error as any)?.code as string | undefined
    const details = (error as any)?.details as Record<string, any> | undefined
    if (code === 'cockpit/host-key-unknown' && details !== undefined) {
      setPending({
        serverId: serverId ?? '',
        host: String(details.host ?? ''),
        port: Number(details.port ?? 0),
        fingerprint: String(details.fingerprint ?? ''),
        keyType: String(details.keyType ?? 'unknown'),
      })
      setNotice(`Host key for ${details.host} is not trusted.`)
      return
    }
    if (code === 'cockpit/auth-required') {
      if (serverId !== undefined) openEditFor(serverId)
      setNotice('Password was cleared when the Host restarted. Re-enter it in the form and Connect.')
      return
    }
    if (code === 'cockpit/host-key-changed' && details !== undefined) {
      setPending(undefined)
      setNotice(
        `Host key changed for ${details.host}. Expected ${String(details.expected ?? '')}, got ${String(details.fingerprint ?? '')}. Connection refused.`,
      )
      return
    }
    setNotice(error instanceof Error ? error.message : String(error))
  }

  const parsePaste = async () => {
    setBusy(true)
    setNotice('')
    try {
      const parsed = await call('servers.parse', { command: paste })
      setFormState({
        ...emptyForm(),
        alias: parsed.host,
        host: parsed.host,
        port: parsed.port,
        username: parsed.username,
        authKind: parsed.keyPath === undefined ? 'password' : 'key',
        keyPath: parsed.keyPath ?? '',
        jumpEnabled: parsed.jump !== undefined,
        jumpHost: parsed.jump?.host ?? '',
        jumpPort: parsed.jump?.port ?? 22,
        jumpUsername: parsed.jump?.username ?? '',
      })
      if (Array.isArray(parsed.warnings) && parsed.warnings.length > 0) setNotice(parsed.warnings.join(' '))
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const connect = async (id: string) => {
    setBusy(true)
    setNotice('')
    try {
      await call('servers.connect', { id })
      await refresh()
    } catch (error: unknown) {
      handleError(error, id)
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async (id: string) => {
    setBusy(true)
    try {
      await call('servers.disconnect', { id })
      await refresh()
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const ping = async (id: string) => {
    setBusy(true)
    setNotice('')
    try {
      await call('servers.ping', { id })
      await refresh()
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id: string) => {
    if (!window.confirm('Remove this server? Stored credentials for it are removed too.')) return
    setBusy(true)
    try {
      await call('servers.delete', { id })
      await refresh()
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const trust = async () => {
    if (pending === undefined) return
    setBusy(true)
    try {
      await call('servers.trust', {
        id: pending.serverId,
        host: pending.host,
        port: pending.port,
        fingerprint: pending.fingerprint,
        keyType: pending.keyType,
      })
      setPending(undefined)
      setNotice('Host key trusted and connected.')
      await refresh()
    } catch (error: unknown) {
      handleError(error, pending.serverId)
    } finally {
      setBusy(false)
    }
  }

  return {
    servers,
    selectedId,
    selected: servers.find((server) => server.id === selectedId),
    busy,
    notice,
    pending,
    form,
    paste,
    setSelected: setSelectedId,
    setPaste,
    setForm,
    openAdd,
    openEdit,
    closeForm,
    saveForm,
    parsePaste,
    connect,
    disconnect,
    ping,
    remove,
    trust,
    refresh,
  }
}

const bar: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  padding: 12,
  border: '1px solid rgba(127,127,127,.3)',
  borderRadius: 8,
  background: 'rgba(127,127,127,.06)',
}
const row: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }
const select: CSSProperties = {
  width: 108,
  minWidth: 80,
  maxWidth: 108,
  flex: '0 0 108px',
  padding: '6px 6px',
  borderRadius: 6,
  border: '1px solid rgba(127,127,127,.35)',
  background: 'transparent',
  color: 'inherit',
  fontSize: 13,
}
const serverButton: CSSProperties = {
  width: 108,
  height: 30,
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 6,
  padding: '0 7px',
  borderRadius: 6,
  border: '1px solid rgba(127,127,127,.35)',
  background: 'transparent',
  color: 'inherit',
  fontSize: 12,
  cursor: 'pointer',
}
const serverMenu: CSSProperties = {
  position: 'absolute',
  top: 'calc(100% + 4px)',
  left: 0,
  width: 108,
  minWidth: 108,
  maxWidth: 108,
  maxHeight: 240,
  overflow: 'auto',
  zIndex: 100,
  padding: 4,
  borderRadius: 8,
  border: '1px solid rgba(127,127,127,.4)',
  background: 'Canvas',
  color: 'CanvasText',
  boxShadow: '0 8px 24px rgba(0,0,0,.25)',
}
const serverRow: CSSProperties = {
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  padding: '5px 7px',
  border: 0,
  borderRadius: 5,
  background: 'transparent',
  color: 'inherit',
  fontSize: 12,
  textAlign: 'left',
  cursor: 'pointer',
}
const onlineDot: CSSProperties = { width: 7, height: 7, borderRadius: 4, background: '#2da44e', flex: '0 0 auto' }
const button: CSSProperties = {
  border: '1px solid rgba(127,127,127,.45)',
  borderRadius: 6,
  background: 'transparent',
  color: 'inherit',
  padding: '6px 10px',
  cursor: 'pointer',
  fontSize: 13,
}
const field: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, minWidth: 0 }
const input: CSSProperties = {
  padding: '6px 8px',
  borderRadius: 6,
  border: '1px solid rgba(127,127,127,.35)',
  background: 'transparent',
  color: 'inherit',
  fontSize: 13,
  height: 30,
  boxSizing: 'border-box',
}
const formGrid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, alignItems: 'start' }
const banner: CSSProperties = {
  border: '1px solid rgba(191,135,0,.5)',
  background: 'rgba(191,135,0,.08)',
  borderRadius: 6,
  padding: 10,
  fontSize: 12,
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
}
const dot = (state: string): CSSProperties => ({
  width: 8,
  height: 8,
  borderRadius: 4,
  background: state === 'online' ? '#2da44e' : state === 'connecting' ? '#bf8700' : state === 'lost' ? '#cf222e' : 'rgba(127,127,127,.6)',
})

const barIcon: CSSProperties = {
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

function PowerIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 3v8"/><path d="M6.3 6.3a8 8 0 1 0 11.4 0"/></svg>
}
function PlusIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
}
function PencilIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10Z"/><path d="m14 6 4 4"/></svg>
}
function GaugeIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 18a9 9 0 1 1 16 0"/><path d="m12 14 4-4"/><circle cx="12" cy="18" r="1.2" fill="currentColor" stroke="none"/></svg>
}
function TrashIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/><path d="M10 11v5M14 11v5"/></svg>
}

function BarIconButton({ label, disabled, onClick, children }: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  const [hover, setHover] = useState(false)
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <button type="button" aria-label={label} disabled={disabled} onClick={onClick} style={barIcon}>
        {children}
      </button>
      {hover && !disabled && (
        <span style={{
          position: 'absolute',
          top: 'calc(100% + 5px)',
          left: 0,
          whiteSpace: 'nowrap',
          background: 'rgba(20,20,24,.95)',
          color: '#fff',
          border: '1px solid rgba(255,255,255,.15)',
          borderRadius: 5,
          padding: '3px 7px',
          fontSize: 11,
          zIndex: 50,
          pointerEvents: 'none',
        }}>{label}</span>
      )}
    </span>
  )
}

export function ServerBar({ t, state }: { t: Translate; state: ServerState }) {
  const selected = state.selected
  const connected = selected?.connection === 'online'
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const onDown = (event: MouseEvent) => {
      if (menuRef.current !== null && !menuRef.current.contains(event.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [menuOpen])

  return (
    <div style={bar}>
      <div style={row}>
        <span style={dot(selected?.connection ?? 'offline')} />
        <div ref={menuRef} style={{ position: 'relative' }}>
          <button
            type="button"
            style={serverButton}
            title={selected === undefined ? t('noServers') : `${selected.alias} · ${selected.connection}`}
            onClick={() => setMenuOpen((value) => !value)}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selected?.alias ?? t('noServers')}</span>
            <span style={{ opacity: 0.45, fontSize: 10 }}>▾</span>
          </button>
          {menuOpen && (
            <div style={serverMenu} role="listbox">
              {state.servers.length === 0 && <div style={{ padding: 6, fontSize: 12, opacity: 0.6 }}>{t('noServers')}</div>}
              {state.servers.map((server) => (
                <button
                  key={server.id}
                  type="button"
                  role="option"
                  aria-selected={server.id === state.selectedId}
                  style={serverRow}
                  onClick={() => {
                    state.setSelected(server.id)
                    setMenuOpen(false)
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{server.alias}</span>
                  {server.connection === 'online' && <span style={onlineDot} title="online" />}
                </button>
              ))}
            </div>
          )}
        </div>
        {selected?.latencyMs !== undefined && <span style={{ fontSize: 12, opacity: 0.7 }}>{selected.latencyMs} ms</span>}
        <BarIconButton
          label={connected ? t('disconnect') : t('connect')}
          disabled={state.busy || selected === undefined}
          onClick={() => { if (selected) { if (connected) void state.disconnect(selected.id); else void state.connect(selected.id) } }}
        >
          <PowerIcon />
        </BarIconButton>
        <BarIconButton label={t('measureLatency')} disabled={state.busy || selected === undefined || !connected} onClick={() => { if (selected) void state.ping(selected.id) }}>
          <GaugeIcon />
        </BarIconButton>
        <BarIconButton label={t('addServer')} disabled={state.busy} onClick={state.openAdd}>
          <PlusIcon />
        </BarIconButton>
        <BarIconButton label={t('edit')} disabled={state.busy || selected === undefined} onClick={state.openEdit}>
          <PencilIcon />
        </BarIconButton>
        <BarIconButton label={t('delete')} disabled={state.busy || selected === undefined} onClick={() => { if (selected) void state.remove(selected.id) }}>
          <TrashIcon />
        </BarIconButton>
      </div>

      {state.pending !== undefined && (
        <div style={banner}>
          <div>
            Host key <strong>{state.pending.fingerprint}</strong> ({state.pending.keyType}) for{' '}
            {state.pending.host}:{state.pending.port}
          </div>
          <div>Verify this fingerprint on the server before trusting it.</div>
          <div style={row}>
            <button style={button} disabled={state.busy} onClick={() => void state.trust()}>
              {t('trustConnect')}
            </button>
          </div>
        </div>
      )}

      {state.notice.length > 0 && <div style={{ fontSize: 12, opacity: 0.8 }}>{state.notice}</div>}

      {state.form !== undefined && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 760 }}>
          <div style={{ fontSize: 11, opacity: 0.55, textTransform: 'uppercase', letterSpacing: 0.4 }}>{t('connection')}</div>
          <div style={formGrid}>
            <label style={field}>
              {t('alias')}
              <input style={input} value={state.form.alias} onChange={(event) => state.setForm({ alias: event.target.value })} />
            </label>
            <label style={field}>
              {t('group')}
              <input style={input} value={state.form.group} onChange={(event) => state.setForm({ group: event.target.value })} />
            </label>
            <label style={field}>
              {t('host')}
              <input style={input} value={state.form.host} onChange={(event) => state.setForm({ host: event.target.value })} />
            </label>
            <label style={field}>
              {t('port')}
              <input style={input} type="number" value={state.form.port} onChange={(event) => state.setForm({ port: Number(event.target.value) })} />
            </label>
            <label style={field}>
              {t('username')}
              <input style={input} value={state.form.username} onChange={(event) => state.setForm({ username: event.target.value })} />
            </label>
          </div>

          <div style={{ fontSize: 11, opacity: 0.55, textTransform: 'uppercase', letterSpacing: 0.4 }}>{t('securityMode')} / {t('password')}</div>
          <div style={formGrid}>
            <label style={field}>
              {t('securityMode')}
              <select
                style={input}
                value={state.form.securityMode}
                onChange={(event) => state.setForm({ securityMode: event.target.value as FormState['securityMode'] })}
              >
                <option value="read-only">{t('readOnly')}</option>
                <option value="safe-guard">{t('safeGuard')}</option>
                <option value="yolo">{t('yolo')}</option>
              </select>
            </label>
            <div style={field}>
              {t('authMethod')}
              <div style={row}>
                <button style={button} onClick={() => state.setForm({ authKind: 'password' })} disabled={state.form.authKind === 'password'}>
                  {t('password')}
                </button>
                <button style={button} onClick={() => state.setForm({ authKind: 'key' })} disabled={state.form.authKind === 'key'}>
                  {t('privateKey')}
                </button>
                <button style={button} onClick={() => state.setForm({ authKind: 'agent' })} disabled={state.form.authKind === 'agent'}>
                  {t('agent')}
                </button>
              </div>
            </div>
          </div>
          {state.form.authKind === 'password' && (
            <label style={field}>
              {t('password')} · {t('memoryOnly')}
              <input style={input} type="password" autoComplete="new-password" value={state.form.password} onChange={(event) => state.setForm({ password: event.target.value })} />
            </label>
          )}
          {state.form.authKind === 'key' && (
            <div style={formGrid}>
              <label style={field}>
                {t('keyPath')}
                <input style={input} value={state.form.keyPath} onChange={(event) => state.setForm({ keyPath: event.target.value })} />
              </label>
              <label style={field}>
                {t('passphrase')} · {t('memoryOnly')}
                <input style={input} type="password" autoComplete="new-password" value={state.form.passphrase} onChange={(event) => state.setForm({ passphrase: event.target.value })} />
              </label>
            </div>
          )}

          <div style={{ borderTop: '1px solid rgba(127,127,127,.18)', paddingTop: 8, marginTop: 2 }}>
            <label style={{ ...field, flexDirection: 'row', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={state.form.jumpEnabled} onChange={(event) => state.setForm({ jumpEnabled: event.target.checked })} />
              {t('jumpHost')}
            </label>
          </div>
          {state.form.jumpEnabled && (
            <div style={formGrid}>
              <label style={field}>
                {t('host')}
                <input style={input} value={state.form.jumpHost} onChange={(event) => state.setForm({ jumpHost: event.target.value })} />
              </label>
              <label style={field}>
                {t('port')}
                <input style={input} type="number" value={state.form.jumpPort} onChange={(event) => state.setForm({ jumpPort: Number(event.target.value) })} />
              </label>
              <label style={field}>
                {t('username')}
                <input style={input} value={state.form.jumpUsername} onChange={(event) => state.setForm({ jumpUsername: event.target.value })} />
              </label>
              <label style={field}>
                {t('password')}
                <input style={input} type="password" autoComplete="new-password" value={state.form.jumpPassword} onChange={(event) => state.setForm({ jumpPassword: event.target.value })} />
              </label>
            </div>
          )}

          <div style={row}>
            <button style={button} disabled={state.busy} onClick={() => void state.saveForm()}>
              {t('saveConnect')}
            </button>
            <button style={button} disabled={state.busy} onClick={state.closeForm}>
              {t('cancel')}
            </button>
          </div>
        </div>
      )}

      {state.form === undefined && (
        <details>
          <summary style={{ fontSize: 12, opacity: 0.75, cursor: 'pointer' }}>{t('pasteSsh')}</summary>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <input
              style={{ ...input, flex: 1 }}
              placeholder="ssh -p 31245 root@host"
              value={state.paste}
              onChange={(event) => state.setPaste(event.target.value)}
            />
            <button style={button} disabled={state.busy || state.paste.trim().length === 0} onClick={() => void state.parsePaste()}>
              {t('parse')}
            </button>
          </div>
        </details>
      )}
    </div>
  )
}
