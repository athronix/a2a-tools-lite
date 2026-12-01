# 部署指南

## 前提

- Node ≥ 20
- 已有可用的 A2A 服务（例如 `workbuddy-a2a`，`GET /healthz` 正常）

## 构建

```bash
git clone https://github.com/athronix/a2a-tools-lite.git
cd a2a-tools-lite
npm ci || npm install
npm run build        # 产出 dist/
npm test             # 25 个单测
```

## 注册到宿主

编辑 `~/.workbuddy/mcp.json`（保留已有 server），加入：

```jsonc
"a2a-tools-lite": {
  "type": "stdio",
  "command": "node",
  "args": ["<绝对路径>/a2a-tools-lite/dist/index.js"],
  "env": { "A2A_SERVICE_URL": "http://127.0.0.1:8787/" },
  "timeout": 600000
}
```

然后让宿主加载：WorkBuddy → 连接器管理页 → 右上角自定义连接器 → 对 `a2a-tools-lite` 点"信任"；
列表里没有则重启 WorkBuddy。

## 自检（不依赖宿主）

```bash
printf '%s\n' \
 '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{}}}' \
 '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' \
| node dist/index.js
```

期望：第一行 `serverInfo.name = a2a-tools-lite`；第二行列出 5 个工具。

## 排障

| 现象 | 排查 |
|---|---|
| `UNAUTHORIZED` | `workbuddy-a2a token` 与服务端比对；或设置 `A2A_SERVICE_TOKEN` |
| `TRANSPORT` | 服务是否在跑：`curl $A2A_SERVICE_URL/healthz` |
| 一直等到超时 | 任务可能停在工具授权：看返回的 `needsToolApproval`，用 `a2a_answer` 回 `optionId` |
| 宿主看不到工具 | 未信任 / 未重启；`A2A_BRIDGE_DEBUG=1` 看 stderr |
