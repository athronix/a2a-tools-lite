# 测试报告 v1.0.0

执行时间：2026-11-28
环境：Windows 11 / Node v22.22.2 / TypeScript 5.7（strict）

## 1. 汇总

| 层 | 用例 | 通过 | 失败 | 跳过 | 备注 |
|---|---:|---:|---:|---:|---|
| domain（`task`） | 7 | 7 | 0 | 0 | v1/v0.3 双方言、等待态语义化、截断 |
| application（`bridge`） | 12 | 12 | 0 | 0 | 正常流、等待态、超时找回、RPC 错误、answer 两种载荷 |
| interface（`mcp-server`） | 7 | 7 | 0 | 0 | initialize/list/call/通知/未知方法 |
| 集成（真实服务） | 1 | 1 | 0 | 0 | `A2A_E2E=1` 时执行 |
| **合计** | **27** | **27** | **0** | **0** | |

`npm run typecheck` 与 `npm run build` 均零错误、零警告。

## 2. 覆盖的关键分支

| 分支 | 用例 | 结论 |
|---|---|---|
| v1 part 无 `kind` 字段 | `v1 parts have no kind` | 文本正确读出（曾导致早期版本"已完成但无内容"） |
| 工具授权 data part | `tool-approval data part…` | 输出 `needsToolApproval`，含 `options[].optionId` |
| 登录卡 data part | `v0.3 parts with kind:data…` | 输出 `needsLogin`，`expiresAt` 转 ISO |
| 普通追问 | `a plain question stays input-required…` | 不误判成审批 |
| 终态/等待态判定 | `terminal and waiting sets…` | 同时接受 `TASK_STATE_*` 与短名 |
| 超时找回 | `a TIMEOUT on send is recovered by messageId` | 返回 `recoveredAfterTimeout: true` |
| 超时不可找回 | `…surfaces messageId for manual tracing` | 抛 `TIMEOUT` 且提示 `messageId=` |
| 截止时间 | `polling stops at the deadline…` | 睡醒后立即判定，不额外多发一次请求 |
| answer 文本载荷 | `answer sends a text part…` | 带 `taskId` + `contextId` |
| answer data 载荷 | `answer sends a data part…` | `{approvalId, approved:false}` → `canceled` |
| MCP 通知 | `notifications produce no response` | 空行/非 JSON/无 id 均静默 |
| 参数校验 | `missing required arguments…` | `INVALID_ARGUMENT`，不触达桥 |

## 3. 真实服务验收（E2E）

```
A2A_E2E=1 A2A_SERVICE_URL=http://127.0.0.1:8787/ npm run test:e2e
ok 1 - bridge lists agents and runs a trivial task against the real service
# pass 1 / fail 0
```

该用例做三件事：`initialize` → `a2a_agents`（断言至少一个 agent 且有 name）→
`a2a_send("Reply with exactly: BRIDGE_E2E")` 并断言 artifact 含 `BRIDGE_E2E`。

## 4. 回归记录

| 发现 | 修复 |
|---|---|
| 超时判定在 sleep 之后仍多发一次 `GetTask` | `waitFor` 睡醒后立即重判截止时间 |
| `waitSeconds` 被强制下限 5s，短探测无法表达 | 改为最小 100ms，允许小数 |
| `createMcpServer` 早期版本误用 `this.dispatch` | 改为直接调用 `dispatchTool`，删除类型断言 |

## 5. 未覆盖 / 已知限制

- **登录卡完整闭环**（扫码 → 自动继续）依赖真实账号态，未纳入自动化；`needsLogin` 只做结构断言
- **并发**：桥无状态，但服务端 `maxSessions` 可能为 1，并发任务会排队；仅通过超时找回兜底
- **代理**：`node:http` 不读 `HTTP_PROXY`，若服务在代理后面需自行加转发（v1 不实现）