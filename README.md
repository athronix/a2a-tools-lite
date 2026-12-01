# a2a-tools-lite

把任意 **A2A agent** 暴露成 **MCP 工具**，用于宿主（如 WorkBuddy）的原生 A2A 通道被账号类型门控挡住时，
仍能在对话里让远程 agent 干活。

- 零运行时依赖（只用 Node 内置模块）
- 不改宿主安装目录、不改账号数据、不伪造会话
- 令牌从 A2A 服务自己的配置读取，不写进 MCP 配置

## 为什么需要它

WorkBuddy 桌面端的原生 A2A 出站要求 `accessToken && enterpriseId`（企业/企微托管账号）。
个人账号永远拿不到 `enterpriseId`，桌面端会直接把 `CODEBUDDY_A2A_OUTBOUND_ENABLED` 置 0、
清空发现 URL。`a2a-tools-lite` 用 MCP 达到同等效果：一份用户级配置 + 一次"信任"点击。

| | 原生 A2A | 本桥 |
|---|---|---|
| 账号要求 | 企业 / 企微托管 | 无 |
| 侵入性 | 需 hosts + 用户环境变量 | 仅一条 MCP 配置 |
| 交互 | 对话里委派 agent | 模型调用 `a2a_*` 工具 |

## 安装

```bash
git clone https://github.com/athronix/a2a-tools-lite.git
cd a2a-tools-lite
npm install && npm run build
```

## 注册到 MCP 宿主

在宿主 MCP 配置（WorkBuddy 为 `~/.workbuddy/mcp.json`）里加：

```jsonc
{
  "mcpServers": {
    "a2a-tools-lite": {
      "type": "stdio",
      "command": "node",
      "args": ["<绝对路径>/a2a-tools-lite/dist/index.js"],
      "env": {
        "A2A_SERVICE_URL": "http://127.0.0.1:8787/",
        "A2A_DEADLINE_MS": "600000"
      },
      "timeout": 600000
    }
  }
}
```

令牌默认从 `~/.workbuddy-a2a/config.json` 的 `token` 读取；也可用 `A2A_SERVICE_TOKEN` 覆盖。
生效需要宿主加载新 MCP server（WorkBuddy：连接器管理页信任，或重启）。

## 工具

| 工具 | 作用 |
|---|---|
| `a2a_agents` | 列远程 agent 卡片（`GET /agents`） |
| `a2a_send` | 委派任务并等待结果 → `{taskId, state, text, artifact}` |
| `a2a_task` | 轮询任务状态 |
| `a2a_answer` | 回工具授权（`optionId`）或拒绝登录卡（`approved:false`） |
| `a2a_cancel` | 取消任务 |

等待态会语义化：`needsToolApproval{toolName, command, options[]}` 或 `needsLogin{authUrl, expiresAt}`。

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `A2A_SERVICE_URL` | `http://127.0.0.1:8787/` | A2A 服务地址 |
| `A2A_SERVICE_TOKEN` | 空（读配置文件） | bearer |
| `A2A_SERVICE_CONFIG` | `~/.workbuddy-a2a/config.json` | 读 token 的文件 |
| `A2A_DEADLINE_MS` | `600000` | 单次调用等待上限 |
| `A2A_POLL_MS` | `2000` | 轮询间隔 |
| `A2A_BRIDGE_DEBUG` | — | `1` 时往 stderr 打印端点信息 |

## 两个已知坑（已在实现里规避）

1. **不要用 `fetch()` 做长请求**：`SendMessage` 是同步的，Node 内置 fetch（undici）默认
   `headersTimeout=300s`，真实任务在 5m06s 必定 `fetch failed`。本项目用 `node:http` 且 `timeout: 0`。
2. **单会话排队**：服务端 `maxSessions` 常为 1，等待预算用尽时任务其实还在跑。
   桥会用 `messageId` 去 `GET /a2a/tasks` 找回任务继续等待（结果标记 `recoveredAfterTimeout`）。

## 开发

```bash
npm run typecheck          # tsc --noEmit
npm run build && npm test  # 25 个单测
A2A_E2E=1 npm run test:e2e # 对真实服务跑一次（需服务在线）
```

## 文档

- [需求](docs/REQUIREMENT-v1.md) · [技术方案](docs/TECHNICAL-SOLUTION-v1.md) · [架构](docs/ARCHITECTURE.md)
- [工具接口](docs/INTERFACE-DEFINITION-tools.md) · [测试计划](docs/TEST-PLAN-v1.md) · [测试报告](docs/TEST-REPORT-v1.md)
- [使用指南](docs/USER-GUIDE.md) · [部署](docs/DEPLOYMENT-GUIDE.md)
- 项目状态与索引：`.dev/`

## License

MIT