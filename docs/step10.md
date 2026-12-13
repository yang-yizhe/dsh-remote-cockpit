# 步骤 10 验收记录：受控 Auto-Pilot 与 AI 辅助规划

> 状态：**核心状态机与单测通过**；真实解锁、live 自动发送、异常暂停/kill switch 实操列为发布前门禁。

## 已实现

- Plan 增加 `autopilot: { armed, maxSteps, stepsRun, pauseReason }`。
- `plans.arm` 显式解锁（mode=autopilot，步数 1–20），`plans.disarm` 解除。
- Host 重启时 `safetyReset()` 强制解除所有 Auto-Pilot 并置 paused。
- `plans.killAll` 全局暂停：解除所有 armed 计划、置 paused、写 pauseReason。
- Planner tick 在 armed 且 running 时：
  - 预算用尽 → 解除并 paused；
  - ready prompt → 自动 `sessionController.prompt`，stepsRun++，审计 `[auto] prompt`；
  - ready shell → 先过安全策略：只读/高危/失败 → paused，不执行；允许才启动 JobManager，审计 `[auto]`；
  - 任一步骤异常 → 解除并 paused。
- AI 辅助规划：`plans.suggest` 向目标会话发送“读取 plan_get_status、用 plan_add_step 提议 ≤3 步、不要执行”的明确 Prompt。
- UI：最大步数、启用/解除 Auto-Pilot、让 DSH 补全步骤、全部暂停。

## 已验证

| 项目 | 方式 | 结果 |
| --- | --- | --- |
| Auto-Pilot 自动确认 prompt | planner 单测 | 通过（stepsRun=1） |
| 步数预算 | planner 单测 | 通过（budget 用尽 paused） |
| Host 重启 safetyReset | planner 单测 | 通过（armed=false, paused） |
| AI 补全 Prompt | planner 单测 | 通过（包含 plan_get_status，目标 session 正确） |

## 发布前门禁（未完成）

- 真实 UI 解锁 + live 自动发送/运行。
- 异常暂停的实际演练（任务失败、超时、GPU 阈值）。
- kill switch 一键生效的实际 UI 验证。
- Auto-Pilot 审计视图（当前写入 audit.jsonl，UI 只显示最近条目）。
- 自我循环/重复 Prompt 检测（当前只有步数预算）。

## 已知限制

- Auto-Pilot 不绕过工具审批；它只发送 Prompt 或启动 shell，shell 仍先经过安全模式策略。
- 预算按“动作次数”计，不按时间/费用计。
- `plans.suggest` 会向目标会话发一条消息，用户点击后才会执行。
