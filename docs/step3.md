# 步骤 3 验收记录：凭据保险箱、脱敏与安全模式

> 状态：**mock 验收通过**。native 审批 composer、credentials 模式实机写入、vault 自动锁定列为 **v0.1 发布前门禁**（用户明确选择先以 mock 进入步骤 4）。
> 基线：DSH 0.3.0-rc.1 Desktop。

## 已实现

- `SecretStore` 三后端：
  - `memory`（默认）：只存在 Host 内存，重启消失。
  - `vault`：`$DSH_HOME/dsh-cockpit/vault.enc`，AES-256-GCM + scrypt（N=2^15），文件 0600，原子写；正确口令解锁、错误口令/篡改拒绝；支持手动锁定。
  - `credentials`：`ctx.credentials` 的 grant record，`dsh-remote-cockpit/srv-<id>`；UI 明确标注同用户可读。
- 脱敏器：ANSI/控制字符清理、截断、已知 secret 精确替换、PEM/OpenSSH key/AWS/GitHub/Slack token/URL userinfo/赋值模式替换。
- 安全模式：`read-only` / `safe-guard` / `yolo`，按服务器保存。
- `remote_exec` 工具（Step 4 的前置验证）：结构化参数、超时、截断、脱敏、审计、`[UNTRUSTED REMOTE OUTPUT]` 标记。
- 审批接入：`tools/pre-execute` 对 safe-guard 高危命令返回 `ask`；`tools.guard` 对 read-only 硬拒。
- 审计：`$DSH_HOME/dsh-cockpit/audit.jsonl`，命令脱敏后写入。
- UI：服务器表单安全模式选择；Cockpit 安全面板（模式、vault 口令、应用/锁定、审计）。

## 已验证

| 项目 | 方式 | 结果 |
| --- | --- | --- |
| 脱敏规则 | `tests/security.test.mjs` | 通过 |
| vault 加解密/锁定/错误口令/0600/无明文 | `tests/security.test.mjs` | 通过 |
| 安全模式判定 | 单测 + read-only 实机 | 通过 |
| `remote_exec` 工具 | 子代理调用 fake2 | 通过（exit 0） |
| 工具输出脱敏 | `echo probe-secret` | **`[REDACTED]`，redactions=1** |
| read-only guard | fake2 改只读后调用 | **被拒，命令未执行** |
| 安全面板/vault UX | 用户实操 | 解锁/锁定正常 |

## 发布前门禁（未完成）

- **native 审批 composer**：子代理会话审批被禁用，read-only/guard 之外的 `ask` 未在主会话实操。
- `credentials` 模式写入真实 `~/.dsh/.credentials.yaml`（避免污染用户凭据，未测）。
- vault 自动锁定计时（当前仅手动锁定）。
- 记忆清零、插件卸载后 secret 生命周期（代码路径已清理，未做内存取证）。
- Windows/多进程差异。

## 已知限制

- vault 忘记口令不可恢复；UI 尚未提供“重置保险箱”。
- 连接中的 secret 由 `SshPool` 内存副本用于脱敏，即使 vault 已锁定也不会中断已建立连接的脱敏；这是有意的，但需在文档说明。
- read-only 只拦截 `remote_exec`；后续工具必须复用同一 guard 策略。
