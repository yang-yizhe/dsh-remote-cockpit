# 步骤 5 验收记录：实时遥测面板

> 状态：**mock 主机验收通过**；真实 GPU/多发行版/10 分钟稳定性列为发布前门禁。

## 已实现

- 聚合探针：OS、uptime、load、`/proc/stat`、`free -b`、`df -Pk`、`/proc/net/dev`、`nvidia-smi --query-gpu`。
- 解析器：Linux CPU 百分比（前后采样差值）、内存/Swap、挂载点、GPU、网络速率。
- RPC `metrics.get`：每服务器 120 点环形历史；返回 snapshot + history。
- Monitor 面板：CPU sparkline、内存/Swap、磁盘、网络、GPU 卡片、uptime；>75% 黄、>90% 红；复制快照。
- 轮询 2.5 s，仅在监控 Tab 且选中服务器 online 时启动。

## 已验证

| 项目 | 方式 | 结果 |
| --- | --- | --- |
| 解析器 | `tests/telemetry-jobs.test.mjs` | 通过（CPU/内存/磁盘/GPU） |
| UI 数据 | 用户连接 fake metrics 主机（127.0.0.1:2224） | 看到 GPU/CPU/内存/磁盘数据 |
| `remote_metrics` 工具 | 子代理调用 `srv-8a383be6...` | 返回 RTX 4090 82%、显存约 79%、65°C、320.5W |
| 历史/轮询 | 代码 + UI 实跑 | 通过 |

## 发布前门禁（未完成）

- 真实 NVIDIA 服务器（单卡/多卡）与无 GPU 服务器。
- 10 分钟 2.5 s 轮询的内存/CPU 稳定性测量。
- CentOS/RHEL、macOS 远端命令差异。
- 同一时刻多台服务器轮询（当前只轮询选中机器）。
- 网络速率在真实流量下的解析校准。

## 已知限制

- CPU 百分比首次采样为空（需要上一次 `/proc/stat`）。
- macOS 仅支持部分命令，内存/负载解析未覆盖。
- “让 DSH 排查”当前实现为复制快照；聊天注入留到步骤 7。
