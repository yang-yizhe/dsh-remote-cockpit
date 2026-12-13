import { useEffect, useState, type CSSProperties } from 'react'

type Call = (method: string, payload?: unknown) => Promise<any>
type Translate = (key: string) => string

interface Entry {
  name: string
  path: string
  directory: boolean
  size: number
  mtime?: number
}

interface FileView {
  path: string
  content: string
  size: number
  truncated: boolean
  binary: boolean
}

const box: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 8 }
const row: CSSProperties = { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }
const button: CSSProperties = {
  border: '1px solid rgba(127,127,127,.4)',
  borderRadius: 6,
  background: 'transparent',
  color: 'inherit',
  padding: '4px 8px',
  fontSize: 12,
  cursor: 'pointer',
}
const list: CSSProperties = {
  border: '1px solid rgba(127,127,127,.25)',
  borderRadius: 8,
  maxHeight: 260,
  overflow: 'auto',
}
const entry: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 8,
  width: '100%',
  border: 0,
  borderBottom: '1px solid rgba(127,127,127,.12)',
  background: 'transparent',
  color: 'inherit',
  textAlign: 'left',
  padding: '6px 9px',
  cursor: 'pointer',
  fontSize: 12,
}
const mono: CSSProperties = { fontFamily: 'ui-monospace, monospace', fontSize: 11 }
const preview: CSSProperties = {
  margin: 0,
  maxHeight: 360,
  overflow: 'auto',
  border: '1px solid rgba(127,127,127,.25)',
  borderRadius: 8,
  padding: 10,
  fontSize: 11.5,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
}

function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
}

export function FilesPanel({
  call,
  t,
  serverId,
  online,
  active,
  serverLabel,
}: {
  call: Call
  t: Translate
  serverId: string | undefined
  online: boolean
  active: boolean
  serverLabel?: string
}) {
  const [path, setPath] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])
  const [file, setFile] = useState<FileView | undefined>(undefined)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async (target: string) => {
    if (serverId === undefined) return
    setBusy(true)
    setError('')
    setFile(undefined)
    try {
      const result = await call('files.list', { serverId, path: target })
      setPath(String(result?.path ?? target))
      setEntries(result?.entries ?? [])
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (active && online && serverId !== undefined) void load('')
  }, [active, online, serverId])

  const openFile = async (target: string) => {
    if (serverId === undefined) return
    setBusy(true)
    setError('')
    try {
      setFile(await call('files.read', { serverId, path: target }))
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section style={box}>
      <div style={row}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>{t('filesTitle')}{serverLabel === undefined ? '' : ` · ${serverLabel}`}</span>
        <span style={{ ...mono, opacity: 0.45 }}>SFTP</span>
        <span style={{ ...mono, opacity: 0.65 }}>{path || '~'}</span>
        <button style={button} disabled={busy || !online} onClick={() => void load(path)}>{t('refresh')}</button>
        <button
          style={button}
          disabled={busy || !online || path === '/'}
          onClick={() => void load(path === '/' ? '' : path.slice(0, path.lastIndexOf('/')) || '/')}
        >
          {t('up')}
        </button>
        {!online && <span style={{ fontSize: 11, opacity: 0.7 }}>{t('connectFirst')}</span>}
      </div>
      {error.length > 0 && <div style={{ fontSize: 12, color: '#cf222e' }}>{error}</div>}
      <div style={list}>
        {entries.map((item) => (
          <button key={item.path} style={entry} onClick={() => void (item.directory ? load(item.path) : openFile(item.path))}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {item.directory ? '📁 ' : '📄 '}{item.name}
            </span>
            <span style={{ ...mono, opacity: 0.55 }}>{item.directory ? '' : sizeText(item.size)}</span>
          </button>
        ))}
        {entries.length === 0 && online && <div style={{ padding: 14, fontSize: 12, opacity: 0.65 }}>{t('emptyDirectory')}</div>}
      </div>
      {file !== undefined && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={row}>
            <span style={{ ...mono, opacity: 0.8 }}>{file.path}</span>
            <span style={{ ...mono, opacity: 0.55 }}>{sizeText(file.size)}{file.truncated ? ' · truncated' : ''}</span>
          </div>
          {file.binary ? (
            <div style={{ fontSize: 12, opacity: 0.7 }}>{t('binaryFile')}</div>
          ) : (
            <pre style={preview}>{file.content}</pre>
          )}
        </div>
      )}
    </section>
  )
}
