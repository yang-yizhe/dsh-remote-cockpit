# 步骤 6 验收记录：后台长任务托管

> 状态：**核心实现与单测通过**；真实远端 tmux、DSH 重启恢复、5 分钟任务列为发布前门禁。

## 已实现

- `JobManager` 支持 `tmux new-session -d`，远端无 tmux 时降级 `nohup`。
- 任务脚本写 `<log>.status` 退出码；日志路径 `$HOME/.dsh-cockpit/jobs/<job>.log`。
- `cockpit_jobs` storageDomain（version 1）持久化任务记录；插件启动后 hydrate 恢复 jobId、命令、日志路径、状态。
- `jobs.list / logs / status / stop / restart` RPC；Jobs Tab 轮询、查看日志、停止、重启。
- 所有日志读取有行数/字节上限并脱敏；命令进入审计。
- `remote_job_*` 工具复用同一个 JobManager。

## 已验证

| 项目 | 方式 | 结果 |
| --- | --- | --- |
| nohup start/logs/refresh/stop | 单测 fake pool | 通过 |
| tmux 命令路径 | 单测 fake pool | 通过（`tmux new-session -d -s dsh-job-...`） |
| 持久化 hydrate | 单测 fake store + 第二个 manager | 通过 |
| `$HOME` 路径展开 | 回归断言 | 通过 |
| UI Jobs Tab | 代码/构建 | 已接入，未做真实任务 UI 实跑 |

## 发布前门禁（未完成）

- 在真实 Ubuntu/CentOS 远端跑 5 分钟任务，关闭 DSH 后重启，确认 jobId/日志/退出码恢复。
- 真实 tmux 会话命名与 kill/restart 行为。
- 无 tmux 容器的 nohup 降级实测。
- 并发多任务与日志增长的内存/IO 压测。
- `ctx.jobs` 包装与 Planner 的 settled 事件（步骤 7）。

## 已知限制

- 任务记录持久化，但实际进程只在远端；DSH 重启后需要服务器重新连接才能 refresh。
- `restart` 创建新 jobId，不覆盖旧记录。
- 日志读取按需 tail，未实现持续流式 WebSocket。
