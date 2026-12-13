# DeepSeek Harness 插件设计书：Remote Compute Cockpit（远程算力与任务驾驶舱）

> **建议开源项目名**：`dsh-cockpit`（或 `dsh-remote-cockpit`）  
> **一句话定位**：专为 DeepSeek Harness（DSH）打造的桌面端远程服务器驾驶舱——一键粘贴 SSH 直连、LLM 盲隔离凭据、实时 GPU/CPU 监控、内嵌 Jupyter 面板，以及**提示词驱动的后台任务规划与自动化流水线**。

---

## 一、项目背景与差异化战略

### 1.1 生态现状与痛点
目前 DSH 社区在远程开发方向已有零散插件，但存在明显的**功能割裂**与**体验断层**：
- **纯 SSH 挂载类**（如 `dsh-ssh`、`dsh-remote-ssh`）：侧重把本地文件/终端替换到远端，缺乏硬件监控、长任务托管和可视化面板。
- **监控类**（如 `dsh-remote-gpu-monitoring`）：强依赖 `~/.ssh/config` 与免密公钥，无法直接粘贴云算力平台的密码登录指令，且不能直接调度任务。
- **Notebook 类**（如 `dsh-notebook`）：聚焦本地 `ipykernel`，未与远程服务器管理打通。

### 1.2 核心差异化卖点（为什么用户会点 Star）
1. **All-in-One 驾驶舱体验**：把“连服务器 -> 看显卡/内存 -> 挂后台任务 -> 编排下一步计划 -> 看 Jupyter”浓缩进 DSH 右/左侧边栏，无需拼装 4 个插件。
2. **零门槛接入 + 银行级凭据隔离**：支持直接粘贴 AutoDL、阿里云、实验室服务器的 `ssh -p ...` 指令一键解析，同时保证**账号密码对大模型 100% 不可见（LLM-Blind）**。
3. **Agent 原生的“提示词流水线（Prompt Pipeline）”**：不仅能挂 `tmux` 后台脚本，还能提前规划“下一步、下下一步要让 DSH 做什么”，支持给每个后续步骤预设 **Prompt（提示词）**，让 Agent 在前序任务完成后自动/半自动接力执行。

---

## 二、核心功能需求详述（PRD）

### 模块 1：极简 SSH 接入与连接管理
* **双模式录入**：
  * **智能指令解析**：提供单行粘贴框，支持直接粘贴如 `ssh -p 31245 root@connect.westb.seetacloud.com` 或带 `-J` 跳板机的完整 SSH 命令，自动提取 `host`、`port`、`user`、`jumpHost`，用户仅需补填密码或选择私钥路径。
  * **标准表单配置**：支持别名（Alias）、分组标签（如“实验室”、“生产 VPS”）、IP/域名、端口、认证方式（密码 / 私钥 / SSH Agent）。
* **跨平台持久连接池**：底层采用 Node.js 原生 `ssh2` 实现连接复用与自动重连，抹平 Windows / macOS / Linux 在 OpenSSH 和 `SSH_ASKPASS` 上的兼容性差异。
* **多机切换与状态指示**：侧边栏顶部提供服务器快速切换下拉框，实时显示连接状态（在线/延迟 ms/断开）。

### 模块 2：LLM-Blind 安全与凭据隔离体系
* **凭据盲隔离（核心底线）**：
  * 密码、私钥内容及 Passphrase **绝不进入** LLM 的 System Prompt、Tool 参数或对话上下文。
  * Host 端仅向 Agent 暴露无敏感信息的 `serverId` 与别名（如 `gpu-server-01`）。
* **本机加密保险箱（Vault）**：
  * 优先调用操作系统原生钥匙串（macOS Keychain / Windows Credential Manager / Linux Secret Service）。
  * 降级方案：使用 AES-256-GCM 加密存储于 `~/.dsh/dsh-cockpit/vault.enc`（文件权限强制 `0600`）。
* **输出脱敏中间件（Redaction）**：所有从远端返回给 DSH Agent 的 `stdout`/`stderr`，在回传前均经过脱敏过滤器，自动将当前连接的密码、私钥片段、环境变量 Token 替换为 `[REDACTED]`。
* **三级风控审批墙**：
  * `Read-Only（只读监控）`：仅允许监控与查看日志，拦截一切写操作。
  * `Safe-Guard（标准防护，默认）`：普通命令自动放行；涉及 `rm -rf`、`reboot`、`kill -9`、`chmod 777` 等高危指令时，在侧边栏弹出人工审批卡片。
  * `YOLO（全放行）`：受控测试环境一键放行。

### 模块 3：实时性能监控面板（Telemetry Panel）
* **轻量无侵入采集**：复用已建立的 `ssh2` 通道，无需在远端安装任何 Agent/Exporter；每 2~3 秒执行单条聚合探针命令（`uptime`、`free`、`df`、`nvidia-smi --query-gpu=...`）。
* **可视化指标**：
  * **GPU 视图**（若存在）：各卡型号、利用率曲线、显存占用进度条、温度与功耗、占卡进程 PID。
  * **系统视图**：CPU 总占用率、内存/Swap 进度条、关键挂载点磁盘剩余空间、网络上下行速率。
* **一键交给 Agent**：面板上每个异常指标（如显存爆满、磁盘 > 90%）旁提供“让 DSH 排查”按钮，一键将当前快照注入对话框。

### 模块 4：类 Jupyter 交互与远程 Web 服务面板
* **方案 A（MVP 核心）：SSH 本地隧道 + 内嵌 Web 视图**
  * 自动探测远端运行中的 JupyterLab、TensorBoard、Gradio、Streamlit 端口。
  * 利用 `ssh2.forwardOut` 一键建立安全本地端口映射，直接在侧边栏的 `Workspace / Panel` Tab 中以嵌入式视图打开 Jupyter 界面，告别手动敲 `ssh -L`。
  * 支持 Agent 一键在远端拉起免配置 Jupyter 服务并自动挂载到面板。
* **方案 B（进阶）：轻量级 Cell 交互执行器**
  * 提供类似 Notebook 的分块命令/Python 片段执行区，支持按块运行、保留输出历史，并支持点击某个报错 Cell 一键“发送给 DSH 修复”。

### 模块 5：后台长任务托管（Background Job Runner）
* **防断连持久化**：Agent 下发的长耗时任务（模型训练、数据清洗、代码编译、爬虫）自动封装进远端 `tmux` 会话（若无 `tmux` 则自动降级为 `nohup + setsid`）。
* **生命周期管理**：记录任务 ID、命令、启动时间、PID、日志文件路径；即使本地断网、合盖或重启 DSH，远端任务依然稳定运行。
* **实时日志流与控制**：侧边栏提供任务列表，点击可实时 `tail -f` 查看输出日志，支持一键停止（Kill）或重启。

### 模块 6：智能任务规划与提示词编排（Task Planner & Pipeline）★ 核心亮点
针对“预定任务、看进展、提前规划下一步与下下一步（给出提示词）”的需求，设计一套 **Prompt-Driven Pipeline（提示词驱动的任务编排引擎）**：

1. **多步流水线（Step-by-Step Pipeline）**：
   * 用户可以在侧边栏创建一个“任务计划”，拆分为 **Step 1（当前执行） -> Step 2（下一步） -> Step 3（下下一步）...**。
   * 每个步骤支持两种类型：
     * **Shell/脚本任务**：直接执行确定的远端命令（如 `python train.py`）。
     * **Agent Prompt 任务（核心）**：提前写好给 DSH 的提示词（例如 Step 2 预设 Prompt：*“读取 Step 1 的 `eval.log`，如果准确率 > 85% 就把权重打包备份到 `/data/best`，否则把学习率减半并重新提交训练”*；Step 3 预设 Prompt：*“汇总前两步的实验指标，生成一份 Markdown 对比报告”*）。
2. **灵活的预定与触发条件（Scheduler & Triggers）**：
   * **依赖触发**：上一步成功（Exit Code 0）或失败时触发。
   * **定时预定**：指定时间执行（如“今晚 23:00 开始跑评测”）。
   * **资源条件触发**：例如“当 GPU 0 显存空闲 > 20GB 持续 30 秒时自动启动”。
3. **可视化进展追踪（Progress Board）**：
   * 以时间线/看板形式展示整个计划的进度：`[已完成 ✅] -> [运行中 🔄 65%] -> [等待中 ⏳ (已预设 Prompt)] -> [未开始 ⚪]`。
   * 自动解析常见训练进度条（如 `tqdm` 百分比、Epoch/Step 进度）并渲染在任务卡片上。
4. **双执行模式（可控与全自动兼顾）**：
   * **Co-Pilot 模式（半自动，默认推荐）**：当 Step 1 完成时，侧边栏高亮提醒并弹出 Step 2 预设好的 Prompt 卡片，用户点击“确认发送给 DSH”即可无缝接力。
   * **Auto-Pilot 模式（全自动无人值守）**：满足触发条件后，插件自动将下一步的 Prompt（附带前序步骤的日志摘要）注入 DSH Agent 会话中自动执行，并在异常时暂停等待人工介入。
5. **AI 辅助规划**：在规划界面提供“让 DSH 帮我补全下一步/下下一步”按钮，根据当前任务目标自动生成后续步骤及推荐 Prompt。

---

## 三、系统架构与技术方案

### 3.1 DSH 插件架构（Dual-Face 模式）
严格遵循 DeepSeek Harness 最新 `dsh.bundle` 规范，采用前后端分离的 Dual-Face 架构：

```text
dsh-remote-cockpit/
├── package.json              # 声明 dsh.bundle 入口与依赖 (ssh2 等)
├── src/
│   ├── host/                 # Host 端 (Node.js / Cordis 服务)
│   │   ├── index.ts          # 插件生命周期注册、Tools 注册、HTTP/WS 路由
│   │   ├── vault.ts          # 凭据加密保险箱 (Keychain / AES-256-GCM)
│   │   ├── ssh-pool.ts       # ssh2 连接池、命令解析器、端口转发管理
│   │   ├── telemetry.ts      # 定时探针采集器 (CPU/RAM/GPU)
│   │   ├── job-manager.ts    # tmux/nohup 后台任务托管与日志流
│   │   ├── planner.ts        # 任务规划状态机、定时器与 Prompt 触发引擎
│   │   └── tools.ts          # 暴露给 DSH Agent 的 remote_* 与 plan_* 工具
│   └── client/               # Client 端 (挂载在 DSH 侧边栏的 React UI)
│       ├── index.tsx         # 侧边栏入口注册
│       ├── components/
│       │   ├── ServerBar.tsx # 服务器切换与一键粘贴 SSH 弹窗
│       │   ├── Monitor.tsx   # 实时 GPU/CPU 监控曲线面板
│       │   ├── Planner.tsx   # 任务规划流水线与 Prompt 编辑器
│       │   ├── Jobs.tsx      # 后台任务列表与实时日志终端
│       │   └── Tunnel.tsx    # 内嵌 Jupyter / TensorBoard 面板
└── README.md                 # 中英双语文档 + 15 秒核心演示 GIF
```

### 3.2 Agent 工具集设计（不破坏本地工具）
插件不覆盖 DSH 原生的本地 `fs`/`shell` 工具，而是提供独立命名空间的工具，支持“本地写代码 + 远端跑算力”混合工作流：

| 工具名 | 功能描述 | 安全机制 |
| :--- | :--- | :--- |
| `remote_list_servers` | 获取已配置的服务器别名、在线状态与硬件摘要 | 屏蔽 IP、端口与所有凭据 |
| `remote_metrics` | 读取指定服务器当前 CPU/内存/GPU 实时快照 | 直接读 Host 缓存，0 额外延迟 |
| `remote_exec` | 在远端执行短命令（带超时与输出截断） | 经过脱敏中间件 + 高危命令审批墙 |
| `remote_job_start` | 在远端拉起 `tmux`/`nohup` 持久化后台任务 | 自动分配 JobID 与日志路径 |
| `remote_job_logs` | 读取后台任务最新日志片段与存活状态 | 自动过滤控制字符与敏感信息 |
| `plan_get_status` | 查看当前任务规划流水线的进度与后续步骤 | 供 Agent 了解全局上下文 |
| `plan_add_step` | 为当前计划追加“下一步/下下一步”及对应 Prompt | 支持 Agent 自我规划，需用户可见 |

---

## 四、侧边栏 UI/UX 交互原型

侧边栏采用紧凑的四 Tab 驾驶舱布局，确保在桌面端分屏下依然清晰易用：

```text
+---------------------------------------------+
| [🖥️ gpu-01 (AutoDL) ▼]  🟢 24ms   [+ 连接]  |  <- 顶部：服务器切换、延迟、一键粘贴SSH
+---------------------------------------------+
| [监控]  [规划与任务]  [Jupyter]  [安全]     |  <- 核心四 Tab 导航
+---------------------------------------------+
| ── 实时概览 ──────────────────────────────  |
| GPU0 RTX4090  [████████░░] 82%  19.4/24GB   |
| CPU 16c       [███░░░░░░░] 31%  RAM 42%     |
+---------------------------------------------+
| ── 任务规划流水线 (Pipeline) [+ 新建计划] ─ |
| ✅ Step 1: 数据预处理 (已完成 · 12m)        |
| 🔄 Step 2: LoRA 微调训练 [██████░░] 68%     |
|    └─ [查看实时日志] [停止]                 |
| ⏳ Step 3: (下一步 · 完成后触发)            |
|    Prompt: "读取 eval.log，若 loss<0.5 则..."|
|    └─ [编辑提示词] [立即执行]               |
| ⚪ Step 4: (下下一步 · 依赖 Step 3)         |
|    Prompt: "汇总实验结果并生成 Markdown..." |
|    └─ [+ 追加后续步骤]                      |
+---------------------------------------------+
```

---

## 五、分阶段研发路线图（Roadmap）

### Phase 1：v0.1 MVP（目标：1~2 周上线，快速验证并拿首批 Star）
- [x] 完成 `dsh.bundle` 双端骨架与侧边栏挂载。
- [x] 实现“粘贴 SSH 指令解析 + 表单录入”与 `ssh2` 连接池。
- [x] 实现 LLM-Blind 本地加密保险箱与输出脱敏中间件。
- [x] 上线实时监控面板（CPU / RAM / Disk / NVIDIA GPU）。
- [x] 上线 `remote_exec`、`remote_job_start`（`tmux` 托管）与基础日志查看。

### Phase 2：v0.2 核心破圈版（目标：第 3~4 周，建立绝对差异化）
- [ ] **上线任务规划与提示词编排（Planner & Pipeline）**：支持链式步骤、预设下一步/下下一步 Prompt、Co-Pilot 确认触发与定时预定。
- [ ] **上线一键端口隧道与内嵌 Jupyter/TensorBoard 面板**。
- [ ] 增加高危命令审批墙（三档安全模式）与资源条件触发（如“显存空闲时自动开跑”）。

### Phase 3：v0.3 生态增强版（长期迭代）
- [ ] 支持 Auto-Pilot 无人值守模式与异常自动诊断（任务 OOM 或崩溃时自动唤起 DSH 分析日志）。
- [ ] 轻量级 Cell 交互执行器与本地/远端文件一键同步（SFTP 拖拽）。
- [ ] 支持导出/分享常用的 Pipeline 模板（如“标准 LLM 微调与评测流水线”）。

---

## 六、开源发布与 GitHub Star 增长策略

1. **首屏视觉钩子（决定 80% 的 Star 转化）**：
   * 在 GitHub README 最顶部放一段 **15 秒高帧率 GIF**：*粘贴一行 SSH 命令 -> 侧边栏瞬间亮起 GPU 显存波形 -> 提前写好 Step 2/Step 3 的提示词 -> Step 1 跑完后一键接力让 DSH 自动分析日志*。
   * 提供一行安装命令：`dsh plugin --profile web add dsh-remote-cockpit`，做到真正零配置开箱即用。
2. **安全透明背书**：
   * 涉及 SSH 密码的插件，用户最在意安全性。在 README 中专门辟出一节图解 **LLM-Blind 架构**（证明密码绝不发给大模型、不上传任何第三方服务器），并挂载 `dsh.so` 自动安全审计徽章。
3. **精准渠道冷启动**：
   * 仓库打上 `deepseek-harness`、`dsh-plugin`、`ssh`、`gpu-monitoring`、`ai-agent` 标签。
   * 发布当天同步提 PR 到 `awesome-dsh-plugin` 与 `dsh-market` 索引。
   * 在 V2EX、即刻、X（Twitter）及高校/科研算力交流群发布 Demo 录屏，主打**“炼丹/运维防掉线 + 睡前编排好下一步 Prompt 让 DSH 替你值班”**的真实痛点场景。