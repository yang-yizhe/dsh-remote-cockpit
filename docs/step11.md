# 步骤 11 验收记录：质量收口与发布就绪

> 状态：**自动门禁通过，发布未执行**。阻塞在 Git 身份、GitHub 仓库、NPM_TOKEN 与真实服务器/GPU/审批等人工门禁。

## 已完成

- 版本 `0.1.0-rc.1`，移除 `private`，npm 包名可用。
- `pnpm check`、`npm pack`、`npm publish --dry-run --tag next`、`pnpm audit --prod`、clean-profile 安装/卸载。
- CI（Ubuntu + macOS）、release workflow（npm provenance + GitHub Release）。
- README 中英、DESIGN/PLAN、SECURITY、CONTRIBUTING、CODE_OF_CONDUCT、issue/PR 模板、DEMO/ARCHITECTURE/RELEASE。
- 安全审计后的修复：
  - PlanStore/JobStore 写入前 zod 校验，open 失败不再静默变空。
  - audit 文件先 append 再 chmod 0600；新增审计单测。
  - Planner 审计统一 redact；plan_get_status/add_step/report 输出 redact。
  - 远程 metrics/job logs 统一 `[UNTRUSTED REMOTE OUTPUT]` 标记。
  - Auto-Pilot 跳过 manual 步骤，首步 at/gpu-idle 不提前 ready。
  - killAll 停止正在运行的计划任务。
  - confirm/run/report 按 plan 串行化；report 拒绝终态覆盖。
  - jobs 所有读取先 hydrate。
  - servers.trust 只接受与 pending challenge 一致的 host/port/fingerprint。
  - 卸载 disposer 等待异步 close；tick 有 catch。
  - 网络解析只计算一次；credentials key 去掉双 srv 前缀；编辑服务器后断开旧连接。

## 自动证据

- 单测 31/31
- verify-package 29/29
- 干净 profile 安装/卸载通过
- npm pack 29 文件
- npm audit 无已知漏洞

## 发布阻塞

1. 无 Git 身份，78 个文件仅暂存。
2. 无 GitHub 仓库 / NPM_TOKEN。
3. 真实服务器、GPU、native 审批、Jupyter、tmux 重启、Co-Pilot/Auto-Pilot live 门禁未过。

## 结论

代码与文档为 v0.1.0-rc.1 发布候选；在凭据与人工门禁完成前，不发布、不宣称 stable。
