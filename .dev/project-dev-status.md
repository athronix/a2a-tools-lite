# 项目开发状态

## 当前版本：1.0.0（2026-11-28）

| 阶段 | 状态 | 产出 |
|---|---|---|
| Phase 1 调研 | ✅ | 门控根因（宿主源码 `!!(accessToken && enterpriseId)`）+ 原 JS 原型实测 |
| Phase 2 设计 | ✅ | REQUIREMENT / TECHNICAL-SOLUTION / ARCHITECTURE / INTERFACE |
| Phase 3 实现 | ✅ | TS 四层 8 文件；JS 原型迁入并修正 |
| Phase 4 验证 | ✅ | 单测 25/25、集成 1/1、typecheck 0 错误 |
| Phase 5 迭代 | ✅ | 修 3 处（超时判定顺序、waitSeconds 下限、dispatch 误用 this） |
| Phase 6 配套 | ✅ | USER-GUIDE / DEPLOYMENT-GUIDE / README |
| Phase 7 交付 | ✅ | v1.0.0 发布 |

## 已验证能力

- [x] MCP 握手：`initialize` / `tools/list` / `tools/call` / 通知静默
- [x] 发现：`a2a_agents` 归一化卡片与 skills
- [x] 委派：`a2a_send` 完成态、等待态、超时找回
- [x] 应答：`a2a_answer` 的文本（工具授权）与 data（登录拒绝）两种载荷
- [x] 真实服务 E2E：`BRIDGE_E2E` 断言通过

## 下一步（Backlog）

| 优先级 | 项 | 说明 |
|---|---|---|
| P2 | 代理支持 | `node:http` 不读 `HTTP_PROXY`；如需经代理访问远端服务，需显式实现 |
| P2 | 流式进度 | 服务端无真流式；可用 `a2a_task` 轮询在宿主侧模拟进度 |
| P3 | 多服务注册 | 一个桥绑定一个服务；多服务可起多个实例（不同 `A2A_SERVICE_URL`） |
