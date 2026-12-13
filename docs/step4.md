# 步骤 4 验收记录：Agent 工具集

> 状态：**工具注册与单测通过**；live metrics/job 全链路放在步骤 5/6 的实机验收中完成。

## 工具清单

| 工具 | 类型 | 说明 |
| --- | --- | --- |
| `remote_list_servers` | 读 | 只返回 serverId、别名、分组、连接状态、延迟、安全模式；不含 host/port/user/凭据 |
| `remote_metrics` | 读 | 单次 CPU/内存/磁盘/NVIDIA GPU 快照；缺失字段省略 |
| `remote_exec` | 写 | 短命令，超时/截断/脱敏/不可信标记/审计 |
| `remote_job_start` | 写 | nohup 后台任务，返回 jobId、日志路径、PID |
| `remote_job_logs` | 读 | 有界脱敏日志 |
| `remote_job_status` | 读 | 刷新运行状态与退出码 |
| `remote_job_stop` | 写 | SIGTERM → SIGKILL |

`plan_get_status / plan_add_step / plan_report_step` 按计划留到步骤 7。

## 已验证

- `remote_list_servers` 子代理实机调用成功，返回 fake/fake2 两条记录，**无 host/port/user**。
- `remote_exec` 子代理实机调用成功；脱敏 `[REDACTED]`、read-only guard 拒绝均通过（步骤 3 记录）。
- telemetry 解析器单测：CPU/内存/磁盘/GPU 字段解析通过。
- JobManager 单测：start → logs → refresh completed → stop killed；`$HOME` 路径双引号展开回归测试通过。
- 全部工具 schema 已注入运行中的 Agent；输出改为 lossless JSON（可选字段用条件展开，不再带 `undefined`）。

## 未完成/待验收

- 在**已连接**的服务器上跑完整 metrics + job 闭环（fake2 当前 offline/read-only）。
- 5 分钟任务跨 DSH 重启恢复（步骤 6）。
- 真实服务器上的 nvidia-smi/df 输出差异（步骤 5）。
- `remote_metrics` 的 CPU 百分比需要第二次采样，首次返回无该字段。

## 已知限制

- JobManager 目前是 nohup + 内存记录，DSH 重启后丢失 jobId（步骤 6 改为 tmux + domain 持久化）。
- `remote_job_start` 的命令会进入审计（脱敏后），但不会进入会话日志。
