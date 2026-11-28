# 使用指南

## 1. 它能做什么

让对话里的 agent 直接驱动一个远程 A2A agent：

```
你：帮我看看这台 Windows 机器的磁盘情况
agent → a2a_send("只读磁盘用量分析…")
     ← { state: "TASK_STATE_COMPLETED", artifact: "| 分区 | 总容量 | …" }
```

## 2. 三个典型场景

### 2.1 只读查询（最常用）

```
a2a_send("列出 C: 根目录下前 5 个文件夹，一行一个")
```

返回 `artifact` 即结果正文。

### 2.2 长任务

任务可能要几分钟。两种写法：

```
a2a_send("全盘目录体积分析", waitSeconds: 600)   # 一次等到结束
a2a_send("…", waitSeconds: 30)                   # 先拿 taskId，再轮询
a2a_task(taskId)
```

若服务端排队导致发送超时，桥会自动按 `messageId` 找回任务，结果里带
`recoveredAfterTimeout: true`——这不代表失败。

### 2.3 需要人介入时

返回里会出现两种标记：

```jsonc
// 工具授权：agent 想执行命令/改文件，需要你点头
"needsToolApproval": {
  "toolName": "…", "command": "Get-ChildItem …",
  "options": [{ "optionId": "allow", "name": "允许一次" },
              { "optionId": "allow_always", "name": "本会话始终允许" }]
}

// 登录授权：远程机器账号态失效
"needsLogin": { "authUrl": "https://www.workbuddy.cn/login?…", "expiresAt": "…" }
```

处理：

- 工具授权 → `a2a_answer(taskId, optionId: "allow_always")`
- 登录 → 把 `authUrl` 给用户扫码；**不要重复发新任务**，原任务会自动继续
- 放弃 → `a2a_answer(taskId, approved: false)`（任务转 `canceled`）

## 3. 让远程机器免打断

如果远程 A2A 服务侧没有配置权限模式，每个工具调用都会停下来等授权。
在**服务端**配置一次即可（不是本桥的配置）：

```jsonc
// ~/.workbuddy-a2a/config.json
{ "permissionMode": "auto" }
```

## 4. 常见问题

**Q: 为什么不用宿主自带的 A2A 委派？**
A: 多数宿主的原生 A2A 出站要求企业账号（`enterpriseId`）。个人账号会被门控挡掉，
本桥用 MCP 达到同等能力。

**Q: 任务一直是 working，然后 timedOut？**
A: 服务端可能只允许一个会话，任务在排队。用 `a2a_task` 继续查，或调大 `waitSeconds`。

**Q: 返回 `UNAUTHORIZED`？**
A: 令牌与服务不匹配。在服务所在机器执行 `workbuddy-a2a token` 核对指纹。

**Q: 正文为空但状态是 completed？**
A: 正文在 `artifact` 里（服务端把回答放在 artifacts）。桥会同时给出 `text` 与 `artifact`。

## 5. 安全建议

- 桥默认读本机 A2A 服务的配置文件取令牌；**不要把 token 写进 MCP 配置**
- 远程任务是真实执行：先用只读任务验证链路，再放开写操作
- 生产环境谨慎使用 `bypassPermissions`，优先 `auto` 或精确 `allowedTools`