import { useEffect, useState, type CSSProperties } from 'react'

type Call = (method: string, payload?: unknown) => Promise<any>
type Translate = (key: string) => string

interface FileView {
  path: string
  content: string
  size: number
  truncated: boolean
  binary: boolean
}

const page: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  height: '100%',
  padding: 12,
  boxSizing: 'border-box',
  overflow: 'auto',
}
const mono: CSSProperties = { fontFamily: 'ui-monospace, monospace', fontSize: 11 }
const button: CSSProperties = {
  border: '1px solid rgba(127,127,127,.4)',
  borderRadius: 6,
  background: 'transparent',
  color: 'inherit',
  padding: '3px 8px',
  fontSize: 11,
  cursor: 'pointer',
}
const pre: CSSProperties = {
  margin: 0,
  padding: 12,
  border: '1px solid rgba(127,127,127,.25)',
  borderRadius: 8,
  fontSize: 12,
  lineHeight: 1.5,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  background: 'rgba(127,127,127,.04)',
}

function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
}

export function RemoteFileTab({
  call,
  t,
  useTabInfo,
}: {
  call: Call
  t: Translate
  useTabInfo?: () => { tab?: { navigation?: { params?: { serverId?: string; path?: string; title?: string } } } }
}) {
  const params = useTabInfo?.()?.tab?.navigation?.params
  const serverId = params?.serverId
  const path = params?.path ?? ''
  const [file, setFile] = useState<FileView | undefined>(undefined)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (serverId === undefined || path.length === 0) return
    let cancelled = false
    setError('')
    call('files.read', { serverId, path })
      .then((value) => {
        if (!cancelled) {
          setFile(value)
          setDraft(value.content)
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught))
      })
    return () => {
      cancelled = true
    }
  }, [call, serverId, path])

  const save = async () => {
    if (serverId === undefined || file === undefined) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await call('files.write', { serverId, path, content: draft })
      setFile({ ...file, content: draft, size: new TextEncoder().encode(draft).length })
      setEditing(false)
      setNotice(t('fileSaved'))
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={page}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 600 }}>{params?.title ?? path.split('/').pop() ?? t('fileTab')}</span>
        {file !== undefined && <span style={{ ...mono, opacity: 0.55 }}>{sizeText(file.size)}{file.truncated ? ' · truncated' : ''}</span>}
        {file !== undefined && !file.binary && !file.truncated && (
          editing ? (
            <>
              <button style={button} disabled={saving} onClick={() => void save()}>{t('fileSave')}</button>
              <button style={button} disabled={saving} onClick={() => { setDraft(file.content); setEditing(false); setError('') }}>{t('cancel')}</button>
            </>
          ) : (
            <button style={button} onClick={() => { setDraft(file.content); setEditing(true); setNotice('') }}>{t('fileEdit')}</button>
          )
        )}
        {notice.length > 0 && <span style={{ fontSize: 11, opacity: 0.65 }}>{notice}</span>}
      </div>
      <div style={{ ...mono, opacity: 0.6 }}>{path}</div>
      {error.length > 0 && <div style={{ color: '#cf222e', fontSize: 12 }}>{error}</div>}
      {file !== undefined && (file.binary
        ? <div style={{ fontSize: 12, opacity: 0.7 }}>{t('binaryFile')}</div>
        : editing
          ? <textarea style={{ ...pre, minHeight: 360, resize: 'vertical' }} value={draft} onChange={(event) => setDraft(event.target.value)} />
          : <pre style={pre}>{file.content}</pre>)}
    </div>
  )
}
