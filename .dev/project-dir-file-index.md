# 目录与文件索引（v1.0.0）

```
a2a-mcp-bridge/
├── src/
│   ├── index.ts                      # 入口：config → client → bridge → stdio 循环
│   ├── domain/task.ts                # 任务状态机、等待态语义化、v1/v0.3 解析
│   ├── domain/ports.ts               # A2AClient 端口、BridgeError
│   ├── application/bridge.ts         # 5 个用例 + 超时找回
│   ├── infrastructure/config.ts      # 环境变量 / 服务配置 token
│   ├── infrastructure/json-rpc-client.ts  # node:http 传输（无 socket 超时）
│   ├── interface/tools.ts            # 工具清单 + JSON Schema
│   └── interface/mcp-server.ts       # MCP stdio 适配 + 工具分发
├── test/
│   ├── unit/task.test.mjs            # 7 例
│   ├── unit/bridge.test.mjs          # 12 例
│   ├── unit/mcp-server.test.mjs      # 7 例
│   └── integration/live.test.mjs     # 1 例（A2A_E2E=1）
├── docs/                             # 8 份文档，见 docs-index.md
├── .dev/                             # 本目录
├── package.json / tsconfig.json
├── README.md / CHANGELOG.md / LICENSE
```

## 关键文件说明

| 文件 | 修改时的注意点 |
|---|---|
| `src/domain/task.ts` | 纯函数，禁止引入 I/O；改结构需同步 `docs/INTERFACE-DEFINITION-tools.md` |
| `src/application/bridge.ts` | 不得 import infrastructure；新分支必须补 fake client 用例 |
| `src/infrastructure/json-rpc-client.ts` | 保持 `timeout: 0`（见 TECHNICAL-SOLUTION D1） |
| `src/interface/mcp-server.ts` | 协议面只暴露 initialize/tools/list/tools/call |
