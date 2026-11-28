# 工具接口定义 v1

所有工具走 MCP `tools/call`，`arguments` 为对象。返回统一为
`{ content: [{ type: 'text', text: <JSON 字符串> }] }`；失败时额外 `isError: true`，
`text` 形如 `{"error": {"code": "...", "message": "..."}}`。

## a2a_agents

无参数。

返回：

```jsonc
{
  "count": 1,
  "agents": [
    { "name": "remote-windows-workbuddy", "description": "…", "version": "0.3.5",
      "url": "http://l-agent.workbuddy.cn:8787/", "skills": ["storage", "app", "system"] }
  ]
}
```

错误：`TRANSPORT`（`/agents` 不可达或返回非数组）。

## a2a_send

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `prompt` | string | ✓ | 任务内容 |
| `contextId` | string | | 复用 A2A 会话 |
| `waitSeconds` | number | | 等待上限（可含小数，最小 100ms），默认 `A2A_DEADLINE_MS/1000` |

返回 `TaskSummary`：

```jsonc
{
  "taskId": "…", "contextId": "…",
  "state": "TASK_STATE_COMPLETED",
  "text": "<status.message 的文本>",
  "artifact": "<artifacts 的文本>",
  "needsToolApproval": { "toolName": "…", "toolCallId": "…", "command": "…", "options": [{ "optionId": "allow", "name": "允许一次" }], "hint": "…" },
  "needsLogin": { "approvalId": "…", "authUrl": "https://…", "expiresAt": "2026-11-28T…", "hint": "…" },
  "recoveredAfterTimeout": true,
  "timedOut": true
}
```

`needsToolApproval` / `needsLogin` / `recoveredAfterTimeout` / `timedOut` 仅在相应条件出现。
状态为终态或等待态时立即返回，不再轮询。

## a2a_task

| 参数 | 类型 | 必填 |
|---|---|---|
| `taskId` | string | ✓ |

返回同 `TaskSummary`。错误：`RPC`（任务不存在时服务端返回 `-32001`）。

## a2a_answer

| 参数 | 类型 | 说明 |
|---|---|---|
| `taskId` | string | ✓ 必填 |
| `optionId` | string | 工具授权：`allow` / `allow_always` / `skip` / `reject` |
| `approved` | boolean | 登录卡：`false` = 拒绝并取消任务 |
| `approvalId` | string | 登录卡 id（可选） |

规则：有 `optionId` 时发送文本 part（服务端按选项名/序号解析）；否则发送
data part `{approvalId, approved}`。桥会先 `GetTask` 取 `contextId` 一并带上——
服务端要求 `taskId` 与 `contextId` 同时匹配才会把消息当作"对等待的应答"。

## a2a_cancel

| 参数 | 类型 | 必填 |
|---|---|---|
| `taskId` | string | ✓ |

返回取消后的 `TaskSummary`。

## 错误码

| code | 含义 | 调用方动作 |
|---|---|---|
| `INVALID_ARGUMENT` | 缺必填参数 | 修正参数 |
| `UNKNOWN_TOOL` | 工具名不存在 | 看 `tools/list` |
| `UNAUTHORIZED` | 服务端 401 | 核对 token（`workbuddy-a2a token`） |
| `TIMEOUT` | 等待预算用尽且未能找回任务 | 用返回里的 `messageId` 追查 |
| `TRANSPORT` | 连接失败/对端断开 | 检查服务是否在线 |
| `RPC` | 服务端 JSON-RPC 错误 | 看 `rpcCode` 与 `message` |
| `INTERNAL` | 未预期异常 | 报 issue，附 stderr |