# .dev — 项目开发说明

本项目按 DDD-Skill（文档驱动开发）管理：文档先于代码，索引反映真实状态，变更原子提交。

## 六个索引文件

| 文件 | 用途 |
|---|---|
| `project-dir-file-index.md` | 目录结构与关键文件 |
| `docs-index.md` | 文档清单与版本 |
| `project-dev-status.md` | 当前进展与已验证项 |
| `changed-log.md` | 已完成的原子变更 |
| `changing-log.md` | 进行中的变更（完成后迁入 changed-log） |
| `README.md` | 本文件（仅项目信息变更时更新） |

## 命令

```bash
npm run typecheck   # tsc --noEmit
npm run build       # dist/
npm test            # 25 单测
A2A_E2E=1 npm run test:e2e   # 需真实 A2A 服务
```
