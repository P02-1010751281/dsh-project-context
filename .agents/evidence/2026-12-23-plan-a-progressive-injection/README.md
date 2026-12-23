# 方案 A：注入按标题渐进披露 — 隔离验收（2026-12-23）

目标仓库：`/mnt/Data/Projects/dsh-project-context`（0.5.0）。本目录只保留测试标记文本与计数，不含真实私有记忆；未提交、未发布、未修改 desktop/web profile 或运行中宿主。

## 做了什么

- `src/project-memory/injection.ts`：`MEMORY_INJECTION` 只内联 `## Invariants`，`Pitfalls` 新增中英文指针；`CONTEXT_INJECTION` 只内联 `## Key points`，`Open tasks` 新增中英文指针；新增 `TASK_INJECTION`（内联 `Key points` + `Open tasks`），`buildTaskInjection` 使用它并把路径指向 `tasks/<slug>.md`。共享指针常量以展开方式复用，不修改共享对象。
- `test/context-injection.test.mjs`、`test/tasks.test.mjs`：新增/收紧用例（见 `CHANGELOG.md` 未发布段）。
- 文档：`README.md`、`docs/architecture.md`、`docs/retrieval-index-design.md` 的行号锚点。
- 构建产物：`lib/project-memory/injection.js`（sha256 `aa328cc886c027c4ece6300a4dc211ca50042a3821c7d56fbf996557aed490af`）。

## 离线校验

- 附件 `check.mjs`：原构建（0.5.0 blob `2d7925…`）退出 1（`FAULT_42` 断言失败）；新构建退出 0，输出 `PASS memory / project / bound task / paths / zh+en / custom`。
- `preview.py` 对原构建副本正/反向打补丁并核对原始 SHA-256：通过（`PASS reverse patch and original SHA-256`）。
- 注入量（本仓库真实记忆文档，trim 后 JS length）：`measurements.txt`——MEMORY.md 29133→22862（-6271），CONTEXT.md 1738→1359（-379），合计 30871→24221（-6650，-21.5%）。样本数值只用于对照，不作为通过阈值。
- 仓库门禁：`gates.txt`（typecheck/build/test 975/975/boundary 134/0/docs 140/0/labels 113/113/skill-style 0）。

## 隔离真实宿主测试

- 环境：`DSH_HOME=/tmp/planA-dsh`（复制 headless profile），`--patch /tmp/planA-probe/patch.yml` 插入仓库构建出的 `lib/project-context/index.js`、`lib/project-memory/index.js` 与探针插件；项目 `/tmp/planA-iso/project`。未修改磁盘上的 profile，未重启/改动真实 desktop 宿主。
- 探针在 `llm/stream` 捕获宿主组装的主请求 options（`messages` / `source.sections`）后返回 canned stream，**没有真正调用模型 provider**；因此验证的是宿主组装并注入的请求内容，不是网络投递。
- 普通会话：`RULE_42=1`、`FACT_42=1`；`FAULT_42`/`PROJECT_42`/`INDEX_42`/`TODO_42`/`SUMMARY_42` 均为 0；指针行 `## Pitfalls` 出现且路径指向 `MEMORY.md`，`## Open tasks` 路径指向 `CONTEXT.md`。`project-memory` 与 `project-context` 两个 provider 各出现一次，正文各注入一次。见 `normal-injected.txt`、`assertions.txt`。
- 绑定任务会话（`agent/created` 写入 `meta.task: demo`）：`## Project Task (demo)`；`FACT_42=1`、`TODO_42=1`、`RULE_42=1`；`SUMMARY_42`、`FAULT_42`、`PROJECT_42` 均为 0；指针 `## Summary` 指向 `tasks/demo.md`。见 `bound-task-injected.txt`、`assertions.txt`。
- 主子会话（探针让主会话在首轮发 `subagent` 工具调用，宿主创建子会话）：主会话 3 次请求与子会话 1 次请求中，`project-memory`/`project-context` 两个 provider 各出现 1 次，正文各注入 1 次（`PM=1`、`PC=1`、`RULE=1`、`FACT=1`、`FAULT=0`、`TODO=0`）；见 `subagent-assertions.txt`、`child-injected.txt`。
- 指针读取核对：`MEMORY.md` 含 `FAULT_42`/`PROJECT_42`/`INDEX_42`，`CONTEXT.md` 含 `SUMMARY_42`/`TODO_42`，`tasks/demo.md` 含 `SUMMARY_42`（`assertions.txt`）。

## 未验证项

- 未对真实 desktop/web profile 安装候选构建或重启宿主；用户约束要求这些动作另行确认。运行中的 desktop 宿主仍是旧构建。
- 未触发交接（handoff）子会话；隔离测试覆盖普通会话、绑定任务会话，以及 `subagent` 工具创建的子会话（主/子各注入一次）。
- 未做真实模型网络调用（canned stream）；重复注入只按请求 `source.sections` 与正文计数确认。
