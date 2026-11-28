# 文档索引（v1.0.0）

| 文档 | 类型 | 版本 | 说明 |
|---|---|---|---|
| `docs/REQUIREMENT-v1.md` | 需求 | v1 | 背景、范围、功能/非功能需求、术语 |
| `docs/TECHNICAL-SOLUTION-v1.md` | 技术方案 | v1 | 分层、端口适配、5 个关键决策（D1-D5）、状态机、错误分类 |
| `docs/ARCHITECTURE.md` | 架构 | v1 | 依赖方向、a2a_send 时序、设计取舍 |
| `docs/INTERFACE-DEFINITION-tools.md` | 接口 | v1 | 5 个工具入参/出参/错误码 |
| `docs/TEST-PLAN-v1.md` | 测试 | v1 | 分层策略 + 27 个用例清单 |
| `docs/TEST-REPORT-v1.md` | 测试 | v1 | 27/27 通过、覆盖分支、回归记录、限制 |
| `docs/USER-GUIDE.md` | 配套 | v1 | 三个场景、等待态处理、常见问题 |
| `docs/DEPLOYMENT-GUIDE.md` | 配套 | v1 | 构建、注册、自检、排障 |
| `README.md` | 入口 | v1 | 简介、安装、注册、工具表、已知坑 |
| `CHANGELOG.md` | 变更 | v1.0.0 | 首个版本 |

## 变更规则

- 需求变更 → 先改 `REQUIREMENT`，再改 `TECHNICAL-SOLUTION`，最后动代码
- 工具契约变更 → `INTERFACE-DEFINITION-tools.md` 与 `src/interface/tools.ts` 同一次提交
- 每次提交同步本索引与 `project-dev-status.md`
