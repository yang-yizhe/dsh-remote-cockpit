# 步骤 8 验收记录：定时、依赖与资源条件触发

> 状态：**核心触发器与单测通过**；真实远端定时、GPU 条件、重启对账列为发布前门禁。

## 已实现

- StepTrigger：`after-success`、`after-failure`、`manual`、`at`、`gpu-idle`。
- Host 每 5 s 的 Planner tick：
  - running shell 步骤通过 JobManager refresh 自动完成/失败；
  - `at` 到点转 ready；
  - `gpu-idle` 读取 `collectMetrics`，显存空闲 ≥ minFreeMiB 且持续 holdSec 才 ready。
- 成功后只推进 `after-success`/`manual`；失败时寻找 `after-failure` 恢复步骤，否则计划 failed。
- UI 添加步骤时可选触发器；at 用 datetime-local，GPU 用 index/minFree/holdSec。
- `plans.tick` RPC 供手动立即检查。

## 已验证

| 项目 | 方式 | 结果 |
| --- | --- | --- |
| at 到点 ready | planner 单测 | 通过 |
| after-failure 恢复 | planner 单测 | 通过 |
| gpu-idle hold 时间 | planner 单测（fake metrics） | 通过 |
| 成功后不误推进 at/gpu 步骤 | 单测 | 通过 |

## 发布前门禁（未完成）

- 真实远端定时投递（当前用 Host 轮询，未接 `ctx.schedule`）。
- 真实 GPU 空闲条件与持续 hold。
- 任务 settled 自动推进的 live 验证。
- DSH 重启后 at/gpu 条件对账。
- UI 触发器表单真实点击复测。

## 已知限制

- 定时触发依赖 Host 进程运行；DSH 关闭期间不会触发，重启后按存储的 at 时间补判一次。
- GPU 条件不持久化 hold 起点，重启后重新计时。
- 失败恢复步骤只支持一个 `after-failure` 分支。
