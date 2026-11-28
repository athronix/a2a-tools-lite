# 技术方案：a2a-mcp-bridge v1.0.0

## 1. 分层（DDD 四层，单向依赖）

```
interface/           ← MCP 协议适配（stdio、工具清单、参数校验、结果渲染）
   ↓
application/         ← 用例：ListAgents / SendTask / PollTask / AnswerTask / CancelTask
   ↓
domain/              ← 纯逻辑：任务状态机、终态判定、等待态语义化、错误分类
   ↑
infrastructure/      ← JSON-RPC 传输（node:http）、配置与令牌解析
```

`domain/` 不 import 任何其它层；`application/` 只依赖 `domain/` 与注入的 port 接口。

## 2. 端口与适配器

| Port（domain 定义） | Adapter（infrastructure 实现） |
|---|---|
| `A2AClient`：`call(method, params, timeoutMs)` / `listTasks()` | `JsonRpcClient`（node:http，无 socket 超时） |
| `TokenSource`：`get()` | `ConfigTokenSource`（env → `~/.workbuddy-a2a/config.json`） |

## 3. 关键设计决策

### D1 传输用 `node:http` 而不是 `fetch`

`SendMessage` 是**同步**语义：HTTP 响应在任务结束（或进入等待态）时才返回。真实任务可达数分钟。
Node 内置 `fetch`（undici）默认 `headersTimeout = 300s`，实测在 5m06s 抛 `fetch failed`。
`http.request` 默认无此限制，可显式 `timeout: 0`。

### D2 超时不是失败：按 `messageId` 找回任务

服务端 `maxSessions` 通常为 1，请求会排队。若客户端等待预算用尽，任务其实仍在跑。因此：

1. 发送时带唯一 `messageId`
2. 超时后 `GET /a2a/tasks`，在 `history[]` 里匹配该 `messageId`
3. 命中则继续轮询该 `taskId`，结果标记 `recoveredAfterTimeout: true`

### D3 等待态语义化（domain 纯函数）

A2A 的 `input-required` 有三种成因，桥必须区分，否则调用方无从处理：

| data part 特征 | 输出 |
|---|---|
| `toolName` + `options[]` | `needsToolApproval{toolName, toolCallId, command, options[]}` |
| `type === 'approval-request'` | `needsLogin{approvalId, authUrl, expiresAt}` |
| 其它/缺失 | 仅透出 `text` |

### D4 v1/v0.3 双方言兼容

A2A v1（proto-JSON）的 part **没有 `kind` 字段**，只有 `text`；v0.3 才有 `kind: 'text'|'data'`。
解析时以「字段是否存在」判断，不以 `kind` 判断——否则 v1 的正文全部丢失（实测过的坑）。

### D5 令牌与代理

- 令牌：`A2A_SERVICE_TOKEN` → `~/.workbuddy-a2a/config.json` 的 `token`；MCP 配置不写密钥
- 代理：`http.request` 不读 `HTTP_PROXY`，天然绕过；若需代理，显式设置（v1 不实现）

## 4. 状态机

```
submitted ──▶ working ──▶ completed
                    ├──▶ failed
                    ├──▶ canceled
                    └──▶ input-required / auth-required   （等待人/调用方）
```

终态集合 = `{completed, failed, canceled, rejected}`；等待态集合 = `{input-required, auth-required}`。
`a2a_send` 在等待态**立即返回**（附带处理指引），不继续空转。

## 5. 错误分类

| code | 触发 | 处理 |
|---|---|---|
| `UNAUTHORIZED` | 服务端 401 | 提示用 `workbuddy-a2a token` 比对 |
| `TIMEOUT` | 等待预算用尽 | 尝试按 messageId 找回；找不回则返回 messageId |
| `TRANSPORT` | 连接失败/对端断开 | 原样返回（含 `ECONNREFUSED` 等） |
| `RPC` | 服务端返回 `error` | 透出 `code`/`message` |

## 6. 测试策略

| 层 | 方式 |
|---|---|
| `domain` | 纯函数单测：终态、等待态语义化、v1/v0.3 解析、截断 |
| `application` | 注入 fake `A2AClient`：正常流、等待态、超时找回、RPC 错误 |
| `interface` | 进程内 stdio 往返：`initialize` / `tools/list` / `tools/call` |
| 集成 | 对真实 `workbuddy-a2a` 服务跑一次只读任务（默认跳过，`A2A_E2E=1` 开启） |