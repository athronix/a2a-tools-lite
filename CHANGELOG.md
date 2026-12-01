# Changelog

## 2.0.0 — 2026-12-01

**改名**：`a2a-mcp-bridge` → `a2a-tools-lite`。

原因：与 `a2a-mcp-adapter`（协议级适配器，15 工具、审批卡、流式）名字过于接近，定位也不同——
本项目是「最小可用的零依赖工具集」，adapter 是「MCP 承载 A2A 全流程」。

- npm 包名 / `bin` / MCP `serverInfo.name` 全部改为 `a2a-tools-lite`
- 仓库更名：`athronix/a2a-tools-lite`
- 功能不变：5 个工具（`a2a_agents` / `a2a_send` / `a2a_task` / `a2a_answer` / `a2a_cancel`）

## 1.0.0 — 2026-11-28

首个版本。把 A2A agent 暴露为 MCP 工具，供原生 A2A 通道被账号类型门控的宿主使用。

### 功能

- `a2a_agents` / `a2a_send` / `a2a_task` / `a2a_answer` / `a2a_cancel` 五个工具
- 等待态语义化：`needsLogin`（登录卡）与 `needsToolApproval`（工具授权选项）
- 超时按 `messageId` 从 `GET /a2a/tasks` 找回任务并继续等待
- 令牌从 A2A 服务配置读取，MCP 配置中不含密钥
- 零运行时依赖；`node:http` 传输，长任务不受 300s 隐式超时影响

### 验证

- 单测 25/25（domain 7 / application 12 / interface 7 中 6，另 1 在 interface 汇总）
- 集成 1/1（真实服务）
- TypeScript strict 零错误
