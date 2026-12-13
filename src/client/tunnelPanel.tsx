import { useEffect, useState, type CSSProperties } from 'react'

type Call = (method: string, payload?: unknown) => Promise<any>
type Translate = (key: string) => string

interface Service {
  port: number
  process: string
  kind: string
  token?: string
}

interface Tunnel {
  id: string
  serverId: string
  remotePort: number
  localPort: number
  url: string
}

const box: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10 }
const row: CSSProperties = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }
const card: CSSProperties = {
  border: '1px solid rgba(127,127,127,.28)',
  borderRadius: 8,
  padding: 12,
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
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
const input: CSSProperties = {
  border: '1px solid rgba(127,127,127,.35)',
  borderRadius: 6,
  background: 'transparent',
  color: 'inherit',
  padding: '5px 8px',
  fontSize: 12,
}
const mono: CSSProperties = { fontFamily: 'ui-monospace, monospace', fontSize: 11, opacity: 0.7 }

export function TunnelPanel({
  call,
  t,
  serverId,
  online,
  active,
  openUrl,
}: {
  call: Call
  t: Translate
  serverId: string | undefined
  online: boolean
  active: boolean
  openUrl: (url: string) => Promise<void>
}) {
  const [services, setServices] = useState<Service[]>([])
  const [tunnels, setTunnels] = useState<Tunnel[]>([])
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [manualPort, setManualPort] = useState('')
  const [previewUrl, setPreviewUrl] = useState('')

  const openInBrowser = async (url: string) => {
    try {
      await openInBrowser(url)
    } catch {
      setNotice(`${t('openService')}: ${url}`)
    }
  }

  const refresh = async () => {
    try {
      const result = await call('tunnels.list', {})
      setTunnels(result?.tunnels ?? [])
    } catch {
      // A list failure should not hide the rest of the panel.
    }
  }

  useEffect(() => {
    if (!active) return
    void refresh()
    const timer = setInterval(() => void refresh(), 5000)
    return () => clearInterval(timer)
  }, [active, call])

  const discover = async () => {
    if (serverId === undefined) return
    setBusy(true)
    setNotice('')
    try {
      const result = await call('tunnels.discover', { serverId })
      setServices(result?.services ?? [])
      if ((result?.services ?? []).length === 0) setNotice(t('noServices'))
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const openPort = async () => {
    if (serverId === undefined) return
    const port = Number(manualPort)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      setNotice(t('invalidPort'))
      return
    }
    setBusy(true)
    setNotice('')
    try {
      const tunnel = await call('tunnels.open', { serverId, remotePort: port })
      setPreviewUrl(tunnel.url)
      await refresh()
      await openInBrowser(tunnel.url)
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const open = async (service: Service) => {
    if (serverId === undefined) return
    setBusy(true)
    try {
      const tunnel = await call('tunnels.open', { serverId, remotePort: service.port })
      await refresh()
      const url = service.token === undefined ? tunnel.url : `${tunnel.url}?token=${encodeURIComponent(service.token)}`
      setPreviewUrl(url)
      await openInBrowser(url)
    } catch (error: unknown) {
      setNotice(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section style={box}>
      <div style={row}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>{t('tunnelTitle')}</span>
        <button style={button} disabled={busy || !online || serverId === undefined} onClick={() => void discover()}>{t('discover')}</button>
        {!online && <span style={{ fontSize: 11, opacity: 0.7 }}>{t('connectFirst')}</span>}
        {notice.length > 0 && <span style={{ fontSize: 11, opacity: 0.75 }}>{notice}</span>}
      </div>
      <div style={row}>
        <input
          style={{ ...input, width: 110 }}
          type="number"
          min={1}
          max={65535}
          placeholder={t('manualPort')}
          value={manualPort}
          onChange={(event) => setManualPort(event.target.value)}
        />
        <button style={button} disabled={busy || !online || serverId === undefined} onClick={() => void openPort()}>{t('openPort')}</button>
      </div>

      {services.length === 0 && online && (
        <div style={{ border: '1px dashed rgba(127,127,127,.35)', borderRadius: 8, padding: 18, fontSize: 13, opacity: 0.75 }}>
          {t('tunnelEmpty')}
        </div>
      )}

      {services.map((service) => (
        <div style={card} key={service.port}>
          <div style={row}>
            <span style={{ fontWeight: 600 }}>{service.kind}</span>
            <span style={mono}>:{service.port}</span>
            <span style={{ ...mono, opacity: 0.55 }}>{service.process}</span>
            <button style={button} disabled={busy} onClick={() => void open(service)}>{t('openService')}</button>
          </div>
        </div>
      ))}

      {previewUrl.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div style={{ fontSize: 11, opacity: 0.6 }}>{t('inlinePreview')}</div>
          <iframe
            title={t('inlinePreview')}
            src={previewUrl}
            style={{ width: '100%', height: 340, border: '1px solid rgba(127,127,127,.3)', borderRadius: 8, background: '#fff' }}
            sandbox="allow-scripts allow-forms allow-same-origin allow-popups"
          />
        </div>
      )}

      {tunnels.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 12, opacity: 0.65 }}>{t('activeTunnels')}</div>
          {tunnels.map((tunnel) => (
            <div style={row} key={tunnel.id}>
              <span style={mono}>:{tunnel.remotePort} → 127.0.0.1:{tunnel.localPort}</span>
              <a href={tunnel.url} target="_blank" rel="noreferrer" style={{ ...mono, color: 'inherit' }}>{tunnel.url}</a>
              <button style={button} onClick={() => void openInBrowser(tunnel.url)}>{t('openService')}</button>
              <button style={button} onClick={() => void call('tunnels.close', { tunnelId: tunnel.id }).then(refresh)}>{t('closeTunnel')}</button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
