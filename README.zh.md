# dsh-remote-cockpit

DeepSeek Harness（DSH）的远程算力驾驶舱：SSH 服务器、GPU/CPU 实时监控、持久任务、Prompt 规划、远程文件、Jupyter，全部在 DSH 内完成。

[English](./README.md) | [中文](./README.zh.md) | [官网](https://yang-yizhe.github.io/dsh-remote-cockpit/)

> 状态：`0.1.0-rc.11` 是 **GitHub Pre-release**，同时发布到 npm。真实服务器/GPU/Jupyter/native 审批/远程文件编辑已实测；多机、5 分钟任务重启、计划自动执行端到端仍是发布门禁。详见 [docs/RELEASE.md](./docs/RELEASE.md)。

## 它能做什么

1. **连接**：粘贴 `ssh -p ... user@host`，支持密码、私钥、SSH Agent、跳板机、TOFU host key。
2. **监控**：CPU/GPU 全宽曲线，显存、温度、功耗、内存、磁盘、网络、容器运行时间。
3. **任务**：tmux/nohup 持久后台任务，DSH 重启后可 reattach。
4. **规划**：Shell/Prompt 步骤、触发器、导入、编辑、排序、自动执行。
5. **文件**：右侧 SFTP 文件浏览、目录跳转、预览与编辑。
6. **Jupyter**：连接后自动建立隧道，右侧浏览器打开 JupyterLab。
7. **隧道**：本地 → 远端端口转发，以及远端 → 本机代理/VPN 的反向转发。

左侧 **驾驶舱** 负责全局；每个对话标题栏还有 **驾驶舱** 按钮，把同一套面板放到右侧。

## 界面截图

真实 DSH Web UI，连接本地 demo SSH server；只有演示数据，不含真实服务器、会话或凭据。

<img src="assets/screenshots/monitor.png" alt="监控" width="100%">

<img src="assets/screenshots/jobs.png" alt="后台任务" width="100%">

<img src="assets/screenshots/planner.png" alt="规划" width="100%">

<img src="assets/screenshots/files.png" alt="远端文件" width="100%">

<img src="assets/screenshots/tunnel.png" alt="隧道" width="100%">

<img src="assets/screenshots/right-sidebar-full.png" alt="右侧对话驾驶舱" width="100%">

![Cockpit 演示](assets/cockpit-demo.gif)

## 安装

要求：DeepSeek Harness `>=0.3.0-rc.1 <0.4.0`。不需要单独安装 Node.js。

### 从 npm 安装（推荐）

```sh
dsh plugin --profile desktop add dsh-remote-cockpit
```

更新：

```sh
dsh plugin --profile desktop add dsh-remote-cockpit@latest
```

### 从 GitHub Release tarball 安装

```sh
curl -L -o dsh-remote-cockpit.tgz \
  https://github.com/yang-yizhe/dsh-remote-cockpit/releases/download/v0.1.0-rc.11/dsh-remote-cockpit-0.1.0-rc.11.tgz

dsh plugin --profile desktop add file:$PWD/dsh-remote-cockpit.tgz
```

### 从 GitHub 或本地 checkout

```sh
dsh plugin --profile desktop add git+https://github.com/yang-yizhe/dsh-remote-cockpit.git
# 或
pnpm install && pnpm build
dsh plugin --profile desktop add file:/absolute/path/to/dsh-remote-cockpit
```

安装后刷新 DSH：左侧出现驾驶舱图标；每个对话标题栏出现驾驶舱按钮。

卸载：

```sh
dsh plugin --profile desktop remove dsh-remote-cockpit
```

## 快速开始

1. 左侧驾驶舱 → `+` 添加服务器，粘贴 SSH 命令或填表。
2. 选择密码 / 私钥 / SSH Agent，需要时填跳板机。
3. 点“保存并连接”；首次连接核对 SHA256 指纹。
4. 打开对话 → 标题栏“驾驶舱” → 右侧默认进入“远端文件”。
5. 点 Tunnel 开 Jupyter，或直接点 Remote files 右上角的 **Jupyter**。

## 功能详解

### 服务器与安全

- SSH 命令解析（`ssh -p`、用户名、主机、跳板机）。
- 密码、私钥 + passphrase、SSH Agent、跳板机。
- TOFU host key：未知/变更时 fail closed；信任绑定 pending challenge。
- 凭据模式：
  - **内存**（默认）：保存在 DSH Desktop 进程；插件重载保留，退出 DSH 清除。
  - **加密保险箱**：AES-256-GCM 落盘；每次启动输入一次 passphrase。
  - **DSH 凭据**：本机凭据文件，同 OS 用户可读，无需每次输入。
- 每服务器安全模式：只读 / safe-guard / YOLO。
- 脱敏、审计日志、延迟测速按钮（仪表盘图标）。

### 监控

- **CPU / GPU 全宽卡片**：大号使用率 + 0–100% 曲线（纵轴 0/20/40/60/80/100%，横轴时间）。
- GPU 卡片保留温度、功耗、显存。
- 下方是内存、磁盘、网络、运行时间。
- 会显示数据盘（如 `/root/autodl-tmp`），排在系统盘前面；`/` 标为“系统盘”。
- 运行时间取容器 PID 1 启动时间，不再误显示宿主机 uptime。
- 120 点历史；2.5 秒轮询，高延迟链路有防重叠。

### 后台任务

- 优先 tmux，缺失时 nohup 回退。
- `cockpit_jobs` 持久化；DSH 重启后可 reattach。
- 启动、状态、日志、停止、重启、删除已结束记录。
- 运行中的任务必须先停止才能删除。
- 日志截断、脱敏，并标记为不可信远端输出。

### 规划

- 计划按服务器隔离；只显示当前服务器计划。
- 新建计划：名称、工作区、已有会话或新建会话。
- 步骤类型：Shell / Prompt。
- 触发器：
  - `after-success`：上一步成功后
  - `after-failure`：上一步失败后（恢复步骤）
  - `manual`：等你手动确认/运行
  - `at <时间>`：到点自动执行
  - `gpu-idle <卡号> <最小空闲MiB> <持续秒数>`：GPU 条件
- **ready 步骤默认自动执行**；manual 是显式停点。
- Prompt 用 queue 模式：目标会话忙时，等当前回合结束再执行。
- 定时步骤不需要任何 Auto-Pilot 开关；该开关已删除。
- 步骤支持编辑（铅笔）、上移/下移、删除；计划删除有二次确认。
- 支持导入 Markdown/文本计划，并提供可下载模板。
- 全部暂停、继续；50 步安全上限；失败会暂停计划。
- 可让 DSH 补全步骤。

### 远程文件

- 右侧 SFTP 文件浏览，路径面包屑可点击。
- 支持筛选、刷新、新建文件夹、上传、文本预览。
- 点文本文件在右侧新开 Tab 查看。
- 支持编辑并保存文本文件（最大 1 MiB）；二进制/截断文件只读。
- 目录缓存 30 秒，返回上级更快；刷新按钮强制重新读取。
- Remote files 右上角有 **Jupyter** 按钮。

### 隧道与 Jupyter

- 本地转发：`127.0.0.1:<本地>` → 远端端口，只绑 loopback。
- 反向转发：远端 `127.0.0.1:<远端>` → 本机地址/端口（例如本机代理/VPN）。
- 连接后自动发现 Jupyter；兼容 conda 路径（非登录 shell 没有 `jupyter` 也能找到）。
- 保留完整 `/jupyter/lab?token=...`；发现结果缓存 5 分钟，并发点击去重。
- 在右侧 browser tab 打开 JupyterLab。
- 断开服务器、停止计划、卸载插件时清理隧道。

### 右侧驾驶舱

- 对话标题栏“驾驶舱”按钮。
- 右侧 Tab 与左侧一致：监控、任务、规划、远端文件、隧道。
- 默认打开“远端文件”；Tab 与服务器选择会持久化。
- 右侧 Tab 的 `+` 指南里也能添加驾驶舱。

## 发布与发现渠道

- **npm**：`dsh plugin --profile desktop add dsh-remote-cockpit`
- **GitHub Releases**：Pre-release tarball
- **GitHub topic**：[dsh-plugin](https://github.com/topics/dsh-plugin)
- **自定义 DSH 插件索引**（Discover）：
  ```text
  https://raw.githubusercontent.com/yang-yizhe/dsh-remote-cockpit/main/market/index.json
  ```
  在 Plugins 中启用 **Experimental plugins → Custom plugin indexes**，到 Discover 添加该 URL。
- **Git 镜像**：GitLab/Gitee/内部 Git，可用 `git+https://...` 安装，或给 Discover 添加 git 索引。
- **Hugging Face 不是 DSH 插件仓库**：适合放文档、截图、Demo；DSH 不会从 HF 发现/安装插件。
- npm 镜像（npmmirror、jsDelivr、unpkg）是 CDN/镜像，不是独立发布平台。

详见 [docs/MARKET.md](./docs/MARKET.md)。

## 安全边界

- 密码、passphrase、私钥内容不会进入模型提示词、工具参数/结果或会话日志。
- 远端输出一律视为不可信：截断、脱敏，并标记 `[UNTRUSTED REMOTE OUTPUT]`。
- `/cockpit` RPC 仅 owner 可用；隧道只绑 loopback。
- 不承诺防御同 OS 用户恶意进程。
- 默认内存凭据可跨插件重载，但**不能跨退出 DSH**；需要跨重启请用加密保险箱。

## 开发

```sh
pnpm install
pnpm typecheck
pnpm build
pnpm test
pnpm verify
bash scripts/e2e-install.sh
```

CI 覆盖 Ubuntu/macOS；`ssh2` 构建期打包，无运行时依赖。

## 兼容性与发布门禁

- 适配 DSH `0.3.0-rc.1` 系列。
- 已实测：真实 AutoDL SSH、RTX 3080 Ti 遥测、远程执行、后台任务、JupyterLab、native 审批、SFTP 预览/编辑、进程级密码缓存。
- 稳定版前仍需：5 台服务器并发/断线重连、5 分钟任务跨完整 DSH 重启、计划自动执行端到端、TensorBoard、多 GPU/无 GPU 主机。

## 文档

- [DESIGN.md](./DESIGN.md) — 设计
- [PLAN.md](./PLAN.md) — 分步执行记录
- [docs/RELEASE.md](./docs/RELEASE.md) — 发布门禁
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — 架构
- [docs/DEMO.md](./docs/DEMO.md) — 15 秒演示
- [SECURITY.md](./SECURITY.md)、[CONTRIBUTING.md](./CONTRIBUTING.md)

## License

MIT。第三方声明：[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
