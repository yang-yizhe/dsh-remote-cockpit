import { useEffect, useState, type CSSProperties } from 'react'
import { ServerBar, useServers } from './serverBar.tsx'
import { SecurityPanel } from './securityPanel.tsx'
import { Monitor } from './monitor.tsx'
import { JobsPanel } from './jobsPanel.tsx'
import { PlannerPanel } from './plannerPanel.tsx'
import { TunnelPanel } from './tunnelPanel.tsx'
import { FilesPanel } from './filesPanel.tsx'
import { RemoteFileTab } from './fileTab.tsx'
import type { Call } from './serverBar.tsx'

type Translate = (key: string) => string
type TabId = 'monitor' | 'jobs' | 'planner' | 'files' | 'tunnel'

const CHANNEL = '/cockpit'
const NS = 'cockpit'

const dictionaries = {
  en: {
    panel: 'Cockpit',
    title: 'Remote compute cockpit',
    subtitle: 'SSH servers, GPU telemetry, durable jobs, and prompt-driven plans.',
    addServer: 'Add server',
    serverLabel: 'Server',
    noServers: 'No servers yet',
    connect: 'Connect',
    disconnect: 'Disconnect',
    edit: 'Edit',
    delete: 'Delete',
    trustConnect: 'Trust and connect',
    alias: 'Alias',
    group: 'Group',
    host: 'Host',
    port: 'Port',
    username: 'User',
    password: 'Password',
    privateKey: 'Private key',
    agent: 'SSH agent',
    memoryOnly: 'memory only',
    keyPath: 'Key path',
    passphrase: 'Passphrase',
    jumpHost: 'Use a jump host',
    saveConnect: 'Save and connect',
    cancel: 'Cancel',
    pasteSsh: 'Paste an SSH command',
    parse: 'Parse',
    copySnapshot: 'Copy snapshot',
    copied: 'Copied',
    lastUpdate: 'Last update',
    refresh: 'Refresh',
    logs: 'Logs',
    stop: 'Stop',
    restart: 'Restart',
    openSessionFirst: 'Open a Session before creating a plan.',
    planName: 'Plan name',
    chooseServer: 'Choose a server',
    chooseSession: 'Target session',
    chooseWorkspace: 'Workspace',
    connection: 'Connection',
    newFolder: 'New folder',
    folderName: 'Folder name',
    upload: 'Upload',
    filter: 'Filter',
    loading: 'Loading…',
    inlinePreview: 'Inline preview',
    openedInSidebar: 'Opened in the right sidebar.',
    openFailed: 'Could not open in the right sidebar',
    openExternal: 'Open externally',
    reverseTitle: 'Reverse tunnel (remote → local)',
    remotePort: 'Remote port',
    localHost: 'Local host',
    localPort: 'Local port',
    addReverse: 'Add reverse',
    reverseHint: 'The remote server can reach your local proxy/VPN at 127.0.0.1:<remote port>.',
    createPlan: 'Create plan',
    newPlan: 'New plan',
    confirmSend: 'Confirm and send',
    runStep: 'Run step',
    markDone: 'Mark done',
    markFailed: 'Mark failed',
    stepTitle: 'Step title',
    promptStep: 'Prompt step',
    shellStep: 'Shell step',
    commandPlaceholder: 'Remote command for this shell step',
    promptPlaceholder: 'Prompt to send after confirmation; supports {{plan.name}}, {{step.title}}, {{prev.exitCode}}, {{prev.summary}}',
    addStep: 'Add step',
    discover: 'Discover services',
    noServices: 'No known web services found; add a port manually or start Jupyter.',
    connectFirst: 'Connect a server first.',
    openService: 'Open',
    activeTunnels: 'Active tunnels',
    closeTunnel: 'Close tunnel',
    manualPort: 'Port',
    openPort: 'Open port',
    invalidPort: 'Port must be 1-65535.',
    openCockpit: 'Cockpit',
    armAuto: 'Arm Auto-Pilot',
    disarmAuto: 'Disarm',
    suggestSteps: 'Ask DSH to propose steps',
    maxSteps: 'Max auto steps',
    armConfirm: 'Auto-Pilot will send prompts and run allowed shell steps without asking each time. Arm it?',
    autoArmed: 'Auto-Pilot armed',
    autoOff: 'Auto-Pilot off',
    killAll: 'Pause all plans',
    save: 'Save',
    editStep: 'Edit step',
    moveUp: 'Move up',
    moveDown: 'Move down',
    planNameRequired: 'Enter a plan name.',
    selectServerFirst: 'Select a server at the top first.',
    stepTitleRequired: 'Enter a step title.',
    stepBodyRequired: 'Enter a prompt or shell command.',
    timeRequired: 'Choose a date and time.',
    steps: 'Steps',
    deletePlan: 'Delete plan',
    resumePlan: 'Resume',
    deletePlanConfirm: 'Delete this plan and all of its steps?',
    targetSession: 'Target session',
    newSessionWorkspace: 'New session workspace',
    createAndUse: 'Create and use',
    plannerHelpOn: 'Auto-Pilot is ON: ready Prompt steps are sent automatically and allowed Shell steps run automatically. Failure stops the plan; the step budget applies.',
    plannerHelpOff: 'Auto-Pilot is OFF: triggers still make steps ready, but Prompt steps wait for Confirm and Shell steps wait for Run.',
    autoPilot: 'Auto-Pilot',
    plannerHelp: 'Auto-Pilot armed: ready Prompt steps are sent and allowed Shell steps run automatically, bounded by the step budget. It stops on failure; manual and at/GPU triggers still wait for their condition. Triggers are relative to the previous step: after-success means after the previous step succeeds, after-failure means after it fails.',
    'triggerHelp_after-success': 'Runs after the previous step succeeds.',
    'triggerHelp_after-failure': 'Runs after the previous step fails.',
    'triggerHelp_manual': 'Waits until you press Confirm/Run.',
    'triggerHelp_at': 'Becomes ready at the chosen date/time.',
    'triggerHelp_gpu-idle': 'Becomes ready when the GPU has enough free VRAM for the hold duration.',
    deleteStep: 'Delete step',
    deleteStepConfirm: 'Delete this step?',
    newSession: 'New session',
    defaultWorkspace: 'Default workspace',
    stepAdded: 'Step added.',
    triggerAfterSuccess: 'After success',
    triggerAfterFailure: 'After failure',
    triggerManual: 'Manual',
    triggerAt: 'At time',
    triggerGpuIdle: 'GPU idle',
    gpuIndex: 'GPU index',
    minFreeMiB: 'Min free MiB',
    holdSec: 'Hold seconds',
    security: 'Security',
    securityMode: 'Security mode',
    readOnly: 'Read-only',
    safeGuard: 'Safe-guard',
    yolo: 'YOLO',
    secretMode: 'Secret mode',
    secretMemory: 'Memory',
    secretVault: 'Encrypted vault',
    secretCredentials: 'DSH credentials',
    vaultPassphrase: 'Vault passphrase',
    vaultLocked: 'locked',
    apply: 'Apply',
    lockVault: 'Lock vault',
    audit: 'Audit',
    memoryNote: 'Default: secrets live in this Desktop process. Plugin reloads keep them; quitting DSH clears them.',
    vaultLockedNote: 'Vault is locked; unlock with the passphrase to connect with saved secrets.',
    vaultUnlockedNote: 'Vault is unlocked; secrets are AES-256-GCM encrypted at rest.',
    credentialsNote: 'Convenience mode: the DSH credential file is readable by the same OS user.',
    statusChecking: 'Checking host…',
    statusOnline: 'Host connected',
    statusOffline: 'Host unavailable',
    tabMonitor: 'Monitor',
    tabJobs: 'Jobs',
    tabPlanner: 'Planner',
    tabTunnel: 'Tunnel',
    tabFiles: 'Remote files',
    filesTitle: 'Remote files',
    fileTab: 'Remote file',
    fileEdit: 'Edit',
    fileSave: 'Save',
    fileSaved: 'Saved.',
    up: 'Up',
    emptyDirectory: 'This directory is empty.',
    binaryFile: 'Binary file preview is not supported.',
    monitorTitle: 'Live telemetry',
    monitorEmpty: 'Connect a server to start GPU and CPU telemetry.',
    jobsTitle: 'Background jobs',
    jobsEmpty: 'Durable tmux jobs arrive after the SSH layer is in place.',
    plannerTitle: 'Prompt pipeline',
    plannerEmpty: 'Create a plan once a server is connected. Each step can carry its own prompt.',
    tunnelTitle: 'Web services',
    tunnelEmpty: 'Jupyter, TensorBoard, and Gradio tunnels arrive after the job runner.',
    gpu: 'GPU',
    cpu: 'CPU',
    memory: 'Memory',
    disk: 'Disk',
    network: 'Network',
    uptime: 'Uptime',
    placeholder: 'No data',
    coming: 'Coming next',
    footer: 'Secrets stay on the Host. The default secret mode is memory-only.',
  },
  zh: {
    panel: '驾驶舱',
    title: '远程算力驾驶舱',
    subtitle: 'SSH 服务器、GPU 遥测、持久任务与提示词流水线。',
    addServer: '添加服务器',
    serverLabel: '服务器',
    noServers: '还没有服务器',
    connect: '连接',
    disconnect: '断开',
    edit: '编辑',
    delete: '删除',
    trustConnect: '信任并连接',
    alias: '别名',
    group: '分组',
    host: '主机',
    port: '端口',
    username: '用户',
    password: '密码',
    privateKey: '私钥',
    agent: 'SSH Agent',
    memoryOnly: '仅内存',
    keyPath: '私钥路径',
    passphrase: 'Passphrase',
    jumpHost: '使用跳板机',
    saveConnect: '保存并连接',
    cancel: '取消',
    pasteSsh: '粘贴 SSH 命令',
    parse: '解析',
    copySnapshot: '复制快照',
    copied: '已复制',
    lastUpdate: '最后更新',
    refresh: '刷新',
    logs: '日志',
    stop: '停止',
    restart: '重启',
    openSessionFirst: '请先打开一个会话再创建计划。',
    planName: '计划名称',
    chooseServer: '选择服务器',
    chooseSession: '目标会话',
    chooseWorkspace: '工作区',
    connection: '连接',
    newFolder: '新建文件夹',
    folderName: '文件夹名称',
    upload: '上传',
    filter: '筛选',
    loading: '加载中…',
    inlinePreview: '内嵌预览',
    openedInSidebar: '已在右侧打开。',
    openFailed: '无法在右侧打开',
    openExternal: '在外部浏览器打开',
    reverseTitle: '反向隧道（远端 → 本机）',
    remotePort: '远端端口',
    localHost: '本机地址',
    localPort: '本机端口',
    addReverse: '添加反向',
    reverseHint: '远端可通过 127.0.0.1:<远端端口> 访问你本机的代理/VPN。',
    createPlan: '创建计划',
    newPlan: '新建计划',
    confirmSend: '确认并发送',
    runStep: '运行步骤',
    markDone: '标记完成',
    markFailed: '标记失败',
    stepTitle: '步骤标题',
    promptStep: '提示词步骤',
    shellStep: 'Shell 步骤',
    commandPlaceholder: '该 Shell 步骤的远端命令',
    promptPlaceholder: '确认后发送的提示词；支持 {{plan.name}}、{{step.title}}、{{prev.exitCode}}、{{prev.summary}}',
    addStep: '添加步骤',
    discover: '发现服务',
    noServices: '没有发现已知 Web 服务；可手动添加端口或先启动 Jupyter。',
    connectFirst: '请先连接服务器。',
    openService: '打开',
    activeTunnels: '活动隧道',
    closeTunnel: '关闭隧道',
    manualPort: '端口',
    openPort: '打开端口',
    invalidPort: '端口必须是 1-65535。',
    openCockpit: '驾驶舱',
    armAuto: '启用 Auto-Pilot',
    disarmAuto: '解除',
    suggestSteps: '让 DSH 补全步骤',
    maxSteps: '最大自动步数',
    armConfirm: 'Auto-Pilot 将自动发送 Prompt 并执行允许的 Shell 步骤，不再逐步询问。确认启用？',
    autoArmed: 'Auto-Pilot 已启用',
    autoOff: 'Auto-Pilot 未启用',
    killAll: '全部暂停',
    save: '保存',
    editStep: '编辑步骤',
    moveUp: '上移',
    moveDown: '下移',
    planNameRequired: '请输入计划名称。',
    selectServerFirst: '请先在最上面选择服务器。',
    stepTitleRequired: '请输入步骤标题。',
    stepBodyRequired: '请输入 Prompt 或 Shell 命令。',
    timeRequired: '请选择日期时间。',
    steps: '步骤',
    deletePlan: '删除计划',
    resumePlan: '继续',
    deletePlanConfirm: '删除整个计划及其所有步骤？',
    targetSession: '目标会话',
    newSessionWorkspace: '新会话工作区',
    createAndUse: '创建并使用',
    plannerHelpOn: 'Auto-Pilot 已开启：ready 的 Prompt 自动发送，允许的 Shell 自动运行；失败即停，并受步数预算限制。',
    plannerHelpOff: 'Auto-Pilot 未开启：触发器仍会让步骤变 ready，但 Prompt 需要手动确认，Shell 需要手动运行。',
    autoPilot: 'Auto-Pilot',
    plannerHelp: '启用 Auto-Pilot 后，ready 的 Prompt 步骤会自动发送，允许的 Shell 步骤会自动运行，受步数预算限制；失败即停。手动和指定时间/GPU 条件仍按各自条件等待。触发器相对上一步：成功后=上一步成功后，失败后=上一步失败后。',
    'triggerHelp_after-success': '上一步成功后执行。',
    'triggerHelp_after-failure': '上一步失败后执行。',
    'triggerHelp_manual': '只有你点确认/运行才执行。',
    'triggerHelp_at': '到达指定日期时间后变 ready。',
    'triggerHelp_gpu-idle': 'GPU 空闲显存达到阈值并持续指定秒数后变 ready。',
    deleteStep: '删除步骤',
    deleteStepConfirm: '删除这个步骤？',
    newSession: '新建会话',
    defaultWorkspace: '默认工作区',
    stepAdded: '步骤已添加。',
    triggerAfterSuccess: '成功后',
    triggerAfterFailure: '失败后',
    triggerManual: '手动',
    triggerAt: '指定时间',
    triggerGpuIdle: 'GPU 空闲',
    gpuIndex: 'GPU 编号',
    minFreeMiB: '最小空闲 MiB',
    holdSec: '持续秒数',
    security: '安全',
    securityMode: '安全模式',
    readOnly: '只读',
    safeGuard: '标准防护',
    yolo: 'YOLO',
    secretMode: '凭据模式',
    secretMemory: '仅内存',
    secretVault: '加密保险箱',
    secretCredentials: 'DSH 凭据',
    vaultPassphrase: '保险箱口令',
    vaultLocked: '已锁定',
    apply: '应用',
    lockVault: '锁定保险箱',
    audit: '审计',
    memoryNote: '默认：凭据只存在 Host 内存，重启即消失。',
    vaultLockedNote: '保险箱已锁定；输入口令解锁后才能使用已保存的凭据。',
    vaultUnlockedNote: '保险箱已解锁；凭据以 AES-256-GCM 加密落盘。',
    credentialsNote: '便利模式：DSH 凭据文件与当前用户可读，不能防御同用户进程。',
    statusChecking: '正在检查 Host…',
    statusOnline: 'Host 已连接',
    statusOffline: 'Host 不可用',
    tabMonitor: '监控',
    tabJobs: '任务',
    tabPlanner: '规划',
    tabTunnel: '隧道',
    tabFiles: '文件',
    filesTitle: '远端文件',
    fileTab: '远程文件',
    fileEdit: '编辑',
    fileSave: '保存',
    fileSaved: '已保存。',
    up: '上一级',
    emptyDirectory: '这个目录是空的。',
    binaryFile: '暂不支持二进制文件预览。',
    monitorTitle: '实时遥测',
    monitorEmpty: '连接服务器后开始显示 GPU 与 CPU 指标。',
    jobsTitle: '后台任务',
    jobsEmpty: 'SSH 层就绪后提供 tmux 持久任务。',
    plannerTitle: '提示词流水线',
    plannerEmpty: '连接服务器后创建计划；每个步骤都可以预设提示词。',
    tunnelTitle: 'Web 服务',
    tunnelEmpty: '任务托管完成后提供 Jupyter、TensorBoard、Gradio 隧道。',
    gpu: 'GPU',
    cpu: 'CPU',
    memory: '内存',
    disk: '磁盘',
    network: '网络',
    uptime: '运行时间',
    placeholder: '暂无数据',
    coming: '后续步骤',
    footer: '凭据只留在 Host；默认模式仅使用内存。',
  },
}

const panel: CSSProperties = {
  height: '100%',
  boxSizing: 'border-box',
  overflow: 'auto',
  padding: 24,
  display: 'flex',
  flexDirection: 'column',
  gap: 18,
  color: 'inherit',
}

const header: CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'space-between',
  gap: 16,
  flexWrap: 'wrap',
}

const title: CSSProperties = { fontSize: 20, fontWeight: 650, lineHeight: 1.3 }
const subtitle: CSSProperties = { fontSize: 13, opacity: 0.7, marginTop: 4, maxWidth: 620 }

const button: CSSProperties = {
  border: '1px solid rgba(127,127,127,.45)',
  borderRadius: 6,
  background: 'transparent',
  color: 'inherit',
  padding: '6px 11px',
  cursor: 'pointer',
  fontSize: 13,
  lineHeight: 1.4,
}

const tabs: CSSProperties = {
  display: 'flex',
  gap: 4,
  borderBottom: '1px solid rgba(127,127,127,.25)',
}

const tab = (active: boolean): CSSProperties => ({
  border: 'none',
  borderBottom: active ? '2px solid currentColor' : '2px solid transparent',
  background: active ? 'rgba(127,127,127,.12)' : 'transparent',
  color: 'inherit',
  padding: '8px 14px',
  cursor: 'pointer',
  fontSize: 13,
  fontWeight: active ? 600 : 400,
  opacity: active ? 1 : 0.75,
})

const grid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
  gap: 12,
}

const card: CSSProperties = {
  border: '1px solid rgba(127,127,127,.28)',
  borderRadius: 8,
  padding: 14,
  minHeight: 96,
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
}

const cardTitle: CSSProperties = { fontSize: 12, opacity: 0.65, textTransform: 'uppercase', letterSpacing: '.04em' }
const cardValue: CSSProperties = { fontSize: 22, fontWeight: 600, letterSpacing: '-.02em' }
const bar: CSSProperties = { height: 6, borderRadius: 3, background: 'rgba(127,127,127,.18)', overflow: 'hidden' }
const barFill: CSSProperties = { height: '100%', width: '0%', background: 'currentColor', opacity: 0.25 }

const empty: CSSProperties = {
  border: '1px dashed rgba(127,127,127,.35)',
  borderRadius: 8,
  padding: 22,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  alignItems: 'flex-start',
}

const emptyTitle: CSSProperties = { fontSize: 15, fontWeight: 600 }
const emptyText: CSSProperties = { fontSize: 13, opacity: 0.7, maxWidth: 620 }

const chip: CSSProperties = {
  fontSize: 11,
  border: '1px solid rgba(127,127,127,.35)',
  borderRadius: 999,
  padding: '2px 8px',
  opacity: 0.7,
}

const status: CSSProperties = { fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, opacity: 0.8 }
const dot = (state: 'checking' | 'online' | 'offline'): CSSProperties => ({
  width: 8,
  height: 8,
  borderRadius: 4,
  background: state === 'online' ? '#2da44e' : state === 'checking' ? '#bf8700' : '#cf222e',
})

const footer: CSSProperties = { fontSize: 11, opacity: 0.55, marginTop: 'auto' }

function CockpitIcon(props: { size?: number; active?: boolean }) {
  const size = props.size ?? 18
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={props.active ? 2 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="2.5" y="4" width="19" height="12" rx="2" />
      <path d="M6 12.5 9 9.5l2.5 2L15 8l3 2" />
      <path d="M9 20h6M12 16v4" />
    </svg>
  )
}

function CockpitHeaderAction({ t, open }: { t: Translate; open: () => void }) {
  return (
    <button
      type="button"
      title={t('openCockpit')}
      aria-label={t('openCockpit')}
      onClick={open}
      style={{
        border: '1px solid rgba(127,127,127,.3)',
        borderRadius: 6,
        background: 'transparent',
        color: 'inherit',
        padding: '3px 8px',
        fontSize: 11,
        cursor: 'pointer',
      }}
    >
      {t('openCockpit')}
    </button>
  )
}

function MetricCard({ title, value, hint }: { title: string; value: string; hint: string }) {
  return (
    <div style={card}>
      <div style={cardTitle}>{title}</div>
      <div style={{ ...cardValue, opacity: 0.35 }}>{value}</div>
      <div style={bar}>
        <div style={barFill} />
      </div>
      <div style={{ fontSize: 11, opacity: 0.55 }}>{hint}</div>
    </div>
  )
}

function EmptyState({ title, text, chipText }: { title: string; text: string; chipText: string }) {
  return (
    <div style={empty}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={emptyTitle}>{title}</div>
        <div style={chip}>{chipText}</div>
      </div>
      <div style={emptyText}>{text}</div>
    </div>
  )
}

const TAB_KEY = 'cockpit.activeTab'
const KNOWN_TABS: TabId[] = ['monitor', 'jobs', 'planner', 'files', 'tunnel']

function CockpitPanel({ call, t, sessionOptions, openUrl, openRemoteFile, createSessionInWorkspace, initialTab }: { call: Call; t: Translate; sessionOptions: Array<{ id: string; title: string; cwd?: string }>; openUrl: (url: string) => Promise<void>; openRemoteFile: (serverId: string, path: string, title: string) => Promise<void>; createSessionInWorkspace: (path: string) => Promise<string>; initialTab?: TabId }) {
  const [active, setActiveState] = useState<TabId>(() => {
    try {
      if (initialTab !== undefined) return initialTab
      const saved = localStorage.getItem(TAB_KEY)
      if (saved !== null && (KNOWN_TABS as string[]).includes(saved)) return saved as TabId
      return 'monitor'
    } catch {
      return 'monitor'
    }
  })
  const setActive = (id: TabId) => {
    setActiveState(id)
    try {
      localStorage.setItem(TAB_KEY, id)
    } catch {
      // Storage may be unavailable in a locked-down WebView.
    }
  }
  const [hostState, setHostState] = useState<'checking' | 'online' | 'offline'>('checking')
  const servers = useServers(call)

  useEffect(() => {
    let cancelled = false
    call('health', {})
      .then((value) => {
        if (!cancelled) setHostState(value?.ok === true ? 'online' : 'offline')
      })
      .catch(() => {
        if (!cancelled) setHostState('offline')
      })
    return () => {
      cancelled = true
    }
  }, [call])

  const tabsList: Array<{ id: TabId; label: string }> = [
    { id: 'monitor', label: t('tabMonitor') },
    { id: 'jobs', label: t('tabJobs') },
    { id: 'planner', label: t('tabPlanner') },
    { id: 'files', label: t('tabFiles') },
    { id: 'tunnel', label: t('tabTunnel') },
  ]

  return (
    <div style={panel}>
      <div style={header}>
        <div>
          <div style={title}>{t('title')}</div>
          <div style={subtitle}>{t('subtitle')}</div>
        </div>
        <div style={status}>
          <span style={dot(hostState)} />
          {hostState === 'checking'
            ? t('statusChecking')
            : hostState === 'online'
              ? t('statusOnline')
              : t('statusOffline')}
        </div>
      </div>

      <ServerBar t={t} state={servers} />
      <SecurityPanel call={call} t={t} />

      <div style={tabs} role="tablist" aria-label={t('panel')}>
        {tabsList.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active === item.id}
            style={tab(active === item.id)}
            onClick={() => setActive(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {active === 'monitor' && (
        <section role="tabpanel" aria-label={t('tabMonitor')}>
          <Monitor
            call={call}
            t={t}
            serverId={servers.selectedId}
            online={servers.selected?.connection === 'online'}
            active={active === 'monitor'}
          />
        </section>
      )}

      {active === 'jobs' && (
        <section role="tabpanel" aria-label={t('tabJobs')}>
          <JobsPanel call={call} t={t} active={active === 'jobs'} />
        </section>
      )}

      {active === 'planner' && (
        <section role="tabpanel" aria-label={t('tabPlanner')}>
          <PlannerPanel
            call={call}
            t={t}
            serverId={servers.selectedId}
            active={active === 'planner'}
            sessionOptions={sessionOptions}
            createSessionInWorkspace={createSessionInWorkspace}
          />
        </section>
      )}

      {active === 'files' && (
        <section role="tabpanel" aria-label={t('tabFiles')}>
          <FilesPanel
            call={call}
            t={t}
            serverId={servers.selectedId}
            serverLabel={servers.selected?.alias}
            online={servers.selected?.connection === 'online'}
            active={active === 'files'}
            openRemoteFile={openRemoteFile}
          />
        </section>
      )}

      {active === 'tunnel' && (
        <section role="tabpanel" aria-label={t('tabTunnel')}>
          <TunnelPanel
            call={call}
            t={t}
            serverId={servers.selectedId}
            online={servers.selected?.connection === 'online'}
            active={active === 'tunnel'}
            openUrl={openUrl}
          />
        </section>
      )}

      <div style={footer}>
        {t('footer')} · v0.0.1 · DSH 0.3.0-rc.1
      </div>
    </div>
  )
}

export const inject = ['slots', 'locale', 'connection', 'sidebarRightTabs', 'sidebarRight']

export function apply(ctx: any): void {
  ctx.effect(() => ctx.locale.register(NS, dictionaries), 'cockpit: locale')
  const t = ctx.locale.bind(NS)
  const connection = ctx.get('connection')
  const sessionOptions = (): Array<{ id: string; title: string; cwd?: string }> => {
    const sessions = ctx.get('sessions')
    const state = sessions?.list?.getSnapshot?.()
    const ids: string[] = state?.ids ?? []
    return ids
      .filter((id) => state?.byId?.[id]?.origin !== 'subagent')
      .map((id) => ({
        id,
        title: state?.byId?.[id]?.displayTitle ?? id.slice(0, 12),
        cwd: state?.byId?.[id]?.cwd,
      }))
  }
  const uiWorkspace = ctx.get('uiWorkspace')
  const createSessionInWorkspace = async (path: string): Promise<string> => {
    const workspace = await call('workspaces.resolve', { path })
    if (uiWorkspace?.connectWorkspace === undefined) throw new Error('Workspace navigation is unavailable')
    return uiWorkspace.connectWorkspace(workspace.id)
  }
  const openRemoteFile = async (serverId: string, path: string, title: string): Promise<void> => {
    if (sidebarRight?.openTab === undefined) throw new Error('Right Sidebar is unavailable')
    await sidebarRight.openTab('cockpit-file', { params: { serverId, path, title } })
  }


  const sidebarRight = ctx.sidebarRight
  const openUrl = async (url: string): Promise<void> => {
    if (sidebarRight?.openTab === undefined) {
      throw new Error('Right Sidebar is unavailable; open the Cockpit from a conversation header.')
    }
    await sidebarRight.openTab('browser', { params: { url } })
  }

  const call: Call = async (method, payload) => {
    const result = await connection.rpc.call(CHANNEL, method, payload)
    if (result?.ok !== true) {
      const error = new Error(result?.error?.message ?? `Cockpit RPC failed: ${method}`) as Error & {
        code?: string
        details?: Record<string, unknown>
      }
      error.code = result?.error?.code
      error.details = result?.error?.details
      throw error
    }
    return result.value
  }

  ctx.slots.inject('main', () =>
    ctx.slots.register(
      {
        name: 'main',
        key: 'cockpit',
        locale: NS,
        inject: () => ({ call, t, sessionOptions: sessionOptions(), openUrl, openRemoteFile, createSessionInWorkspace }),
      },
      CockpitPanel,
    ),
  )

  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register(
      {
        name: 'sidebar.panellist',
        id: 'cockpit',
        order: 9,
        locale: NS,
        label: () => t('panel'),
      },
      CockpitIcon,
    ),
  )

  const rightTabs = ctx.sidebarRightTabs ?? ctx.get('sidebarRightTabs')
  const rightSidebar = ctx.sidebarRight ?? ctx.get('sidebarRight')
  ctx.effect(() => {
    if (rightTabs?.register === undefined) return undefined
    return rightTabs.register({
      id: 'dsh-remote-cockpit',
      kind: 'cockpit',
      title: () => t('panel'),
      guide: [{
        id: 'dsh-remote-cockpit',
        order: 5,
        title: () => t('panel'),
        description: () => t('openCockpit'),
      }],
    })
  }, 'cockpit: right sidebar tab type')

  ctx.effect(() => {
    if (rightTabs?.register === undefined) return undefined
    return rightTabs.register({
      id: 'dsh-remote-cockpit-file',
      kind: 'cockpit-file',
      multiple: true,
      title: () => t('fileTab'),
    })
  }, 'cockpit: remote file tab type')

  ctx.slots.inject('sidebar.right.pane.tab', () =>
    ctx.slots.register(
      {
        name: 'sidebar.right.pane.tab',
        key: 'dsh-remote-cockpit',
        locale: NS,
        inject: () => ({ call, t, sessionOptions: sessionOptions(), openUrl, openRemoteFile, createSessionInWorkspace, initialTab: 'files' }),
      },
      CockpitPanel,
    ),
  )

  ctx.slots.inject('sidebar.right.pane.tab', () =>
    ctx.slots.register(
      {
        name: 'sidebar.right.pane.tab',
        key: 'dsh-remote-cockpit-file',
        locale: NS,
        inject: () => ({ call, t }),
      },
      RemoteFileTab,
    ),
  )

  ctx.slots.inject('conversation.session.header.actions', () =>
    ctx.slots.register(
      {
        name: 'conversation.session.header.actions',
        id: 'cockpit-open',
        order: 20,
        locale: NS,
        label: () => t('openCockpit'),
        inject: () => ({
          t,
          open: () => {
            void rightSidebar?.openTab?.('cockpit')
          },
        }),
      },
      CockpitHeaderAction,
    ),
  )
}
