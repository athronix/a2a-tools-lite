# 测试计划 v1

## 策略

| 层 | 目标 | 手段 |
|---|---|---|
| domain | 解析与状态语义 100% 分支覆盖 | 纯函数断言 |
| application | 用例的成功/等待/超时/错误四类路径 | 注入 fake `A2AClient` + 假时钟 |
| interface | MCP 协议契约 | 直接喂 JSON 行，断言响应结构 |
| 集成 | 真实服务可达性与端到端 | 子进程 + 真实 HTTP，默认跳过 |

## 用例清单

### domain/task
1. v1 part 无 `kind` 仍能取文本
2. v0.3 `kind:text` + `kind:data` 解析
3. 工具授权 data part → `needsToolApproval`
4. 普通追问不误判
5. 文本/产物独立截断
6. 空 part 忽略
7. 终态/等待态双方言

### application/bridge
1. 完成态立即返回
2. 等待态立即返回且不再轮询
3. 发送超时 → 按 messageId 找回
4. 超时不可找回 → 抛 `TIMEOUT` 含 messageId
5. 轮询直到终态
6. 截止时间返回 `timedOut`
7. RPC 错误透出 `rpcCode`
8. answer 文本载荷（带 taskId/contextId）
9. answer data 载荷（拒绝登录卡）
10. listAgents 归一化
11. listAgents 不可达报错

### interface/mcp-server
1. initialize 回显协议版本
2. 通知无响应（空行/非 JSON/无 id）
3. tools/list 五项且 schema 为 object
4. tools/call 正常渲染
5. 桥失败 → `isError`
6. 缺参 → `INVALID_ARGUMENT`
7. 未知工具 / 未知方法

### 集成
1. 真实服务：initialize + a2a_agents + a2a_send

## 环境

`npm run build && npm test`；集成需 `A2A_E2E=1` 且服务在线。
