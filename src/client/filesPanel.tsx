import { useEffect, useRef, useState, type CSSProperties } from 'react'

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
const iconButton: CSSProperties = {
  border: '1px solid rgba(127,127,127,.32)',
  borderRadius: 6,
  background: 'transparent',
  color: 'inherit',
  minWidth: 28,
  height: 26,
  padding: '0 7px',
  fontSize: 14,
  lineHeight: 1,
  cursor: 'pointer',
}
const button: CSSProperties = {
  border: '1px solid rgba(127,127,127,.4)',
  borderRadius: 6,
  background: 'transparent',
  color: 'inherit',
  padding: '5px 9px',
  fontSize: 12,
  cursor: 'pointer',
}
const list: CSSProperties = {
  border: '1px solid rgba(127,127,127,.22)',
  borderRadius: 8,
  maxHeight: 250,
  overflow: 'auto',
}
const entryStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 8,
  width: '100%',
  border: 0,
  borderBottom: '1px solid rgba(127,127,127,.1)',
  background: 'transparent',
  color: 'inherit',
  textAlign: 'left',
  padding: '5px 8px',
  cursor: 'pointer',
  fontSize: 12,
}
const mono: CSSProperties = { fontFamily: 'ui-monospace, monospace', fontSize: 11 }
const preview: CSSProperties = {
  margin: 0,
  maxHeight: 320,
  overflow: 'auto',
  border: '1px solid rgba(127,127,127,.22)',
  borderRadius: 8,
  padding: 10,
  fontSize: 11.5,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
}
const crumb: CSSProperties = {
  border: 0,
  background: 'transparent',
  color: 'inherit',
  padding: '1px 2px',
  fontSize: 11,
  fontFamily: 'ui-monospace, monospace',
  cursor: 'pointer',
  opacity: 0.85,
}
const search: CSSProperties = {
  border: '1px solid rgba(127,127,127,.32)',
  borderRadius: 6,
  background: 'transparent',
  color: 'inherit',
  padding: '4px 7px',
  fontSize: 12,
  width: 150,
}


const iconSvg = { width: 16, height: 16, display: 'block' } as const

function RefreshIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={iconSvg} aria-hidden><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>
}

function FolderPlusIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={iconSvg} aria-hidden><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M12 11v6M9 14h6"/></svg>
}

function UploadIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={iconSvg} aria-hidden><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/></svg>
}

function SearchIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={iconSvg} aria-hidden><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
}

function IconButton({ label, disabled, onClick, children }: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  const [hover, setHover] = useState(false)
  return (
    <span
      style={{ position: 'relative', display: 'inline-flex' }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={onClick}
        style={{ ...iconButton, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
      >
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

function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
}

export function FilesPanel({
  call,
  t,
  serverId,
  serverLabel,
  online,
  active,
  openRemoteFile,
  openJupyter,
}: {
  call: Call
  t: Translate
  serverId: string | undefined
  serverLabel?: string
  online: boolean
  active: boolean
  openRemoteFile: (serverId: string, path: string, title: string) => Promise<void>
  openJupyter: (serverId: string) => Promise<void>
}) {
  const [path, setPath] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])
  const [file, setFile] = useState<FileView | undefined>(undefined)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState('')
  const [showFilter, setShowFilter] = useState(false)
  const uploadRef = useRef<HTMLInputElement>(null)
  const cacheRef = useRef(new Map<string, { path: string; entries: Entry[]; at: number }>())

  const load = async (target: string, force = false) => {
    if (serverId === undefined) return
    const key = target.length === 0 ? '~' : target
    const cached = cacheRef.current.get(key)
    if (!force && cached !== undefined && Date.now() - cached.at < 30_000) {
      setPath(cached.path)
      setEntries(cached.entries)
      setBusy(false)
      setError('')
      return
    }
    setBusy(true)
    setError('')
    setFile(undefined)
    try {
      const result = await call('files.list', { serverId, path: target })
      const resolvedPath = String(result?.path ?? target)
      const nextEntries: Entry[] = result?.entries ?? []
      cacheRef.current.set(key, { path: resolvedPath, entries: nextEntries, at: Date.now() })
      cacheRef.current.set(resolvedPath, { path: resolvedPath, entries: nextEntries, at: Date.now() })
      setPath(resolvedPath)
      setEntries(nextEntries)
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (active && online && serverId !== undefined) void load('')
  }, [active, online, serverId])

  const openFile = async (item: Entry) => {
    if (serverId === undefined) return
    setBusy(true)
    setError('')
    try {
      await openRemoteFile(serverId, item.path, item.name)
    } catch {
      // If the right Sidebar is unavailable, fall back to the inline preview.
      try {
        setFile(await call('files.read', { serverId, path: item.path }))
      } catch (caught: unknown) {
        setError(caught instanceof Error ? caught.message : String(caught))
      }
    } finally {
      setBusy(false)
    }
  }

  const newFolder = async () => {
    if (serverId === undefined) return
    const name = window.prompt(t('folderName'))
    if (name === null || name.trim().length === 0) return
    setBusy(true)
    try {
      await call('files.mkdir', { serverId, path, name: name.trim() })
      await load(path)
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy(false)
    }
  }

  const upload = async (fileInput: File) => {
    if (serverId === undefined) return
    setBusy(true)
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result ?? ''))
        reader.onerror = () => reject(reader.error ?? new Error('Read failed'))
        reader.readAsDataURL(fileInput)
      })
      await call('files.upload', {
        serverId,
        path,
        name: fileInput.name,
        data: dataUrl.slice(dataUrl.indexOf(',') + 1),
      })
      await load(path)
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy(false)
      if (uploadRef.current !== null) uploadRef.current.value = ''
    }
  }

  const parts = path.split('/').filter(Boolean)
  const visible = entries.filter((item) => filter.length === 0 || item.name.toLowerCase().includes(filter.toLowerCase()))

  return (
    <section style={box}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={row}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{t('filesTitle')}</span>
          <span style={{ ...mono, opacity: 0.45 }}>SFTP</span>
          {serverLabel !== undefined && <span style={{ fontSize: 11, opacity: 0.65 }}>{serverLabel}</span>}
        </div>
        <button
          style={{ ...button, flex: '0 0 auto' }}
          disabled={!online || serverId === undefined || busy}
          onClick={() => {
            if (serverId === undefined) return
            setError('')
            void openJupyter(serverId).catch((caught: unknown) => {
              setError(caught instanceof Error ? caught.message : String(caught))
            })
          }}
        >
          Jupyter
        </button>
      </div>

      <div style={row}>
        <IconButton label={t('refresh')} disabled={busy || !online} onClick={() => void load(path, true)}><RefreshIcon /></IconButton>
        <IconButton label={t('newFolder')} disabled={busy || !online} onClick={() => void newFolder()}><FolderPlusIcon /></IconButton>
        <IconButton label={t('upload')} disabled={busy || !online} onClick={() => uploadRef.current?.click()}><UploadIcon /></IconButton>
        <input
          ref={uploadRef}
          type="file"
          hidden
          onChange={(event) => {
            const chosen = event.target.files?.[0]
            if (chosen !== undefined) void upload(chosen)
          }}
        />
        <IconButton label={t('filter')} disabled={!online} onClick={() => setShowFilter((value) => !value)}><SearchIcon /></IconButton>
        {showFilter && (
          <input style={search} autoFocus placeholder={t('filter')} value={filter} onChange={(event) => setFilter(event.target.value)} />
        )}
        {busy && <span style={{ fontSize: 11, opacity: 0.55 }}>{t('loading')}</span>}
        {!online && <span style={{ fontSize: 11, opacity: 0.7 }}>{t('connectFirst')}</span>}
      </div>

      <div style={row}>
        <button style={crumb} onClick={() => void load('/')}>/</button>
        {parts.map((part, index) => {
          const target = `/${parts.slice(0, index + 1).join('/')}`
          return (
            <span key={target} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
              <button style={crumb} onClick={() => void load(target)}>{part}</button>
              {index < parts.length - 1 && <span style={{ ...mono, opacity: 0.35 }}>/</span>}
            </span>
          )
        })}
      </div>

      {error.length > 0 && <div style={{ fontSize: 12, color: '#cf222e' }}>{error}</div>}

      <div style={list}>
        {visible.map((item) => (
          <button key={item.path} style={entryStyle} onClick={() => void (item.directory ? load(item.path) : openFile(item))}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {item.directory ? '📁 ' : '📄 '}{item.name}
            </span>
            <span style={{ ...mono, opacity: 0.55 }}>{item.directory ? '' : sizeText(item.size)}</span>
          </button>
        ))}
        {visible.length === 0 && online && <div style={{ padding: 12, fontSize: 12, opacity: 0.65 }}>{t('emptyDirectory')}</div>}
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
