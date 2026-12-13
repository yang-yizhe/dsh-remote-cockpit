# 步骤 7 验收记录：规划流水线与 Co-Pilot

> 状态：**核心实现与单测通过，UI 创建计划/添加步骤已验证**；真实 Co-Pilot 确认发送、4 步端到端、重启恢复列为发布前门禁。

## 已实现

- `cockpit_plans` storageDomain（version 1，per-record）保存 Plan/PlanStep。
- Plan 状态机：`draft → running → done/failed`；步骤 `pending → ready → sent/running → done/failed`。
- Prompt 模板：`{{plan.name}}`、`{{step.title}}`、`{{prev.exitCode}}`、`{{prev.summary}}`。
- Co-Pilot 确认：`plans.confirm` 调 `sessionController.prompt({ requestId, sessionId, mode:'queue', content })`，发送后标记 `sent`。
- Shell 步骤：`plans.run` 通过 JobManager 启动远端任务并记录 jobId。
- 回报：`plans.report` 成功推进下一步，失败停止计划。
- 工具：`plan_get_status`、`plan_add_step`、`plan_report_step`。
- UI：计划列表、创建计划（服务器 + 目标会话下拉）、步骤看板、添加 Prompt/Shell 步骤、确认/运行/完成/失败/删除。

## 已验证

| 项目 | 方式 | 结果 |
| --- | --- | --- |
| Prompt 确认与推进 | `tests/planner.test.mjs` | 通过（模板渲染、sessionId、sent、下一步 ready） |
| Shell 步骤启动/失败停止 | 单测 fake jobs | 通过 |
| `plan_get_status` | 子代理实机 | 返回计划 |
| `plan_add_step` | 子代理实机 | 返回 ready 步骤，模板保留 |
| UI 创建计划 | 用户实操 | 通过 |
| 目标会话下拉 | 用户实操 | 修复 `byId` 快照后通过 |

## 发布前门禁（未完成）

- 在真实会话中点击“确认并发送”，确认 Co-Pilot 消息落库。
- 4 步 Shell → Prompt → Shell → Prompt 端到端。
- DSH 重启后计划和步骤恢复（domain 已持久化，未实机）。
- Agent 调用 `plan_add_step` 后 UI 高亮来源（目前不在 UI 标记）。
- “让 DSH 排查”聊天注入（仍为复制快照）。

## 已知限制

- Prompt 步骤完成需要人工或 Agent `plan_report_step` 回报，不自动判定。
- UI 添加步骤曾经出现用户操作后未落库的现象，需在发布前用真实点击复测；后端 `plan_add_step` 已验证。
