# 真实服务器验收清单

> 只在一台**可丢弃**的测试服务器上执行。不要把密码/私钥发到对话；直接填进 Cockpit。

## 0. 服务器准备（建议 Ubuntu 22.04）

- 能 SSH 登录，拿到 `ssh -p <port> <user>@<host>` 与密码（或私钥）。
- 可选：NVIDIA 驱动 + `nvidia-smi`，`tmux`，`jupyter`。
- 建议先建一个空目录用于测试，例如 `/tmp/cockpit-test`。

## 1. 连接

1. 刷新 DSH，打开左侧 Cockpit。
2. Add server：粘贴 SSH 命令，补密码；安全模式先用 **safe-guard**。
3. 保存并连接；核对 SHA256 指纹后点 Trust and connect。
4. 期望：服务器下拉显示 online + 延迟。

## 2. 遥测

- Monitor 显示 CPU/内存/磁盘；有 GPU 时显示每张卡利用率/显存/温度/功耗。
- 无 GPU 时应只显示 CPU/内存/磁盘，不报错。
- 观察 2–3 分钟，数值应刷新。

## 3. Agent 工具

在一个**新会话**里让 Agent：

- `remote_list_servers`：只应看到别名/状态/安全模式，不含 host/port/user。
- `remote_metrics`：返回与面板一致的快照。
- `remote_exec` + `nvidia-smi` 或 `uname -a`：输出带 `[UNTRUSTED REMOTE OUTPUT]`。
- `remote_job_start`：`for i in $(seq 1 30); do echo tick $i; sleep 1; done`
- `remote_job_logs` 看到 tick；`remote_job_stop` 停止。
- 断开并重启 DSH 后，Jobs Tab 仍能看到任务；连接服务器后 refresh 状态。
- `remote_exec` 执行 `echo <一个测试密码>`，确认输出 `[REDACTED]`。

## 4. 安全模式

- 把 test server 改为 read-only，让 Agent 调 `remote_exec echo hi`：应被 guard 拒绝。
- 改回 safe-guard，让 Agent 执行 `rm -rf /tmp/cockpit-test/nonexistent`：应弹 native 审批；先点拒绝，确认命令未执行；再点允许，确认执行。
- 审计面板应出现脱敏后的命令。

## 5. Planner / Co-Pilot

- 在**新会话**创建计划，目标会话选该会话：
  1. Shell：`mkdir -p /tmp/cockpit-test && echo step1 > /tmp/cockpit-test/step1.txt`
  2. Prompt：`读取 /tmp/cockpit-test/step1.txt，并汇报内容`
- 运行 Step 1，标记完成；Step 2 应变 ready。
- 点确认发送；会话中应出现 Prompt，计划变 sent。
- 不要在当前主会话测试，避免打断。

## 6. 隧道

- 若服务器已有 Jupyter/TensorBoard：Tunnel → Discover → Open，应在右侧 browser tab 打开。
- 若没有：在远端启动 `jupyter lab --no-browser --ip 127.0.0.1 --port 8888`，再 Discover。
- 关闭隧道后 `lsof -i` 无残留。

## 7. 清理

- Cockpit 删除测试服务器；卸载/停用插件后确认无残留连接、端口。
- 释放云服务器。
