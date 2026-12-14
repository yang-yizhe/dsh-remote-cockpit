import { useEffect, useState, type CSSProperties } from 'react'

type Call = (method: string, payload?: unknown) => Promise<any>
type Translate = (key: string) => string
type Mode = 'memory' | 'vault' | 'credentials'

interface Status {
  mode: Mode
  locked: boolean
  vaultConfigured: boolean
  vaultPath: string
  credentialsAvailable: boolean
}

const box: CSSProperties = {
  border: '1px solid rgba(127,127,127,.3)',
  borderRadius: 8,
  padding: '8px 12px',
  fontSize: 12,
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
}
const summary: CSSProperties = {
  cursor: 'pointer',
  fontWeight: 600,
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  margin: 0,
  padding: 0,
  lineHeight: '18px',
  listStyle: 'none',
}
const row: CSSProperties = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }
const input: CSSProperties = {
  padding: '5px 8px',
  borderRadius: 6,
  border: '1px solid rgba(127,127,127,.35)',
  background: 'transparent',
  color: 'inherit',
  fontSize: 12,
}
const button: CSSProperties = {
  border: '1px solid rgba(127,127,127,.45)',
  borderRadius: 6,
  background: 'transparent',
  color: 'inherit',
  padding: '5px 9px',
  cursor: 'pointer',
  fontSize: 12,
}

export function SecurityPanel({ call, t }: { call: Call; t: Translate }) {
  const [status, setStatus] = useState<Status | undefined>(undefined)
  const [mode, setMode] = useState<Mode>('memory')
  const [passphrase, setPassphrase] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [audit, setAudit] = useState<any[]>([])

  const refresh = async () => {
    try {
      const next = await call('security.status', {})
      setStatus(next)
      setMode(next.mode)
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  useEffect(() => {
    void refresh()
  }, [call])

  const apply = async () => {
    setBusy(true)
    setNotice('')
    try {
      await call('security.setMode', { mode, passphrase: passphrase.length > 0 ? passphrase : undefined })
      setPassphrase('')
      setNotice('Secret mode updated.')
      await refresh()
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const lock = async () => {
    setBusy(true)
    try {
      await call('security.lock', {})
      setPassphrase('')
      setNotice('Vault locked.')
      await refresh()
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const loadAudit = async () => {
    try {
      const result = await call('security.audit', { limit: 20 })
      setAudit(result?.entries ?? [])
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <details style={box}>
      <summary style={summary}>
        <span style={{ opacity: 0.45, fontSize: 11 }}>▾</span>
        {t('security')} · {status?.mode ?? 'memory'}
        {status?.locked === true ? ` · ${t('vaultLocked')}` : ''}
      </summary>
      <div style={row}>
        <span>{t('secretMode')}</span>
        <select style={input} value={mode} onChange={(event) => setMode(event.target.value as Mode)}>
          <option value="memory">{t('secretMemory')}</option>
          <option value="vault">{t('secretVault')}</option>
          <option value="credentials">{t('secretCredentials')}</option>
        </select>
        <input
          style={{ ...input, minWidth: 190 }}
          type="password"
          autoComplete="new-password"
          placeholder={t('vaultPassphrase')}
          value={passphrase}
          onChange={(event) => setPassphrase(event.target.value)}
        />
        <button style={button} disabled={busy} onClick={() => void apply()}>
          {t('apply')}
        </button>
        {status?.mode === 'vault' && !status.locked && (
          <button style={button} disabled={busy} onClick={() => void lock()}>
            {t('lockVault')}
          </button>
        )}
        <button style={button} disabled={busy} onClick={() => void loadAudit()}>
          {t('audit')}
        </button>
      </div>
      <div style={{ opacity: 0.7 }}>
        {status?.mode === 'memory' && t('memoryNote')}
        {status?.mode === 'vault' && (status.locked ? t('vaultLockedNote') : t('vaultUnlockedNote'))}
        {status?.mode === 'credentials' && t('credentialsNote')}
      </div>
      {notice.length > 0 && <div style={{ opacity: 0.8 }}>{notice}</div>}
      {audit.length > 0 && (
        <div style={{ maxHeight: 120, overflow: 'auto', fontFamily: 'ui-monospace, monospace', fontSize: 11 }}>
          {audit.map((entry, index) => (
            <div key={index}>{`${entry.at} ${entry.serverId} exit=${entry.exitCode} ${entry.command}`}</div>
          ))}
        </div>
      )}
    </details>
  )
}
