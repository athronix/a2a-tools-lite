# 架构

## 分层与依赖方向

```
src/
├── domain/          纯逻辑，无 I/O
│   ├── task.ts      任务状态机、等待态语义化、v1/v0.3 解析
│   └── ports.ts     A2AClient 端口 + BridgeError
├── application/
│   └── bridge.ts    5 个用例：listAgents / sendTask / pollTask / answer / cancel
├── infrastructure/
│   ├── config.ts    环境变量 + 服务配置里的 token
│   └── json-rpc-client.ts   node:http 传输（无 socket 超时）
└── interface/
    ├── tools.ts     工具清单与 JSON Schema
    └── mcp-server.ts  stdio JSON-RPC 适配（initialize / tools/list / tools/call）
```

依赖只向下：`interface → application → domain`，`infrastructure` 实现 `domain` 的端口。
`domain/` 不 import 任何其它层，因此可在毫秒级单测覆盖全部分支。

## 请求时序（a2a_send）

```
client          mcp-server        bridge            json-rpc-client        A2A 服务
  │ tools/call ──▶ │
  │                │ sendTask ──▶ │
  │                │             │ SendMessage ──▶ │ POST /  ───────────▶ │
  │                │             │                 │                     │ (同步执行)
  │                │             │ ◀── task ───────│ ◀────────────────── │
  │                │             │ 终态? 是→返回 / 否→轮询 GetTask
  │ ◀── text ─────│ ◀── summary │
```

超时分支：`SendMessage` 无响应 → `GET /a2a/tasks` 按 `messageId` 匹配 `history[]` → 命中则继续轮询。

## 状态语义

| 状态 | 桥的行为 |
|---|---|
| `working` / `submitted` | 轮询直到终态或截止 |
| `completed` | 立即返回，`artifact` 携带正文 |
| `failed` / `canceled` / `rejected` | 立即返回，调用方据 `text` 判断原因 |
| `input-required` / `auth-required` | 立即返回，并附 `needsLogin` 或 `needsToolApproval` |

## 设计取舍

- **不引入 MCP SDK**：只用三个方法，手写换行分隔 JSON-RPC 即可；换来"零依赖、单文件可指"。
- **不缓存任务**：桥无状态，`taskId` 就是句柄；服务端持有真实状态。
- **不在桥里做重试**：超时/失败的语义交给调用方，避免隐藏行为。
