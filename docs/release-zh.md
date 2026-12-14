# Remote Compute Cockpit v0.1.0-rc.11 发布介绍

> 把远程算力装进 DeepSeek Harness：SSH、GPU 监控、持久任务、Prompt 规划、远程文件和 Jupyter，全部在一个驾驶舱里完成。

![Monitor 演示](../assets/screenshots/monitor.png)

> 截图来自真实 DSH Web UI + 本地 demo SSH server；只有演示数据，不含真实服务器、会话或凭据。

![右侧对话驾驶舱](../assets/screenshots/right-sidebar-full.png)

![后台任务](../assets/screenshots/jobs.png)

![规划](../assets/screenshots/planner.png)

![远端文件](../assets/screenshots/files.png)

![隧道](../assets/screenshots/tunnel.png)


## 为什么做这个

远程开发通常要在这些窗口之间切换：

- SSH 终端；
- `nvidia-smi` / 监控面板；
- tmux / 任务日志；
- Jupyter 或文件管理器；
- 和 Agent 的对话窗口。

Remote Compute Cockpit 把它们收进 DSH 的左侧「驾驶舱」和每个对话右侧的「驾驶舱」Tab。连接一台服务器后，监控、任务、规划、文件和 Jupyter 都围绕这台服务器工作。

## 主要功能

### 1. SSH 与安全

- 粘贴 `ssh -p ... user@host` 自动解析；
- 密码 / 私钥 + passphrase / SSH Agent / 跳板机；
- TOFU host key：首次核对 SHA256，变更 fail closed；
- 只读 / safe-guard / YOLO 三种安全模式；
- 密码默认保存在 DSH Desktop 进程内存：插件重载保留，退出 DSH 清除；需要跨重启用加密保险箱；
- 脱敏、审计、延迟测速。

### 2. 监控

- CPU 和 GPU 是整行全宽卡片，带大号使用率和 0–100% 曲线；
- GPU 保留温度、功耗、显存；
- 数据盘（如 `/root/autodl-tmp`）排在系统盘前面；
- 运行时间取容器 PID 1，不再误显示宿主机 291 天；
- 内存、磁盘、网络、uptime 在下方。


### 3. 持久任务

- tmux 优先，nohup 回退；
- 记录落在 `cockpit_jobs`，DSH 重启可 reattach；
- 启动 / 日志 / 停止 / 重启 / 删除；
- 运行中的任务必须先停止才能删；
- 日志截断、脱敏，并标记不可信。

### 4. 规划

- 计划按服务器隔离；
- 新建计划时选择工作区和实际会话，也可以新建会话；
- 步骤支持 Shell / Prompt；
- 触发器：成功后 / 失败后 / 手动 / 指定时间 / GPU 空闲；
- **ready 步骤默认自动执行**，手动触发器是唯一显式停点；
- Prompt 用 queue 模式：目标会话忙时排队等当前回合；
- 支持 Markdown/文本导入，提供可下载模板；
- 步骤可编辑、上移/下移、删除；计划删除二次确认；
- 全部暂停 / 继续；失败暂停；50 步安全上限。


### 5. 远程文件

- 右侧 SFTP 浏览，路径面包屑可点击；
- 筛选、刷新、新建文件夹、上传；
- 文本文件右侧独立 Tab 预览；
- 支持编辑并保存（最大 1 MiB）；
- 目录缓存 30 秒，返回上级更快；
- Remote files 右上角有 Jupyter 按钮。


### 6. 隧道与 Jupyter

- 本地转发：`127.0.0.1:<本地>` → 远端端口；
- 反向转发：远端 `127.0.0.1:<远端>` → 本机代理/VPN；
- 连接后自动发现 Jupyter；兼容 conda 路径；
- 保留完整 `/jupyter/lab?token=...`；
- 发现结果缓存 5 分钟，并发点击去重；
- 右侧 browser tab 打开 JupyterLab。


## 安装

```sh
dsh plugin --profile desktop add dsh-remote-cockpit
```

或下载 GitHub Release tarball：

```sh
curl -L -o dsh-remote-cockpit.tgz \
  https://github.com/yang-yizhe/dsh-remote-cockpit/releases/download/v0.1.0-rc.11/dsh-remote-cockpit-0.1.0-rc.11.tgz

dsh plugin --profile desktop add file:$PWD/dsh-remote-cockpit.tgz
```

安装后刷新 DSH：左侧出现驾驶舱；每个对话标题栏出现驾驶舱按钮。

## 当前限制

- 这是 **pre-release**，不是 stable；
- 5 台服务器并发/断线重连、5 分钟任务完整 DSH 重启、计划自动执行端到端、TensorBoard、多 GPU/无 GPU 主机仍是发布门禁；
- 截图是演示 mockup，真实界面以当前 DSH 主题为准；
- 不承诺防御同 OS 用户恶意进程。

## 链接

- GitHub：https://github.com/yang-yizhe/dsh-remote-cockpit
- npm：https://www.npmjs.com/package/dsh-remote-cockpit
- Release：https://github.com/yang-yizhe/dsh-remote-cockpit/releases/tag/v0.1.0-rc.11
- 发布清单：[RELEASE.md](./RELEASE.md)
- 落地页：https://yang-yizhe.github.io/dsh-remote-cockpit/

---

如果你也在用 DSH 连远程 GPU，欢迎试用并提 issue。这个插件还在 rc 阶段，真实场景反馈比 star 更有用。
