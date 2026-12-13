# 真实服务器验收结果

日期：2026-12-13  
服务器：`test1`，AutoDL 容器（`autodl-container-ms3u24r8gl`），SSH 公网端口转发，safe-guard  
延迟：约 10 s（高延迟链路）  
GPU：NVIDIA GeForce RTX 3080 Ti 12 GiB，驱动 580.105.08

## 已通过

| 项目 | 证据 |
| --- | --- |
| 首次连接 + host key trust | Cockpit 显示 online；`known_hosts` 记录 `connect.bjb2.seetacloud.com:21472` |
| `remote_metrics` | 返回 Linux、CPU 15%、内存/磁盘/网络、RTX 3080 Ti 0% / 27°C / 17.5W |
| 内存字段修复 | `used 68.5 GB + available 332.8 GB ≈ total 404.3 GB`（修复前 available 取错列） |
| `remote_exec` | `uname -a` + `nvidia-smi` 成功，exitCode 0；GPU 12 GiB 与遥测一致 |
| 后台任务 | `remote_job_start` → running → logs 4 条 tick → status completed，exitCode 0，约 6.1 s |
| 高延迟轮询保护 | 客户端 metrics 轮询增加 in-flight 保护，避免 2.5 s 间隔叠加 10 s 请求 |
| 真实 HTTP 端口 | test1 的 conda python 在 127.0.0.1:8000 启动 `http.server`，远端 `curl` 返回 200 |
| native 审批 | 用户在新会话验证：safe-guard 下 `rm -rf` 弹窗正常，拒绝/允许均生效 |
| JupyterLab | test1 已运行 JupyterLab 4.4.5 于 8888；右侧 browser tab 已实际打开 JupyterLab 界面（2026-12-14 用户确认） |
| 保存并连接 | 保存后自动关闭表单并后台连接；用户已验证 |
| 远程文件编辑 | 右侧文件 Tab 编辑 → 保存 → 重新打开内容仍在；用户验证通过 |
| 容器运行时间 | `/proc/uptime` 是宿主机 291 天；改用 `/proc/1` 启动时间后 test1 显示约 2.3 小时 |
| npm/GitHub | `0.1.0-rc.6` 已发布到 npm（latest/next）与 GitHub Pre-release，干净 profile 安装验证通过 |

## 待完成

- native 审批 composer（需主会话交互）
- 5 台真实服务器并发/切换
- 断线重连 live
- 真实 Jupyter/TensorBoard 隧道与 Web frame
- tmux 5 分钟任务 + DSH 重启恢复
- Planner/Co-Pilot 真实发送
- Auto-Pilot live 解锁/pause/kill
- 10 分钟遥测稳定性

## 结论

真实 SSH 连接、单 GPU 遥测、远程执行、后台任务与日志链路已首次跑通；仍不是 stable 验收。
