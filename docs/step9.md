# 步骤 9 验收记录：端口隧道与 Web 服务面板

> 状态：**隧道与端口发现单测通过，官方 browser tab 探针通过**；真实 Jupyter/TensorBoard/Web 嵌入列为发布前门禁。

## 已实现

- `TunnelManager`：本地 `127.0.0.1` 随机端口 → `ssh2.forwardOut` → 远端端口；只绑 loopback；关闭时销毁 socket 与本地 server。
- 端口发现：`ss -ltnp` / `netstat -ltnp` / `lsof`，识别 jupyter/tensorboard/gradio/streamlit/http。
- Jupyter token：解析 `jupyter server list` 的 `http://127.0.0.1:<port>/?token=...`。
- RPC：`tunnels.list / discover / open / close`。
- UI：发现服务、打开隧道、活动隧道列表、关闭；打开优先用官方 `sidebarRight.openTab('browser')`，否则 `window.open`。
- 断开/删除服务器时关闭该服务器所有隧道；插件卸载 `closeAll`。

## 已验证

| 项目 | 方式 | 结果 |
| --- | --- | --- |
| 本地 loopback 隧道转发 | `tests/tunnels.test.mjs`，伪 forward 到本地 HTTP 服务 | 通过 |
| 关闭后端口释放 | 同上 + fetch 失败 | 通过 |
| Jupyter/TensorBoard 端口解析 + token | 伪 `ss`/`jupyter` 输出 | 通过 |
| 官方 browser tab | 步骤 0 探针 + 用户确认 | 通过 |

## 发布前门禁（未完成）

- 真实 JupyterLab/TensorBoard/Gradio 远端服务。
- Web 端 iframe 被 Jupyter frame 策略挡住时的外部浏览器兜底实测。
- 一键在远端拉起 Jupyter（当前只打开已有端口）。
- 服务器断线时隧道自动关闭的 live 验证。
- 多隧道并发与端口耗尽测试。

## 已知限制

- 端口发现依赖远端 `ss`/`netstat`/`lsof`；权限不足时可能看不到进程名。
- 当前只支持 HTTP(S) 服务，任意 TCP 端口需手动添加（UI 尚未提供手动输入）。
- token 只从 `jupyter server list` 解析；自定义 token 或 runtime 文件未覆盖。
