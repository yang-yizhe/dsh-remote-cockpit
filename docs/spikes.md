# 步骤 0 风险探针报告

> 基线：DeepSeek Harness `0.3.0-rc.1`（Desktop，Electron Host）、macOS、Node `24.18.0`。
> 日期：2026-12-13。
> 结论：**G1–G6 全部通过**，其中 G2 的“浏览器传输单次请求上限”只做到定性验证，精确阈值放到步骤 1 的契约测试。

## G1：`ssh2` 安装与密码认证

**结论：通过。**

- `dsh plugin` / `plugin_manager` 安装本地 bundle 成功，`fiberPhase: active`。
- `ssh2@1.17.0` 作为依赖可用，Host 能 `import('ssh2')`。
- 用 `ssh2.Server` 在进程内起临时 SSH 服务器（`ssh-keygen` 生成一次性 ed25519 host key），`ssh2.Client` 用 **密码** 登录并执行 `exec`，输出 `ssh2-probe-ok echo probe`。
- Desktop profile 安装时没有出现 pending build；工作区 `pnpm install` 提示 `cpu-features`/`esbuild`/`ssh2` 的构建脚本被忽略，但 ssh2 的纯 JS 路径照常工作。**可选原生依赖不是阻塞项**。

证据：

- `tests/manual/ssh-probe.mjs` 本地通过。
- Host 探针事件 `ssh-selftest`：`output: "ssh2-probe-ok echo probe"`, `ssh2: "1.17.0"`。
- `plugin_manager` 安装结果：`application: applied`、`warnings: []`。

影响：ADR-001 可以转为“已定”。仍待步骤 2 验证真实服务器（AutoDL 密码、密钥、跳板机）与 host key 交互。

## G2：Client ↔ Host RPC

**结论：通过。**

- Host `connection.rpc.handle('/cockpit', handler)` 注册成功。
- Client `connection.rpc.call('/cockpit', 'ping', {})` 成功往返；Host 探针事件记录 `ping`。
- 32 KiB、1 MiB echo 在 handler 层通过；512 KiB 响应在 handler 层通过。
- 未知方法返回 `cockpit/unknown-method`；非 owner peer 返回 `cockpit/forbidden`（handler 级测试）。
- 一次页面刚加载时的 1 MiB 客户端 echo 没有留下事件；同一次的 ping 与 ssh2 自检正常。源码显示 HTTP bridge 默认单请求上限是 **300 MiB**，handler 级 1 MiB 也通过，因此这不是协议硬上限，更可能是插件重载/页面加载竞态。该次异常无法稳定复现，记录为观察项。

证据：

- `tests/rpc-contract.test.mjs`：6 项全过（含 1 MiB handler echo）。
- 探针事件：`ping` 与 `ssh-selftest` 出现；同批 1 MiB echo 在该次运行中缺席。
- `connection.rpc.call` 的返回形状为 `{ ok: true, value } | { ok: false, error }`。
- `@deepseek-ai/dsh-client-connection` 的 `http-bridge.ts`：`DEFAULT_MAX_REQUEST_BODY_BYTES = 300 * 1024 * 1024`。

影响：

1. 传输不是主要瓶颈（300 MiB 上限），但为了 DSH 主线程/内存和 UI 响应，仍应分页：命令、列表、任务元数据走小 JSON；日志/大结果分页。
2. 步骤 1 在 `protocol.ts` 固化目标：单次请求 < 64 KiB、单次响应 < 512 KiB；这是产品约束，不是传输硬限制。
3. 大结果的分页阈值由步骤 5/6 的日志与遥测实测调整。

## G3：`main` + `sidebar.panellist` 主面板

**结论：通过。**

- Client 注册后，`Slots.listSubTree('main')` 的 occupants 出现 `key: "cockpit", active: true`。
- `Slots.listSubTree('sidebar.panellist')` 出现 `id: "cockpit", order: 9, active: true`，与 `schedules`、`plugins` 并列。
- 用户在刷新后确认：左侧栏出现 Cockpit 入口，点击能打开面板。

影响：ADR-004 的挂载点成立；步骤 1 可以直接在此基础上做四 Tab 布局。

## G4：官方 browser tab

**结论：通过。**

- Host 懒启动一个 `127.0.0.1` 随机端口的 HTTP 探针页。
- Client 调 `ctx.sidebarRight.openTab('browser', { params: { url } })`，用户在右侧栏看到 “Cockpit browser probe” 页面。
- 没有自写 iframe，没有新增 CSP。

影响：ADR-008 成立；Jupyter 仍要验证 token、WebSocket 与 Web 端 frame 策略，但呈现通道可用。

## G5：`sessionController.prompt`

**结论：通过。**

- 在会话标题栏按钮中调用 Host endpoint，Host 执行：
  `sessionController.prompt({ requestId, sessionId, mode: 'queue', content: [{ type: 'text', text }] }, signal)`。
- 用户确认：会话中出现 `[cockpit probe] ...` 消息，并开始回复。
- 源码核实：Remote 路径把 `source.kind` 设为 `user`，`requestId` 写入 `rpcId`；插件直接调用 Host 方法时没有 principal，因此表现与 owner 输入一致。

影响：ADR-007 的 Co-Pilot 确认链路成立；Prompt 步骤仍不能自动判定“完成”，UI 必须显示“已发送/等待回报”。

## G6：AES-256-GCM 保险箱

**结论：通过（算法层）。**

`tests/manual/vault-probe.mjs` 验证：

- 文件权限 0600；
- 密文不含 canary 明文；
- 正确口令可还原；
- 错误口令被拒绝；
- 篡改密文被 GCM 拒绝；
- 权限被改为 0644 时可检测。

影响：ADR-002 的加密方案可行；自动锁定、口令 UX、内存清零、损坏恢复放到步骤 3 验收。

## 探针产物与清理

| 产物 | 用途 | 后续处理 |
| --- | --- | --- |
| `tests/manual/ssh-probe.mjs` | 本地 ssh2 密码认证自检 | 保留为开发脚本/集成测试基础 |
| `tests/rpc-contract.test.mjs` | RPC handler 契约测试 | 步骤 1 转为正式单测 |
| `tests/manual/vault-probe.mjs` | 保险箱算法测试 | 步骤 3 转为正式单测 |
| `src/host/index.ts` 的 `probe.*` endpoint、`ssh.selftest`、`browser.testUrl`、`prompt.test` | 临时探针 | **步骤 1 已删除** |
| `src/client/index.tsx` 的自动探针与 DevActions | 临时 UI | **步骤 1 已替换为正式驾驶舱骨架** |
| `~/.dsh/dsh-cockpit/probe.json` | 探针证据 | 步骤 1 已停止写入；本地遗留文件可手动删除 |

## 步骤 1 变更

- 探针专用 endpoint、自动调用、DevActions 已移除；Host 只保留 `health`。
- `ssh2` 改为**构建期打包**进 `dist/host/index.js`（devDependency），运行时不再安装 `ssh2`，避免用户侧 pnpm 的 native build 审批。
- `scripts/rpc-handler-probe.mjs` 转为 `tests/rpc-contract.test.mjs`。
- 干净 profile 安装/卸载通过：`scripts/e2e-install.sh`。
- 新增 README、LICENSE、SECURITY、CHANGELOG、CI、包清单校验。

## 对 ADR 的更新

- ADR-001：待验证 → **已定**（G1 通过）。
- ADR-002：保持已定；G6 算法通过，UX 留步骤 3。
- ADR-003：待验证 → **已定**；新增“请求/响应大小上限”约束。
- ADR-004：保持已定；G3/G4 通过。
- ADR-007：保持已定；G5 通过。
- ADR-008：保持已定；G4 通过，Jupyter 具体服务待步骤 9。
- ADR-009：构建链路已验证（TS + esbuild + client wrapper）。

## 未完成/遗留

- G2 的 1 MiB 客户端 echo 异常未能复现；源码上限 300 MiB，步骤 1 用正式契约测试覆盖分页边界即可。
- G1 未测真实服务器、host key 首次确认、跳板机；步骤 2 完成。
- G4 未测 Jupyter token、WebSocket、Web 端 frame 拒绝；步骤 9 完成。
- G5 未测冷会话 resume、队列/steer 模式；步骤 7 完成。
- G6 未做 UI 口令输入、自动锁定、错误恢复；步骤 3 完成。
