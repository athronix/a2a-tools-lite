# 已完成变更

## CL-001 · v1.0.0 首个版本（2026-11-28）

**类型**：新项目（场景 A）
**范围**：把 `workbuddy-a2a-service/mcp/a2a-tools-lite.mjs` 原型抽为独立 TS 项目

### 变更内容

| 文件 | 动作 | 说明 |
|---|---|---|
| `src/domain/task.ts` | 新增 | 状态机、等待态语义化、v1/v0.3 解析（纯函数） |
| `src/domain/ports.ts` | 新增 | `A2AClient` 端口、`BridgeError` |
| `src/application/bridge.ts` | 新增 | 5 用例 + 超时按 messageId 找回 |
| `src/infrastructure/config.ts` | 新增 | 环境变量 + 服务配置 token（不落 MCP 配置） |
| `src/infrastructure/json-rpc-client.ts` | 新增 | `node:http`，`timeout: 0` |
| `src/interface/tools.ts` | 新增 | 5 工具 schema |
| `src/interface/mcp-server.ts` | 新增 | stdio JSON-RPC 适配 |
| `src/index.ts` | 新增 | 入口 |
| `test/**` | 新增 | 25 单测 + 1 集成 |
| `docs/**` | 新增 | 8 份文档 |
| `README.md` / `CHANGELOG.md` / `LICENSE` | 新增 | 项目入口与许可 |

### 相对原型的修正

1. 超时判定顺序：睡醒后立即重判，不再多发一次 `GetTask`
2. `waitSeconds` 下限从 5s 改为 100ms 并允许小数（便于短探测）
3. 删除 `createMcpServer` 里误用的 `this.dispatch` 与类型断言

### 验证

- `npm run typecheck` 0 错误
- `npm test` 25/25
- `A2A_E2E=1 npm run test:e2e` 1/1（真实 A2A 服务，artifact 含 `BRIDGE_E2E`）
