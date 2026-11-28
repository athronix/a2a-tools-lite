# 需求：a2a-mcp-bridge v1.0.0

## 1. 背景

`workbuddy-a2a-service` 把一台 Windows 机器变成 A2A（Agent2Agent）服务端。WorkBuddy 桌面端**原生**接入
A2A 有一个代码级门控：`!!(session.auth.accessToken && session.account.enterpriseId)`（见
`workbuddy-a2a-service/docs/INCIDENT-2026-11-27-login-card-and-tool-gate.md`）。个人账号没有
`enterpriseId`，门控必然失败，桌面端会把 `CODEBUDDY_A2A_OUTBOUND_ENABLED` 置 0 并清空发现 URL。

本项目的目标：**不修改 WorkBuddy 安装目录、不伪造账号数据**，通过 MCP（Model Context Protocol）把
A2A 服务的能力暴露为工具，让任意账号都能"在对话里让远程 agent 干活"。

## 2. 范围

| 项 | 内容 |
|---|---|
| 交付物 | 一个零依赖 Node stdio MCP server，npm 包 `a2a-mcp-bridge` |
| 协议 | A2A 服务端 JSON-RPC（`workbuddy-a2a` 的 `SendMessage` / `GetTask` / `CancelTask`） |
| 传输 | MCP stdio，换行分隔 JSON-RPC 2.0 |
| 配置 | 环境变量 + `~/.workbuddy-a2a/config.json`（token 不落 MCP 配置） |

不在范围内：A2A 服务端实现、WorkBuddy 桌面端改造、审批 UI 渲染。

## 3. 功能需求

| ID | 需求 | 验收标准 |
|---|---|---|
| F1 | `a2a_agents` 列远程 agent 卡片 | 返回 `count` 与每个 agent 的 `name/description/version/url/skills` |
| F2 | `a2a_send` 委派任务并等待结果 | 返回 `taskId/state/text/artifact`；终态为 completed/failed/canceled |
| F3 | `a2a_task` 查询任务 | 同 F2 的结构 |
| F4 | `a2a_answer` 回应等待 | 工具授权传 `optionId`；登录卡拒绝传 `approved:false` |
| F5 | `a2a_cancel` 取消任务 | 返回取消后的任务状态 |
| F6 | 等待态语义化 | 停在 `input-required` 时返回 `needsLogin` 或 `needsToolApproval`（含链接/选项） |
| F7 | 超时自愈 | `SendMessage` 超时后用 `messageId` 在 `/a2a/tasks` 找回任务并继续等待 |

## 4. 非功能需求

| ID | 需求 | 说明 |
|---|---|---|
| N1 | 零运行时依赖 | 只用 Node 内置模块（`node:http`/`node:https`/`node:fs`/`node:path`） |
| N2 | 长任务不被传输层截断 | 不能用 `fetch()`：undici 默认 `headersTimeout=300s`，实测 5m06s 必断 |
| N3 | 密钥不入 MCP 配置 | token 默认从 `~/.workbuddy-a2a/config.json` 读 |
| N4 | 回环/私网绕过代理 | 本机代理（TUN/HTTP_PROXY）会吞掉 loopback 流量 |
| N5 | 类型安全 | TypeScript strict，`tsc --noEmit` 零错误 |
| N6 | 可测试 | 域逻辑纯函数化；应用层可注入 fake client |

## 5. 约束

- Node ≥ 20（使用 `AbortSignal`/`fetch` 之外的现代 API，但传输层固定用 `node:http`）
- 单文件 CLI 入口 `dist/index.js`，`bin` 暴露 `a2a-mcp-bridge`
- 不引入 MCP SDK：手写 `initialize` / `tools/list` / `tools/call` 三个方法

## 6. 术语

| 术语 | 含义 |
|---|---|
| 任务（Task） | A2A 服务端的一次执行单元，有 `taskId`/`contextId`/`state` |
| 等待态 | `input-required`（缺登录）或工具授权请求 |
| 桥（Bridge） | 本项目：把 A2A 服务包成 MCP 工具的进程 |
| 门控（Gate） | WorkBuddy 桌面端启用原生 A2A 的前置条件 |