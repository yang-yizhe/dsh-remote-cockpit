# dsh-remote-cockpit

DeepSeek Harness（DSH）的远程算力驾驶舱：连接 SSH 服务器、查看 GPU/CPU 遥测、托管持久后台任务、用提示词编排后续步骤，并通过本地隧道打开远端 Web 服务。

[English](./README.md) | [中文](./README.zh.md)

> 状态：`0.1.0-rc.6` 是 **GitHub Pre-release**，同时已发布到 npm：https://github.com/yang-yizhe/dsh-remote-cockpit/releases/tag/v0.1.0-rc.6 。真实服务器/GPU/Jupyter/native 审批已通过；多机、5 分钟任务重启、Co-Pilot/Auto-Pilot live 仍是发布门禁，详见 [docs/RELEASE.md](./docs/RELEASE.md)。

## 为什么做

远程开发通常要在 SSH 终端、GPU 监控、任务管理、Notebook 和对话窗口之间来回切换。这个插件把整个闭环收进一个 DSH 面板：

1. 粘一条 SSH 命令，或填表单。
2. 不装远端 Agent 就能看 GPU、CPU、内存、磁盘、网络。
3. 挂持久任务，关掉 DSH 也能重新接上。
4. 当前步骤运行时，提前准备下一步的 Prompt。
5. 通过本地 SSH 隧道打开 Jupyter 或 TensorBoard。

## 已实现（有单测）

- 服务器目录、粘贴命令解析、密码/私钥/跳板机连接池、TOFU host key。
- 内存 / 加密保险箱 / DSH 凭据三种 secret 模式；脱敏；只读/标准/YOLO 安全模式；审计。
- GPU/CPU/内存/磁盘/网络遥测，120 点历史与监控面板。
- tmux/nohup 持久任务，`cockpit_jobs` 落库，日志、停止、重启。
- Prompt 规划器、Co-Pilot 确认、受控 Auto-Pilot（逐计划解锁、步数预算、kill switch、Host 重启自动解除）。
- 端口转发与 Jupyter/TensorBoard 发现。

## 安装

要求：DeepSeek Harness `>=0.3.0-rc.1 <0.4.0`。不需要单独安装 Node.js。

### 从 npm 安装（推荐）

```sh
dsh plugin --profile desktop add dsh-remote-cockpit
```

更新已有安装：

```sh
dsh plugin --profile desktop add dsh-remote-cockpit@latest
```

### 从 GitHub Release tarball 安装

npm 不可用、或想固定版本时用这个：

```sh
curl -L -o dsh-remote-cockpit.tgz \
  https://github.com/yang-yizhe/dsh-remote-cockpit/releases/download/v0.1.0-rc.6/dsh-remote-cockpit-0.1.0-rc.6.tgz

dsh plugin --profile desktop add file:$PWD/dsh-remote-cockpit.tgz
```

### 从 GitHub 安装

```sh
dsh plugin --profile desktop add git+https://github.com/yang-yizhe/dsh-remote-cockpit.git
```

### 从本地 checkout 安装

```sh
pnpm install
pnpm build
dsh plugin --profile desktop add file:/absolute/path/to/dsh-remote-cockpit
```

安装后刷新 DSH 页面：左侧出现 **驾驶舱** 入口；每个对话标题栏出现 **驾驶舱** 按钮，点击在右侧打开。

卸载：

```sh
dsh plugin --profile desktop remove dsh-remote-cockpit
```

## 安全边界

- 密码、Passphrase、私钥内容不会进入模型提示词、工具参数、工具结果或会话日志。
- 默认只保存在 Host 内存；加密保险箱与 DSH 凭据模式需显式开启。
- **不承诺**防御同 OS 用户的恶意进程；详见 [SECURITY.md](./SECURITY.md)。
- 远端输出与任务日志是不可信数据：截断、脱敏、带标记；不会自动执行日志里的命令。
- Auto-Pilot 默认关闭、逐计划解锁、有步数预算，Host 重启自动解除。

## 开发

```sh
pnpm install
pnpm typecheck
pnpm build
pnpm test
pnpm verify
bash scripts/e2e-install.sh
```

## 文档

- 设计书：[DESIGN.md](./DESIGN.md)
- 执行规划：[PLAN.md](./PLAN.md)
- 分步验收：`docs/step2.md` … `docs/step10.md`、`docs/spikes.md`
- 发布门禁：[docs/RELEASE.md](./docs/RELEASE.md)

## License

MIT。第三方声明：[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
