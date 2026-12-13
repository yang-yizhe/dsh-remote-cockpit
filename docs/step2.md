# 步骤 2 验收记录：多服务器连接管理与 SSH 连接池

> 状态：**mock 验收通过**。真实服务器、5 机并发、断线重连、host key 变更与 SSH Agent 列为 **v0.1 发布前门禁**（用户明确选择先以 mock 进入步骤 3）。
> 基线：DSH 0.3.0-rc.1 Desktop；`ssh2@1.17.0` 已打包进 Host。

## 已实现

- `cockpit` storageDomain（version 1）：
  - `servers` 表：别名、分组、host/port/user、认证类型、跳板机、安全模式、时间戳。
  - `known_hosts` 表：`host:port → SHA256 指纹 + key 类型`。
  - **密码/Passphrase/私钥内容不落库**；临时 secret 只存在 Host 内存。
- 粘贴解析：`-p`、`-l`、`-i`、`-J`、`user@host`、`host:port`、`ssh://`。
- `SshPool`：密码、私钥、SSH Agent、跳板机（`forwardOut`）、host key TOFU、心跳、指数退避重连、断开清理。
- RPC：`servers.overview / parse / create / update / delete / connect / disconnect / trust`。
- UI：服务器下拉、连接/断开、添加/编辑/删除、粘贴解析、host key 指纹横幅、延迟显示。

## 已验证

| 项目 | 方式 | 结果 |
| --- | --- | --- |
| 命令解析 | `tests/parser.test.mjs` 5 项 | 通过 |
| 密码认证 + exec + 断开 | 进程内 fake SSH server | 通过 |
| 私钥认证 | fake SSH server + 临时 ed25519 用户密钥 | 通过 |
| 跳板机 | fake jump server + `tcpip` 转发到 fake target | 通过 |
| host key 指纹信任 | 用户实操：`127.0.0.1:2222` → 指纹横幅 → 信任 → online | 通过 |
| 持久化 | `~/.dsh/storages/cockpit.json` 含 servers/known_hosts，**无密码字段** | 通过 |
| 端口/进程清理 | 断开与插件卸载路径代码检查 | 部分（真实多机待测） |

## 发布前门禁（未完成）

- 真实 AutoDL/云服务器密码登录（用户提供测试机后执行）。
- 同时连接 5 台机器与切换无阻塞。
- 网络中断 30 s 后自动恢复（`lost → online`）。
- host key 变更时拒绝并提示（代码路径已实现，未做真实演练）。
- SSH Agent 认证（当前机器可用性未测）。
- Windows 宿主的 agent/pipe 差异。

## 已知限制

- 未连接时也允许保存服务器；密码不保存则下次连接会要求重新输入（步骤 3 的 vault 会改善）。
- Host key 变更不会自动接受；用户必须手动删除 known_hosts 记录（后续在安全设置提供）。
- 重连依赖 Host 内存中的 secret；DSH 重启后需要重新输入密码（步骤 3）。
