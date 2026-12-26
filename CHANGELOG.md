# 更新日志

本仓库以 **`v0.1.0`** 作为首个发布（`package.json` 为 `0.1.0`）。更早的 `v0.1.0`/`v0.2.0`
标签因对应提交上的代码有误，已在本地与远端一并删除并作废。

- **未发布**：`v0.5.0` 之后的变更按时间倒序写在本文件里；发版时整段搬进 `docs/changelog/v<version>.md`，
  本文件重新开一个空小节。
- **已发布**：每个版本一份 `docs/changelog/v<version>.md`，本文件末尾的「版本目录」是唯一索引。
- 标注「修复」的条目都伴随一条**变异校验过**的回归测试（把修复改回原样，测试必须失败）。

## 未发布（`v0.5.0` 之后）

**按项目停用自动交接的标记文件（2026-12-26）**

- 新增：`<项目>/.agents/memory/handoff-disabled` 文件**存在**即只对该项目停用自动交接——`resolveHandoffGate`（`src/project-handoff/gate.ts`）对带标记的项目直接返回 `undefined`，因此 `turn/end` 不触发交接、`step/start` 不记录越线、压力行不注入（`start.ts` 的 prompt provider 也按标记返回空串，已冻结的越线在标记出现后被静音）；手动 `/handoff` 与 `/handoff now` 不走 gate，照旧可用；`/handoff status` 多一行点名该文件。判据在 `src/project-handoff/optout.ts`（`handoffOptedOut` 经 `getProjectRootSync` 按项目根解析，子目录里的会话同样命中）。用途：profile 级 `handoffEnabled` 只能全关，而某个工作区（如 DS Bot 的会话工作区）已有自己的交接机制、其他项目仍要自动交接。
- 用例：`a project with the opt-out marker starts no automatic handoff; the same project without it does`、`an opted-out project gets no pressure line, while the same project without it does`、`a marker that appears after a crossing silences the pressure line, and removing it restores the line`、`the marker is resolved through the project root, so a subdirectory session obeys the same project`、`/handoff status names the opt-out marker; the same project without it does not`、`manual /handoff now still works in an opted-out project`（`test/handoff-project-optout.test.mjs`）。
- 变异校验（3 个；每个先 `pnpm build` 确认标记进入 `lib/`，再从 `/home/user/.dsh/bot/workspace/tmp/optout-backup` 的 `sha256sum -c` 还原并重建）：① 去掉 `gate.ts` 的 `handoffOptedOut` 守卫 → 前两条用例红；② 去掉 prompt provider 的守卫 → `a marker that appears after a crossing silences the pressure line…` 红；③ 去掉 status 回执行 → `/handoff status names the opt-out marker…` 红。
- 门禁：typecheck 0、build 0（`lib/client.js` 84766 B）、test 981/981、boundary 135 源文件 0 失败、docs 140 项 0 失败。

**方案 A：注入按标题渐进披露（2026-12-23）**

- 渲染：`MEMORY_INJECTION`（`src/project-memory/injection.ts`）只内联 `## Invariants`，`## Pitfalls` 新增中英文指针（`Project` / `Index` 沿用已有指针）；`CONTEXT_INJECTION` 只内联 `## Key points`，`## Open tasks` 新增中英文指针（`## Summary` 沿用已有指针）；新增 `TASK_INJECTION` 作为任务文档基线（内联 `## Key points` + `## Open tasks`），`buildTaskInjection` 改用该基线并把路径指向 `tasks/<slug>.md`。`renderProgressiveBody` 仍按 `pointers` 决定隐藏正文，未知标题原样内联，文档备注、前置内容、绝对路径与 read-first 句保留；存储上限、日志、索引、归档、检索、整理与交接机制不变。
- 用例：`the memory spec keeps only Invariants and points at Pitfalls`、`the project context points at Summary and Open tasks while a task keeps Open tasks`；`a task document is injected through its own path, and the list carries no bodies` 同步断言任务内联 `Open tasks` 且只隐藏 `Summary`。
- 验收：`pnpm typecheck`、`pnpm build`、`pnpm test`（975/975）、`pnpm boundary:check`、`pnpm docs:check`、`pnpm check:memory-labels`、`pnpm check:skill-style` 均通过；附件 `check.mjs` 对构建产物 PASS；隔离 headless 宿主的新会话实测见 `.agents/evidence/2026-12-23-plan-a-progressive-injection/`。

**修复：交接子会话在父会话的 agent preset 已被卸载时回退到无 preset（2026-12-22）**

- 修复：`createChildSession`（`src/project-handoff/child.ts`）把父会话 `Session.header.agentPreset` 原样传给 `controller.create`；会话头会保留已卸载插件留下的 preset 名（如 `ops-ptc`），注册表拒绝未知 preset，导致每次自动交接都在 `createChildSession` 失败（`errors.log` 多次 `Unknown agent preset: ops-ptc`）。现仅在创建失败且错误为 `unknown agent preset` 时删除 `agentPreset` 重试一次并写 `warn`，其他创建错误照旧抛出。
- 用例：`a handoff whose stored agent preset is no longer installed falls back to no preset`。
- 变异校验（1 个）：把重试条件取反 → 该用例红；从 `/tmp/presetfix-backup` 的 `sha256sum -c` 还原并 `pnpm build` 后转绿。
- 门禁：typecheck 0、build 0（`lib/client.js` 84766 B）、test 973/973、boundary 134 源文件 0 失败、docs 139 项 0 失败、labels 113/113、skill-style 0。

**Batch AD6 补丁：record_memory 的 section 按标题大小写归一（2026-12-22）**

- 修复：`draftsFromOpsToolArgs`（`src/project-memory/ops-tool.ts`）在工具输入边界把已知段落名按大小写无关解析为规范 key（`"Pitfalls"` → `pitfalls`）；未知名字保留原拼写，仍由批校验器以 `unknown-section` 拒绝并点出所发名字。来源：2026-12-22T02:49:16Z 一次 pass 因模型把 section 写成 `"Pitfalls"` 整批失败（`errors.log`）。
- 用例：`a section named by its heading case resolves to the section key at the tool boundary`。
- 变异校验（1 个）：把归一改成精确比较（禁用大小写无关匹配）→ 该用例红，经 `pnpm build` 确认标记进入 `lib/project-memory/ops-tool.js`，再从 `/tmp/secfix-backup` 的 `sha256sum -c` 还原。
- 门禁：typecheck 0、build 0（`lib/client.js` 84766 B）、test 972/972、boundary 134 源文件 0 失败、docs 139 项 0 失败、labels 169/169、skill-style 0。

**Batch AD6：记忆指针块说明已降级条目在档案（2026-12-22）**

- 提示：`MEMORY_INJECTION`（`src/project-memory/injection.ts`）的标题改为「其余小节的核心条目在 `{path}`；已降级条目在档案 `MEMORY.archive.md`：」，read-first 句改为「对应文件（核心或档案）」，英文同步。Project/Index 整段被 demote 后，指针块不再把读者送到只有空标题的 `MEMORY.md`。
- 用例：`the memory pointer block names the archive view for demoted entries`、`the memory read-first sentence covers both the core and the archive`。
- 变异校验（2 个；每次 `pnpm build` 后确认标记进入 `lib/project-memory/injection.js`，再从 `/tmp/ptrfix-backup` 的 `sha256sum -c` 还原）：① 标题两语言改回旧文案 → 打红第一条用例；② read-first 句改回旧文案 → 打红第二条。
- 门禁：typecheck 0、build 0（`lib/client.js` 84766 B）、test 971/971、boundary 134 源文件 0 失败、docs 139 项 0 失败、labels 169/169、skill-style 0。

**Batch AD5：操作日志回复的输出预算只算它真正重吐的内容（2026-12-16）**

- 输出预算门：新增 `fitConsolidationInput`（`src/project-memory/consolidate.ts`）作为这道门的唯一入口。文本回复仍按两份文档整篇计费（`fitMemoryInput`，行为不变）；操作日志回复只按上下文文档加 `OPS_REPLY_ALLOWANCE_TOKENS`（`MAX_OPS_PER_BATCH` × 64 字符 / 4）计费——这类回复只吐 ops 与 context，从不重吐记忆文档。旧口径把整篇记忆也按重吐计费，于是 49,152 的输出预算在模型调用前拒掉每一次 pass（`errors.log` 15:55 与 17:06 两次 `cannot hold both stored documents`，藏 462 字符记忆 + 22 字符上下文），而死锁正在于「唯一能缩小文档的 pass 被文档太大挡住」。
- 拒绝措辞随形态：操作日志形态的拒绝行说 `the stored context and the operation-batch allowance`，文本形态仍是 `both stored documents`，既有回执与错误行判据不变。
- 可观测性：`recordWithOps`（`src/project-memory/record.ts`）的 archive-basis 拒绝行现在印两侧形状（`shown to the pass: N entries / M characters; the journal now folds to …`）。旧措辞让「pass 自己的基线陈旧」与「渲染不确定」共用一句话，16:10 与 17:17 两次拒绝都因此无法归因。
- 用例：`an operation-log reply is budgeted for what it re-emits, not for the memory it reads`、`an operation-log pass reaches the model instead of being refused over a document it never re-emits`，以及 `a pass refuses a reply built on an archive view that changed under it` 追加的形状断言。
- 变异校验（3 个；每个都先 `npx tsc` 编译确认标记进入 `lib/`，再从 `/tmp/ad5-backup` 按 `sha256sum` 还原）：① 调用点改传 `false`（把 ops pass 当文本 pass 计费）→ 打红第二条用例；② ops 分支仍把记忆文档算进内容 → 打红第一条；③ 拒绝行去掉两侧形状 → 打红第三条。
- 实测：本仓 47,043 字符记忆 + 3,736 字符上下文的同一对文档，文本口径报 `clipped true`，ops 口径报 `clipped false`；修复前该 pass 在同一份库上连续两次被拒。
- 门禁：typecheck 0、build 0（`lib/client.js` 84766 B）、test 969/969、boundary 134 源文件 0 失败、docs 138 项 0 失败、labels 175/175、skill-style 0。

**Batch AD4 迁移补丁：重号条目 id 的重铸与拒绝措辞（2026-12-16）**

- 迁移：`stampEntryIds`（`src/project-memory/retirement.ts`）改为在同一文档内按出现顺序保留首个 stamp、把重复的那条按其正文重新铸造。三位 hex 只有 4096 个，250 条左右就会撞出真实的三对（本仓是 `eaf`、`6f0`、`228`）；旧实现把已有 stamp 原样保留，于是带重号的 legacy 文档一旦开 `memoryOpLog` 就永远写不进去——回复必然重复 id，`opsFromDocument` 每次都拒，写端停摆且没有修复路径。现在重号在解析与写入两侧都消失，首个 id 的身份与首次见日期不变。
- 归因：`opsFromDocument` 的重号拒绝改为按视图命名。同一视图内重复报 `entry id <id> is carried by more than one entry in the <tier> view`，只有真的跨视图才保留 `… appears in both the core and the archive view`；旧措辞把同视图重号说成跨视图冲突，把排查引向不存在的档案交互。
- 用例：`a document carrying one id twice keeps the first and re-mints the later entry`、`a duplicate id is refused by the view it repeats in, not as a cross-view clash`。
- 变异校验（2 个；都先 `pnpm build` 编译，再经 `sha256sum` 从 `/tmp/src-dupfix` 还原）：① 恢复「已有 stamp 原样保留」→ 打红第一条用例；② 把重号措辞改回跨视图 → 打红第二条用例。
- 实测：本仓 251 条、63,746 字符的 legacy 库带上述三对重号，开 `memoryOpLog` 后首笔批次被 `invalid-entry` 拒绝（`errors.log` `06:16:41`）；经插件自身的 `recordMemoryDocument` + `withMemoryLock` 把后出现的三条重铸为 `592`/`f12`/`796`（正文零变化、251 条、63,746 字符、渲染 0 丢失），journal 随即轮转为单条 `replace`。证据 `.agents/evidence/2026-12-16-ad4-dup-id-migration/repair.mjs`。
- 门禁：typecheck 0、build 0（`lib/client.js` 84766 B）、test 967/967、boundary 0、docs 0、labels 251/251、skill-style 0。

**Batch AD4 残余收口：档案视图基线与 tier C 的层信息（2026-12-16）**

- 写路径：`recordMemoryDocument` 新增 `archiveBasis`；`recordWithOps` 发现档案视图与 pass 读到的不一致时拒绝整个写入，与核心 `basisKey` 同语义同口径，避免把并发写入的档案条目回退成这一 pass 偶然看到的旧文本。`consolidate.ts` 在物化基线处渲染该视图并随结果携带，`update.ts` 透传。
- tier C：文本回退的重试只带核心文档，`consolidate.ts` 把首次回复的 `archiveSections`/`archiveBaseIds`/`opsRemoved` 作为 `tierCarry` 保留，降级因此仍记为 `demote` 而不是被写路径的差异当成 `retire`；`opsRemoved` 同时让回填闸不再把降级条目拉回核心。
- 用例：`a pass refuses a reply built on an archive view that changed under it`、`a demote survives the tier-C text retry instead of turning into a retire`、`the first operation batch on a legacy journal is refused while its core exceeds coreChars`（开 `memoryOpLog` 的前置条件）。
- 变异校验（3 个；每个都先 `pnpm build` 编译、确认标记进入 `lib/`、打红具名用例，再经 `sha256sum -c` 从 `/tmp/src-ad4r` 还原）：① 档案比较恒等（从不拒绝）；② 丢掉 `tierCarry` 的合并；③ 批次校验用 legacy 上限而不是 `coreChars`。
- 文档：`docs/batch-ad-memory-mechanism-spec.md` §9.9 记录打开 `memoryOpLog` 的前置、两步序列与回滚口径。

**Batch AD4：核心/档案的提示词规则、升降级操作与回执（2026-12-16）**

- 整理提示词：`src/project-memory/prompt.ts` 新增 `CORE_ARCHIVE_RULE`（核心每轮注入、只放无条件成立的规则与身份，档案按需检索、放流程与细节）与 `archiveDigestRule` / `archiveDigestBlock`（`<archive-index>` 块列段、id、标题，上限 100 条 / 6000 字符，超出点名省略条数）；`MEMORY_OP_LOG_SURVIVAL_CAPTION` 说明降级不是丢失，核心到 cap 时用 `demote` 而不是 `retire`。`src/project-memory/consolidate.ts` 在 v1 操作日志下把 archive 摘要注入整理提示，并给物化基线带上档案条目，使模型能按 id promote/demote。
- 工具形状：`RECORD_MEMORY_OPS_TOOL` 的 ops 增加 `promote`、`demote` 数组（required 六组），`add` 增加必填 `tier`（core/archive）；`draftsFromOpsToolArgs` 解析它们；`MemoryOpDraft` 增加 promote/demote；`materializeDraftOps` 的基线扩展为 `{core, archive, taken}`，输出 `archiveSections` 与 `archiveBaseIds`，`removed` 只记离开核心视图的 id（含 demote），降级不再被回归报告当成丢条。
- 写路径：`opsFromDocument` 接受可选目标 archive 视图与 `archiveBase`：档案条目进入核心文档→`promote`，核心条目进入目标档案视图→`demote`，档案正文变化→`replace`，新档案条目→`add tier:"archive"`，本 pass 见过的旧档案条目缺席→`retire`（未见过的并发新档案条目不删）；`recordMemoryDocument` 透传 `archive`/`archiveBase` 并在落地时回传 `promoted`/`demoted` 计数；`consolidate.ts`→`update.ts` 贯通 `archiveSections`/`archiveBaseIds`；`replyIsSemanticallyEmpty` 在操作批次带非空档案时不再把空核心判为语义空，使“核心清空 + 档案新增/全量降级”能落地。
- 回执：`ConsolidateReport` 增加 `promoted`/`demoted`（只记真正落地的写入）；`memoryUpdateReply` 中英双语在首行 counts 与正文两行报告提升/降级，降级行点明仍可用 `/memory find` 或 `/memory show <id>` 读取。
- 用例（`test/memory-promotion.test.mjs` 10 条，`test/memory-oplog.test.mjs` 的 schema 断言更新为六组）：
  `the operation-log tool declares promote and demote, and add names its tier`、
  `materialization moves entries between the two views and reports what left the core`、
  `a promote and a demote land as tier moves in the journal, not as retires`、
  `an entry added straight to the archive stays out of MEMORY.md and in the archive view`、
  `an archive-only add lands on a store whose core view is empty`、
  `a demote lets a full core land instead of being refused lossy`、
  `an archived entry can be retired by id and is not re-added`、
  `the write diff never retires an archive entry the pass was not shown`、
  `the archive digest is bounded and names how many entries it left out`、
  `the update receipt reports promoted and demoted counts in both languages and omits zeros`。
- 变异校验（10 个；每个都先 `pnpm build` 编译、确认标记进入 `lib/`、打红具名用例，再经 `sha256sum -c` 从 `/tmp/src-ad4` 还原）：① ops 工具 required 丢掉 promote/demote；② promote id 被转大写；③ 档案基线被物化成 core；④ 写路径忽略目标 archive 视图（demote 变 retire）；⑤ archive 摘要多列一行；⑥ 回执首行漏掉 demoted 计数；⑦ 回执 promoted 计数多 1；⑧ demote 条目仍 live 而进不了 removed；⑨ archiveBase 守卫反转；⑩ 空核心的语义空闸忽略档案。证据 `.agents/evidence/2026-12-16-ad4-promotion/README.md`。
- 文档：`README.md`、`docs/architecture.md`、`docs/settings.md`、`docs/GLOSSARY.md` 与 `docs/batch-ad-memory-mechanism-spec.md`（AD4 状态）。

**Batch AD3：核心/档案两份视图、`coreChars` 与注入切换（2026-12-16）**

- 新增共享设置键 `coreChars`（默认 16000，范围 4000–200000），接 `config.ts`、`settings.ts`、
  `client/card-fields.ts` 与 `client/locales.ts` 四份设置面；legacy 整篇文档继续用 `maxMemoryChars`
  作为读写/渲染保护，v1 操作日志的核心视图的渲染、批量校验与每轮注入改用 `coreChars`。
  `journal.ts` 的 `foldJournalRecords`、`load.ts` 的 `loadMemory`/`loadMemorySync`、`views.ts` 的
  `readMemoryViews`/`showMemoryEntry`、`retrieval.ts` 的目录重建与检索、`record.ts` 的写入、
  `reconcile.ts` 的退休、`consolidate.ts` 的整理 pass、`project-autolearn` 与 `project-context export`
  都同时携带 legacy 与 core 两个上限；回执按 `memoryCapKey` 点名真正的杠杆（`coreChars` /
  `maxMemoryChars`）。
- 新增 `src/project-memory/archive-doc.ts`：档案视图渲染为 `.agents/memory/MEMORY.archive.md`（同四段语法、
  无渲染 cap、被 `.gitignore` 忽略），v1 写入落地后重建，`agent/created` 的 `ensureArchiveDocument` 补建，
  空档案时删除；核心文档 `MEMORY.md` 仍只含核心条目。提示注入只含核心视图，档案文档存在、可解析且不比
  `memory.jsonl` 旧时追加一行 `Archive:` 指针，点名模型读文件与用户 `/memory show <id>`；目录行保持
  `index.json` + `MEMORY.md`，过期/缺失时指针行消失、不阻塞提示组装。
- 用例（`test/memory-core-archive.test.mjs` 8 条）：
  `a v1 batch refuses a core render over coreChars while an over-budget archive view is accepted`、
  `a v1 write renders the archive view to its own document and keeps it out of MEMORY.md`、
  `the injected memory is the core view capped at coreChars and adds one archive pointer`、
  `a stale or missing archive document drops the pointer line`、
  `the legacy store keeps maxMemoryChars as its cap and gets no archive pointer`、
  `coreChars is a shared setting with the documented default and accepted bounds`、
  `the v1 fold renders the core view at the core budget while a legacy fold keeps its limit`、
  `a coreChars refusal names coreChars as the lever, not maxMemoryChars`。
- 变异校验（8 个；每个都先 `pnpm build` 编译、确认标记进入 `lib/`、打红具名用例，再经 `sha256sum -c`
  从 `/tmp/src-ad3` 还原）：① `record.ts` 批量校验用 legacy 上限 → 首例红；② 档案文档只在 `journalV1 && ops`
  时写 → 第二、四例红；③ 提示读取丢掉 core 上限 → 注入用例红；④ 档案新鲜度去掉 `archiveMtime < journalMtime`
  → 指针用例红；⑤ 回执杠杆恒为 `maxMemoryChars` → 杠杆用例红；⑥ v1 折叠用 `limit` 渲染核心 → 折叠用例红；
  ⑦ `SharedSettingsSchema` 的 `coreChars` 改名 → `each card's table covers its own host schema exactly once...` 红；
  ⑧ 注入的档案指针被清空 → 注入用例红。
- 文档：`README.md`、`docs/architecture.md`、`docs/settings.md`、`docs/GLOSSARY.md` 与
  `docs/batch-ad-memory-mechanism-spec.md`（AD3 状态与残余）。

**Batch AD2：档案读取路径（两视图 `/memory find` 与 `/memory show <id>`、目录 v2、过期退化）（2026-12-16）**

- 新增 `src/project-memory/views.ts`：唯一的两视图读契约。`readMemoryViews` 从 `memory.jsonl` 折叠出 core/archive
  条目与别名表；比 journal 新且不同的外部手改渲染覆盖 core，档案/别名仍取 journal fold；legacy-only journal
  与无 journal 的渲染照常可读；`unreadable`/`unsupported-record`/`inconsistent`/`unreadable-store`/`unparseable`
  各为具名问题，不再塌成「没有条目」。`findViewEntry` 先把 id 经别名表传递解析（成环记 `ambiguous-id`）再在两层查找。
  别名解析的实现收口到 `oplog.ts` 的 `resolveAliasId`，写路径与读路径共用一份。
- `index.json` 升到 v2：每行新增 `tier`（`core`/`archive`），`rebuildCatalog`/`ensureCatalog` 从两份视图重建，
  `/memory find` 搜两层并在命中行首标层（`核心`/`档案`，英文 `core`/`archive`），提示里的目录行条数覆盖两层并点名
  `/memory show <id>`；`catalogStateSync` 的过期判据同时看 `MEMORY.md` 与 `memory.jsonl` 的 mtime，目录缺失/过期/
  损坏时注入行消失、`/memory find` 报过期。新状态 `unavailable` 带问题码（`unreadable` 等），回执中英各一句。
- 新动词 `/memory show <id>`：只读，打印条目的层、段、id 与完整正文；旧 id 解析到存活 id 时首行注明别名；
  `/memory` 的 description、hint 与 `Unknown option` 用法同步列出该动词。`/memory retire <id>` 改为经同一
  视图与别名解析：档案条目以一条 `retire` op 写入 journal 并记墓碑、不碰核心渲染；core 条目沿用文档写路径。
- 用例（`test/memory-views.test.mjs` 13 条，另有 `test/retrieval-index.test.mjs` 的版本/tier/回执行断言同笔更新）：
  `the catalog is rebuilt from both views and includes archive-only entries`、
  `show reads an archived entry and resolves a merge alias`、
  `show resolves transitive aliases and refuses an alias cycle as ambiguous`、
  `a journal newer than the catalog makes it stale and drops the injected line`、
  `an unsupported journal record is a named failure for find and show`、
  `an inconsistent journal is named instead of serving the render alone`、
  `an external edit wins for the core view while the archive stays in the journal fold`、
  `the report layer names the new states and the show usage in both languages`、
  `the registered /memory command routes show, and find prints the tier of an archive hit`、
  `show and find leave the journal, render and catalog byte-identical`、
  `retiring an archive entry writes a retire op and leaves the core render byte-identical`、
  `a retire by a merge alias resolves to the surviving archive entry`、
  `a retire by an alias resolves to the live core entry when the operation log is on`。
- 变异校验（7 个；每个都先 `pnpm build` 编译、确认标记进入 `lib/`、打红具名用例，再从哈希校验过的 `/tmp` 副本还原）：
  ① 目录忽略档案行 → 目录/外部手改用例红；② `searchMemory` 只搜核心 → 目录/命令用例红；
  ③ `catalogStateSync` 不看 journal mtime → 过期用例红；④ `findViewEntry` 只查核心 → show/retire 五例红；
  ⑤ `resolveAliasId` 返回原 id → 别名五例红；⑥ 档案退休写错 id → 两个档案退休用例红；
  ⑦ `parseCatalog` 放过无 `tier` 行 → 序列化用例红。
- 文档：`docs/architecture.md`、`docs/GLOSSARY.md`（新增核心/档案视图术语）、`README.md` 命令表、
  `docs/retrieval-index-design.md` §11 与 `docs/batch-ad-memory-mechanism-spec.md` 状态行同步更新。

**Batch AD1：记忆操作日志（v1 `batch`/`snapshot`、`memoryOpLog` 开关、`record_memory` 操作形状）（2026-12-16）**

- 新增：`memory.jsonl` 接受 v1 `batch`（一次原子事务：add/replace/merge/retire/promote/demote）与 `snapshot`
  （轮转保真记录），旧 `replace`/`append` 永久可读。`src/project-memory/oplog.ts` 拥有 fold（core/archive 两视图、
  tier、别名、墓碑）、校验与拒绝词表（`unknown-section`/`unknown-id`/`ambiguous-id`/`invalid-entry`/
  `invalid-tier-transition`/`empty-batch`/`batch-too-large`/`lossy-refused`/`unsupported-record`）；`add` 的 3-hex id
  由写端铸造并写进记录、重放不重铸；超 512 KiB 的轮转把状态写成 `snapshot`（条目/别名/墓碑）。
- 新增配置键 `memoryOpLog`（默认关，记忆卡片四份接线面）：关闭时写整篇 `replace`；打开后 `record_memory` 改接
  ops 形状（add/replace/merge/retire + context，strict schema；归档可见后的 promote/demote 留给 AD3/AD4），
  整理 pass 把回复物化为四段视图后走既有损失闸、退休管线与回执，写端以 diff 生成 `batch`。journal 一旦含 v1
  记录，旧式整篇 `replace` 写请求被具名拒绝 `legacy-write-refused`（新状态 `write-refused`，回执点出这个开关）；
  外部手改仍按 AD0 §9.6.2 追加一条只替换 core 的 `replace`；`/memory retire` 在开关打开时走同一写路径。
- 读路径遇到不认识的 `op`/`v` 计为 `unsupported-record` 并拒绝（不再当 damaged 跳过）；v1 读回的 core 由
  `renderMemoryDocument` 渲染，读上限的隐藏字符仍报告；`memory-store` 新导出 `foldJournalRecords`、`recordMemoryOps`、
  `appendMemoryBatch` 与 `MemoryWriteResult`。
- 用例（`test/memory-oplog.test.mjs`）：`an add operation keeps the id recorded in the batch and replay never re-mints it`、
  `a batch is atomic: a failing later operation leaves the earlier ones unapplied`、
  `a batch whose core view would render lossily is refused whole`、
  `a snapshot preserves both views, ids, aliases and tombstones through a fold`、
  `rotation collapses a v1 journal into a snapshot whose fold matches the original state`、
  `a legacy replace in a v1 journal replaces only the core view`、
  `the parser counts an unknown operation or version as unsupported, not damaged`、
  `a journal that already holds v1 records refuses a legacy whole-document write by name`、
  `recordMemoryOps records the model's batch and refuses an invalid one without touching the journal`、
  `the operation-log pass offers the ops tool and records the model's batch`、
  `an invalid operation reply fails the pass with the named rejection code`、
  `the fallback whole-document reply under the operation log still lands as one batch`、
  `the operation-log tool is strict-by-construction and declares the four operation arrays`、
  `the write-refused receipt names the rejection code and the memoryOpLog lever`、
  `an unparseable legacy replace in a v1 journal is refused as unreadable-store`。
- 变异校验：① `legacy-write-refused` 分支条件取向反 → 该用例红；② 未知 op 计 damaged → 解析用例红；③ `add` 忽略
  记录 id 重新铸造 → 身份用例红；④ `cloneState` 不再复制 → 原子性用例红；⑤ 损失闸放过 `itemTruncated` → 拒绝用例红；
  ⑥ v1 轮转记录写成 `replace` → 快照用例红；⑦ 旧 `replace` 在 v1 日志里丢掉 archive → 两个混合用例红。每条变异经
  `pnpm build` 编译并确认进入 `lib/` 后由具名用例捕获，还原后 `sha256sum -c` 全过。
- 文档：`docs/architecture.md`/`docs/GLOSSARY.md`/`docs/retrieval-index-design.md` 的行号锚点随 `consolidate.ts` 增长更新。

**交接：种子收窄复核范围并可选携带 Timeline 任务树（2026-12-15）**

- 修复：交接种子的固定提示只说「动手前先用工具核对磁盘上的文件」，没有收口条件，新会话会重跑上一轮已通过的门禁。
  `continuationVerify`（中英两版）改为：只核对当前判断真正依赖的磁盘事实（文件状态、版本号、哈希）；上一轮已给出命令与
  退出码的结论默认可信，不重跑已通过的门禁；已验证的结果见带入的消息（不另建解析器）。
- 用例：`the continuation prompt bounds re-verification and trusts prior command results`（`test/handoff-language.test.mjs`）；
  变异校验：把英文句改回 `verify files on disk before acting` 后该用例变红，其余该文件用例保持绿。
- 新增：交接种子可选携带父会话的 Timeline 任务树摘要（`src/project-handoff/timeline.ts`）。通过 `sessionProjections` 的
  `timeline` 投影读取实验性 `@deepseek-ai/dsh-timeline` 的 wire view，**不 import 它的包**，不加跨插件依赖；
  渲染上限 4 棵树、每棵 50 条、6000 字符，截断时报告省略条数；子会话被要求用 `timeline_tree`/`timeline_tasks` 重建。
  投影未注册、形状不符或读取抛错时整段不写，交接照常（抛错记一行 warn）。只携带文本摘要，不迁移 Timeline 状态。
- 用例：`the handoff seed carries Timeline task trees as text and tells the child to recreate them`、
  `handoffArtifacts forwards Timeline trees into the child prompt only`、
  `a missing, unregistered or throwing Timeline projection carries nothing and does not fail`、
  `the Timeline seed carry is bounded and reports how many tasks it omitted`、
  `performHandoff reads the Timeline projection and seeds the task-tree summary`（`test/handoff-timeline-carry.test.mjs`）。
  变异校验：① 让种子的 Timeline 段永不渲染（`timeline.length === -1`）后该文件 3 条相关用例变红；② 在 `performHandoff`
  中把读到的树清空（`timelineTrees.length = 0`）后仅 `performHandoff reads the Timeline projection and seeds the task-tree summary` 变红。
- 文档：`docs/behavior.md` 的交接种子段落补充可选 Timeline 摘要与复核收口规则。

**兼容 dsh 0.3.0-rc.1：畸形 `record_memory` 参数的错误码拆成两支（2026-12-13）**

- 修复：0.3.0-rc.1 把「工具调用参数不是合法 JSON / 不是一个 JSON 对象」从 `MALFORMED_RESPONSE` 拆成
  `INVALID_TOOL_ARGUMENTS`，旧码只留给流与协议违例。记忆 pass 的无工具重试（`ToolsFallbackOptions.extraCodes`，
  `consolidate.ts`）只放行旧码，所以升级后这类回复不再触发那次重试，而是让整个 pass 直接失败。
  `extraCodes` 现在同时列两个码：新码在 0.2.2-rc.5 的树里零命中、旧码在 0.3.0-rc.1 里不再用于这类失败，
  两侧都不会多花重试。
- 用例：`a malformed record_memory reply reported as INVALID_TOOL_ARGUMENTS is retried once without tools`（`test/logic.test.mjs`）；
  变异校验：把 `INVALID_TOOL_ARGUMENTS` 从 `extraCodes` 删掉后该用例变红，同一对里的旧码用例
  `a record_memory reply whose arguments do not parse is retried once without tools` 保持绿，其余 895 条保持绿。
- 预检证据：0.3.0-rc.1 的 `dsh-llm-pi-ai` 在 completed tool arguments 非法时抛 `INVALID_TOOL_ARGUMENTS`
  （`dsh-llm-pi-ai/lib/index.js:1815`）、`dsh-llm-deepseek` 同（`dsh-llm-deepseek/lib/index.js:2051`），该码在
  0.3.0-rc.1 的 `LLM_FAILURE_CODES` 与默认 `retryableCodes` 里；0.2.2-rc.5 树里 `INVALID_TOOL_ARGUMENTS` 零命中。
  逐条读 0.2.3-alpha.1..4 与 0.3.0-alpha.1 的全部 78 份升级指南后，其余面（413 仍是 `HTTP_${status}` 兜底、
  `tools` 空表我们本来就省略、投影与事件名）不需要改。

**兼容 dsh 0.3.0-rc.1：`dsh-llm` 的品牌构造从包根取（2026-12-13）**

- 修复：`src/host/dsh/llm.ts` 从 `@deepseek-ai/dsh-llm/brand` 导入 `ReasoningEffortId`。0.3.0-rc.1 把这个子路径
  从 `exports` 删了（文件仍在、成员从包根再导出），所以旧写法对着 `devDependencies` 钉的 0.2.2-rc.5 能编译，
  装到 0.3.0-rc.1 上是**加载期** `ERR_PACKAGE_PATH_NOT_EXPORTED`，插件整条 apply 起不来。改为从包根导入：
  两条线的根入口都导出同一个品牌构造，值与类型身份不变。
- 用例：`the host half imports dsh packages by their root entry, never a subpath`（`test/host-import-surface.test.mjs`）；
  变异校验：把导入改回 `@deepseek-ai/dsh-llm/brand` 后该用例变红，其余 894 条保持绿。
- 文档：`docs/development.md` 的 host 值依赖段落改为「三处都从包根取」，并写明子路径在旧线能编译、新线加载即报错的机制。
- 预检证据：`.agents/evidence/2026-12-13-dsh-030rc1-api-compat/`——host/client 两半对 0.3.0-rc.1 的 npm 树
  各 0 error、108/108 与 563/563 条解析落在候选树、敏感度 rc=2/15 error；逐包 `exports` diff 只有本处需改
  （`dsh-commands/brand`、`dsh-session/{fork,surface}` 同样被删，但本包不用）；peer 门与 node engine 两套判据都过。

**交接回执：把 `MIN_DROP_TOKENS` 叫回丢弃下限（2026-12-02）**

- 修复：`thresholdRefusalText` 的 `window-headroom` 分支把 `MIN_DROP_TOKENS` 印成「摘要下限」/ `summarize minimum`，
  而本仓没有 `MIN_SUMMARIZE_TOKENS`：读者会去找一个不存在的旋钮。同一条回执的另一分支（带 harness 包络的那支）
  本来就写「丢弃下限」/ `drop minimum`，现在两支同名。
- 用例：`a floor refusal calls MIN_DROP_TOKENS the drop minimum in both languages`（`test/threshold-floor.test.mjs`）；
  变异校验：把两处改回 `summarize minimum` 后该用例变红，其余 11 条保持绿。

**右栏「项目面板」并入本包（2026-12-01）**

- 新增：右栏页面「项目面板」从平台生成的独立本地包（`@dsh-local/view-…`，由个性化页面流程装进 profile 的
  `created-plugins/`）并进本包的客户端半。`client/panel/` 拆成解析（`parse.ts`）、数据（`remote.ts`）、
  样式（`styles.ts`）、界面（`ui.tsx`）与注册（`register.tsx`）：注册一个 tab 类型与
  `sidebar.right.pane.tab` / `.title` 两个 keyed 槽；`client/index.ts` 用可选
  `ctx.inject(["sidebarRight", "sidebarRightTabs"], …)` 接线，缺这两个服务时只少一个页面，卡片与交接开关照旧。
- 语义不变：页面只读（经 `remote.workspaceFiles` 读 `MEMORY.md`、`index.json`、`SKILL.md` 与任务文档），
  决定只存本机 `localStorage`，导出成可粘贴清单；不写 `.agents/`、不调模型，卸载时只关自己 kind 的标签页。
- 依赖：`devDependencies` 的 dsh 包从 `0.1.7-rc.2` 抬到 `0.2.2-rc.5`，新增
  `@deepseek-ai/dsh-client-ui-sidebar-right` 与 `@deepseek-ai/dsh-api-workspace-files`；`peerDependencies`
  的 dsh 包下限同步抬到 `>=0.2.2-rc.5`（客户端半按该版本编译）；`package.json` 的 `dsh.client.inject`
  列出两个提供服务的客户端包，固定加载顺序。
- 用例：`test/panel-parse.test.mjs` 17 条，钉分段与 id、索引标题优先级、frontmatter、任务头、分组、
  `localStorage` 决策读写的拒绝路径、导出清单（含空标记、孤儿 id、重复 id 三种边界）；
  `test/client-styles.test.mjs` 改成递归扫描 `client/`（把 `panel/` 纳入取色与文件清单断言），并新增
  「面板控件来自平台原语」一条。
- 修复（2026-12-02）：标签页打开后主体空白。两个叠在一起的原因：页面在渲染时按属性直接读
  `ctx.remote.workspaceFiles`，而 cordis 的 context 代理对**没有 `inject` 该服务**的 fiber 抛
  `cannot get property "remote" without inject`；tab seat 对抛错的 body 会 `abdicate` 该 entry 并渲染
  空占位（只有 `data-slot-error`），于是整页空白、连错误都没有。修复分两半：命名空间改由
  `ctx.inject(["remote", "remote.workspaceFiles"], …)` 解析（缺服务时页面保留，并显示「工作区文件服务不可用」），
  body 外套一层 `PanelBoundary`，把任何渲染错误变成可见的 `StateBlock` 而不是空白格。
- 运行期证据（2026-12-02 10:22，desktop 客户端 pid 116614）：右栏「项目面板」渲染出
  `/mnt/Data/Projects/dsh-project-context`、记忆 240 / 技能 55 / 任务 1、Project 分段与「导出清单」按钮；
  客户端 bundle 由 `client-hmr` 热替换交付，未重启宿主。
- 用例：`the panel's body resolves the workspace-file namespace through its injection`
  （`test/client-styles.test.mjs`）。变异：删掉注入块 → 该用例红；删掉 `<PanelBoundary>` → 该用例红。

**记忆：`/memory retire <id>` 手动退休一条（2026-11-30）**

- 新增：`/memory retire <id>` 把一条记忆移出文档，并在 `retired.md` 记一条墓碑（`retireEntry`，
  `src/project-memory/reconcile.ts`）。这是「删除某条记忆」的落地形态：**可恢复**（正文仍在
  `memory.jsonl` 的历史里）、**有记录**（墓碑进提示，防止同一事实被写回来）、并且只经
  `recordMemoryDocument` + `withMemoryLock` + 备份，绝不直接改文档。
- 三条拒绝：文档移出这条后渲染放不下其余条目（段落预算或条目上限）→ `no-room`，什么都不写（一次退休
  只移一条，删哪条不是命令的决定）；文档在读取之后被别处改过 → `refused-write`，再运行一次；id 不在
  文档里 → `unknown-entry`。
- 用例：`a retire removes one entry, leaves a tombstone, and keeps the rest`（含「同一 id 再退休写零字节」
  与「另一条仍在文档里」两条控制）、`the retire receipt says where the text still lives, in both languages`、
  `the registered /memory command routes 'retire', and the usage line names it`；`test/receipt-layout.test.mjs`
  加了这个回执的 80 列首行断言。
- 变异：让过滤变成恒等（`next[key] = sections[key]`，可编译）→ 用例与接线用例红；把墓碑参数换成空数组
  （可编译）→ 只有用例红。
- 顺带：上一轮记忆 pass 写下的 `reconcile·实现在reconcile.ts` 标签 25 字符、越过 ≤20 的限制，已改短为
  `reconcile·回执与实现` 并经 `loadMemory` + `renderMemoryDocument` 往返复验（4 段、字节相同、0 丢条）。

**记忆：`/memory doubt <id>` 撤销一条确认（2026-11-30）**

- 新增：`/memory doubt <id>` 撤销该条目在 `entries.json` v3 `confirmed` 里的**全部**确认
  （`withdrawConfirmations`，`src/project-memory/expiry-source.ts`）。这是 `--accept` 的头一次可撤销：
  此前 `task-closed` / `version-shipped` / `age-unconfirmed` 一旦被确认就再没有回头路，只能等正文改写换一个 id。
- 语义边界：只删人给的确认标记；正文、条目 id、`entries` 年龄与 `sources` 指纹基线都不动，回执明说
  「下一次 `/memory reconcile` 会重新上报这些状态」。没有确认可撤销时回 `nothing-confirmed` 并报当前态，
  不假装成功；侧车或文档读不出来、id 不在文档里各是一句不同的拒绝。
- 结构：`report.ts` 因新增这一簇越到 942 行（`RULES.md` 3.2 的 900 行线），把「接受 / 质疑」连同三条回执
  拆到 `src/project-memory/reconcile.ts`（275 行），`report.ts` 回到 678 行；`docs/architecture.md` 的
  `memoryUpdateReply` 锚点随行号同步。
- 用例：`a doubt withdraws the confirmation, and the state comes back`（含「文档字节不变」与「另一条的确认
  不被带走」两条控制）、`the doubt receipt names what it took back, in both languages`、
  `the registered /memory command routes 'doubt', and the usage line names it`；`test/receipt-layout.test.mjs`
  增加该回执的 80 列首行断言。
- 变异：让撤销恒空（`known = undefined`，可编译）→ 前两条用例红；让「没有可撤销」分支恒假 → 判断用例红。
- 未覆盖：没有 `/memory retire <id>` 手动退休入口（退休仍由规则自动判定）；「质疑」只撤销人给的确认，
  对从未确认过的条目它只能报当前态。

**技能术语：术语表禁止的异名在写入前被拒（2026-11-30）**

- 新增：`BANNED_SYNONYMS` 与 `bannedSynonyms(text)`（`src/project-autolearn/skill.ts`）——`docs/GLOSSARY.md`
  § 禁止的同义异名 的 13 条异名，匹配前先抹掉围栏与行内代码，所以命令自己的字面量不算。`shapeRejection`
  以新码 `banned-synonym` 拒绝带异名的提案，**路由线与正文都算**（描述每轮进系统提示，正文每次打开都被读）。
- 为什么现在才做：改前这条口径只存在于提示词（「术语按 `docs/GLOSSARY.md`」），没有任何判定；现读 52 个
  技能对 13 条异名是 0 命中，所以这是一条零误报的门，不是一次批量重写。
- 两条异名是规范词的前缀（`设置卡` ⊂ `设置卡片`、`清洗` ⊂ `清洗通道`），裸匹配会连该写的词一起拒掉，
  所以 `CANONICAL_SUFFIX` 用负向先行断言排掉。
- 改：`scripts/check-skill-style.mjs` 增加第四项判定（术语），自证里补一条异名样本；提示词与 `record_skill`
  的 schema 各自写明这条门。
- 单一所有者加漂移守门：列表在 `skill.ts`，`test/skill-style.test.mjs` 解析术语表那一节并断言两个集合相等，
  文档改了词表而代码没跟上会直接变红。
- 用例：`a banned synonym is refused, and the canonical term is not`、
  `the banned-synonym list is the glossary's banned-synonym table`。
- 变异：让匹配恒空（`filter(() => false && …)`，可编译）→ 前一条用例与探针自证变红；从列表删掉 `尾标`
  → 只有漂移用例变红。
- 未覆盖：「白话书面语」仍只写在提示词里，没有判定；`banned-synonym` 的拒因文案不点具体哪个词（拒因目前
  只带 code，不带载荷）。

**技能分层：`references/` 渐进式披露（2026-11-30）**

- 新增：技能正文可以用末尾的 `## Reference: <kebab-name>` 小节携带细节（长表格、字面量清单、长例子），
  写入时每个小节落成 `.agents/skills/<name>/references/<name>.md`，`SKILL.md` 只留一行
  `## Reference files` 指针。机制在 `src/project-autolearn/skill.ts` 的 `splitSkillReferences` /
  `skillDocuments`：这是**同一份文档的布局**，不是模型要填的第二个字段，所以 schema 与解析都不变。
- 改：候选仍是**单文件**（`skill-candidates/<name>.md`，参考段内联），批准时由 `approveCandidate` 拆成
  文件——一个还没被人决定的提案不该在仓库里铺开目录。
- 改：参考段必须在末尾，参考段之后再出现普通 `##` 小节、段名不是 kebab-case、重名、超过正文上限、
  超过 8 段，都在写入前拒绝（`reference-misplaced` / `reference-invalid-name` / `reference-duplicate` /
  `reference-too-long` / `too-many-references`）。更新技能时 `references/` 整个替换，旧文件不会残留成
  「看起来还当前」的文档。
- 改：提示词与 `record_skill` 的 schema 都写明这条布局（长表格下沉、正文留路由线与步骤）。
- 用例：`a trailing reference block becomes files, and the body keeps only a pointer`、
  `approval turns a candidate's inline reference block into files`、
  `a reference block that cannot become files is refused, and an ordinary heading is not`，外加拒因清单里
  五个新码的中英断言。
- 变异：让拆分永远返回空（`const first = -1`，可编译）→ 三条用例全红；让 `shapeRejection` 跳过拆分问题
  （`false &&`）→ 只有拒绝用例红。
- 未覆盖：族入口技能（分层）仍未做；现有 52 个技能没有一个是 `references/` 形态（迁移它们要逐条判断
  哪部分该下沉，留到下一批）。

**技能语料：路由式描述与分节正文（2026-11-30）**

- 改：`MAX_SKILL_DESCRIPTION_CHARS` 从 1024 收到 120（`src/project-autolearn/skill.ts`）。description 是
  路由线、不是文档：它每轮进系统提示、每个 autolearn pass 又带一份全量清单。改前现读：52 个技能合计
  15,749 字符（中位 305、最长 490），最长的几条把自己的正文复述了一遍；改后 4,705 字符。
- 改：写入路径开始拒绝两种正文形状——没有 `##` 小节的正文（`body-not-structured`）与带模糊措辞的正文
  （`vague-directive`：as needed / appropriate / if necessary / etc. / 适当 / 尽量 / 酌情 / 视情况）。
  判定前先把围栏与行内代码抹掉，所以命令自己的字面量不算模糊措辞。拒因两语言句子在 `reasons.ts`，
  `test/autolearn.test.mjs` 的「每个拒因都有中文句子」用例同时纳入这两个码。
- 改：`SKILL_STYLE_RULES`（`prompt.ts`）把同一套规则写进两个提示词，`record_skill` 的 schema 同步说明
  「路由线 + `## When to use` 开头」的形状，模型在写的地方就能读到约束。
- 新增：`scripts/check-skill-style.mjs`（`pnpm check:skill-style`）量语料：描述长度、有无 `## 小节、
  模糊措辞、以及正文里超过 40 词的散文句占比（上限一成；表格行、列表、引用与注释不计入，围栏与行内代码
  先抹掉）。`--self-test` 两个方向自证。
- 改：52 个技能全部重写——描述 15,749 → 4,705 字符、有 `##` 小节的从 40 个到 52 个、超长句按占比
  100 句 → 0 违规。旧描述里没被正文覆盖的 43 句被搬进 `## When to use` 而不是删掉；对 `HEAD` 做 6 词
  滑窗比对，54 句旧描述句全部仍在新文件里。唯一例外 `dsh-project-context-maintenance`：它的正文是
  3,000 字符的路由表预算，所以描述按新语义改写而不是搬移，四个块与「按行加载技能」的指示留在开头。
- 用例：`a body with no section heading is refused, and a sectioned one is not`、
  `a vague directive is refused, and a command's own words are not one`、
  `the catalog line is a routing sentence, and the cap may not grow back`、
  `the style probe reports both verdicts and fails a corpus that breaks the contract`、
  `the tracked skill corpus passes the style gate`。
- 变异：把结构规则改成 `false &&`（可编译）→ 结构用例与共享谓词用例变红；删掉模糊措辞规则 → 该用例变红；
  把上限改回 1024 → 上限用例变红。
- 改：`check-skill-style` 现在也判两条结构——首个 `##` 小节必须是 `When to use`、正文至少有一个步骤列表
  或表格（`firstSectionHeading` / `hasStepList`，`src/project-autolearn/skill.ts` 单一实现）。语料实测
  52/52 两条都满足；唯一的表格型技能是 `dsh-project-context-maintenance`，所以这条判定接受表格而不强求
  编号。
- 改：提示词把「步骤必须编号」放宽成「按顺序时编号、矩阵型可用表格」，与探针口径一致——改前 23 个技能的
  步骤用的是项目符号或表格，规则与语料本来就不一致。
- 未覆盖：文风里「白话、术语按 `docs/GLOSSARY.md`」只能写进提示词，探针不判定（可判定的是描述长度、
  结构、模糊措辞与长句占比）；族入口技能（分层）未做；`references/` 渐进式披露在本节后面的条目里落地。

**会话存档：渲染改为按需（2026-11-29）**

- 改：自动归档的四个写入点都不再写 `session.md`——`turn/end`、`agent/status`（idle）、`agent/disposed`
  与 `session/disposed` 一律传 `markdown: false`。渲染是全事件的 pretty-JSON，同一份 JSON 的两倍字节：
  本仓 31 份渲染 217.3 MB（均值 7.0 MB），230 份 canonical JSONL 是 779.2 MB（均值 3.4 MB）。按需路径
  仍渲染：`/session-log write` 与显式 `import`（`--no-md` 可关）。
- 修复：`session/disposed` 此前仍传 `markdown: true`，所以每个结束的会话照样写一份转写——上面那条
  「自动路径不渲染」当时只对三个点成立，且同批的用例只发 `agent/disposed`，因此全绿。用例扩成遍历
  `agent/status` / `agent/disposed` / `session/disposed`（`project-context: an automatic archive writes
  the canonical log and its index line, not a rendering`），断言逐事件给 `no rendering is written
  automatically`；变异：把这一处改回 `true`，恰好 `session/disposed` 那一轮变红，另两轮不受影响。
- 改：会话的活动时间只取 `session.jsonl` 与 `meta.json` 的较新 mtime，`session.md` 退出
  `ACTIVITY_FILES`（`src/project-context/session-state-source.ts`）——按需渲染的时间戳只说明有人要看
  转写，算进来会让一份新渲染把旧会话报成 `live`，也会让删除陈旧渲染改变 `live`/`settled`。用例
  `a rendering's mtime is not activity: only the canonical log and metadata date a session`（渲染是目录里
  最新的文件，正文与 meta 二十天前，仍须判 `settled`）；变异：加回 `session.md`，该用例变红。
- 改：`INDEX.md` 的写入与渲染解耦——`writeSessionArtifacts` 的 `queueSessionIndexEntry` 移到渲染分支之外，
  否则 `markdown: false` 的自动路径会连索引行一起不写。用例
  `an archive written without a rendering still gets its index line`；变异：把索引写回渲染分支，该用例与
  `project-context: an automatic archive writes the canonical log and its index line, not a rendering` 变红。
- 改：`/context find` 的会话语料从 `session.md` 改为投影 `session.jsonl`：每个事件的字符串值各成一行、
  行号取 JSONL 行（紧凑 JSON 行直接引用会把深处的命中裁掉），JSON 键与数字不进语料。用例
  `a session is searchable from its canonical JSONL, with no rendering on disk` 与更新后的
  `/context find reads a session's transcript and handoff document, and searches every session's metadata`；
  变异：把语料读回渲染文件，两条都变红。
- 改：交接种子的「原始记录」指针与 `readSessionIndex()` 的 `file` 都指向 `session.jsonl`——渲染按需后，
  `session.md` 指针会悬空；`SessionIndexEntry` 的冗余 `raw` 字段一并移除。断言在
  `a bound session's continuation inherits the task, written before the seed is admitted` 与
  `readSessionIndex keeps the index oldest-first, so a newest-lines window is not inverted`；变异：把指针
  改回 `session.md`，前者变红。
- 残余：已存在的渲染没有删除（落地时 31 份 / 217.3 MB，现 32 份 / 232,568,036 字节——`session/disposed`
  修好前，每次会话结束都会重写或新增一份），是否清理由用户决定。渲染可从 `session.jsonl` 重建：`importSessionJsonl`
  把「有 JSONL、缺 Markdown」的目录判为未完成导入并补渲染；但这条路径同时按原字节重写 canonical 文件并刷新
  索引行，所以「只重渲染一个会话」目前没有独立命令。

**记忆条目标签（2026-11-29）**

- 改：整理 pass 的提示词加一条写路径纪律 `MEMORY_LABEL_RULE`——每条正文第一句写成 `主题·结论。`（≤20 字符），
  `/memory find` 与目录的派生标题就是它。依据：`.agents/evidence/2026-11-29-authored-titles/`（作者标签把前 5
  命中从 14/21 抬到 17/21，十个真实改写净 −4 字符）。用例
  `the entry label rule is in the prompt and states the shape the deriver relies on` 与
  `a label-first opening derives as the label, which is what the write-path rule asks for`；变异：从规则数组删掉该条、
  或把正文里的 20 改成 40，前者红。
- 新增：`scripts/check-memory-labels.mjs`（`pnpm check:memory-labels`）——按四段解析落地文档，逐条判
  `主题·结论。` 形状、≤20 字符、非空细节、`retrievalTitle(body) === 标签`，打 `compliant/total` 与违规清单；
  `--self-test` 用一条合规、一条无分隔符、一条超长的合成文档自证两向。对存量文档返回 1（231 条 0 合规），
  是预期的测量值。变异：把 `LABEL_MAX_CHARS` 改成 40，自检红。

**记忆检索（条目目录 + `/memory find`）**

- 新增 `src/project-memory/retrieval.ts`：派生条目目录从 `MEMORY.md` 的四个 `##` 段解析条目（id 沿用 Z8f 的
  三位 hex），写出 `.agents/memory/index.json`（`{version, entries:[{id, section, title, chars}]}`，无时间戳、
  同一文档同一字节），并给注入侧一行「目录 N 条」。目录缺失、过期（mtime 早于文档）、损坏或文档不在四段语法内
  时整行消失，提示回到落地前的字节。
- `/memory find <关键词>`：ASCII 词 + CJK bigram 现算命中，标题权重 2、正文 1，同分保持文档顺序；首行报未
  截断的总数，最多打印 5 行；四种状态（`missing` / `stale` / `unparseable` / `ok`）各一句，中英双断言。
- 修复：`retrievalTitle` 不再在行内代码内断句、ASCII 句点只在后跟空白时结束句子、冒号不再结句。此前按 `.` / `：`
  切，本仓 239 条里 63 条标题短于 12 码点（`` `cordis.patch.yml `` 被切成 `` `cordis ``、`安装面：…` 只剩
  `安装面`），`/memory find` 的命中行读不出条目是什么；同一份文档的目录行 8,318 → 18,886 字符。三条用例各钉
  一条规则：`a dot inside a token never ends a title`、`a code span is one token, never a clause end`、
  `a colon introduces a clause instead of ending one`；变异一一对应——删掉「ASCII 点需后跟空白」（`pinned at
  0.2.2-rc.5` 变成 `pinned at 0`）只打红第一条，删掉行内代码跳读（`` `maxMemoryChars: 54000; maxOutputTokens:
  49152` `` 被切断）只打红第二条，把冒号加回边界（`安装面：…` 只剩 `安装面`）只打红第三条。
- 改：注入行对两类读者都点名——保留用户的 `/memory find <关键词>`，并写明模型可直接读取目录文件与 `MEMORY.md`
  原文，不再把只有用户能敲的命令当成模型的杠杆；中英同形（中文 90 / 英文 166 字符），超 200 字符仍退短格式。
  用例 `the catalog line names both readers, not only the user's command`；变异：删掉「模型可直接读取本文件与
  `MEMORY.md` 原文」这一句，只有该用例变红。
- 重建点：整理 pass 落地写之后（写锁内）、`/memory prune --apply`、`agent/created` 的 ensure；重建失败只写一行
  `errors.log`，不让命令或提示组装失败。
- 新增 `test/retrieval-index.test.mjs`（14 例）：`the catalog derives one row per entry, keeping the
  document's ids and section order`、`the same document serializes to the same bytes, and the stored
  catalog parses back`、`a catalog older than the document is stale; a rebuild makes it fresh again`、
  `a corrupt catalog is treated as stale rather than trusted`、`a document outside the four-section
  grammar has no catalog at all`、`the injected line names the catalog, stays inside the budget, and
  disappears without one`、`search ranks a title match above a body-only match and prints at most five
  rows`、`a query is text, never a pattern, and an unmatched query is a measured zero`、`the three zero
  states are different facts, in both languages`、`the real command registration reaches the catalog, and
  resolves the language at the handler`、`a landed consolidation rebuilds the catalog from the bytes it
  wrote`、`a dot inside a token never ends a title`、`a code span is one token, never a clause end`、`a colon introduces a clause instead of ending one`。
- 变异（6 个）：删 stale 判定、删 80 字标题上限、删 5 行上限、清空条目 id、删注入行的新鲜门、去掉 pass 的
  重建——每个都先编译、进 `lib/`、打红上面的具名用例，再从哈希校验的副本还原。

**宿主契约（服务视图进契约、事件时序写进契约）**

- `HostServices` 进 `src/host/contract.ts`：一个视图一个方法（profile 没有该服务时为
  `undefined`），视图形状一并从 `src/host/dsh/services.ts` 搬进契约。适配器实现
  `hostServicesOf(ctx)` 并由 `hostContextOf` 挂到 `host.services`；四个插件的核心改为按名字取视图
  （`host.services.projections()` 等），不再 import 适配器的 `*Of` 函数。`ServiceRegistry` 只剩
  「原始查表」，给 dsh getter 与交接 watcher 的假 context 用。
- `HostEvents` 写明五条时序保证（创建先于事件、同一会话按 seq、`session/flush` 先于请求且落盘后才
  settle、`agent/status` 的 `idle` 在该回合最后一个事件之后、`session/disposed` 最后），适配器不能
  兑现时必须自己声明，不再只存在于各核心的假设里。
- 新增 `test/host-services.test.mjs`：`every named view reads its own service name` 与
  `projections() keeps the translation seam, not the host object` 钉住 13 个视图的映射与分母；
  变异（把 `projections` 视图改成 `undefined`）编译通过并进 `lib/` 后两条红，还原即绿。
- 测试：`pnpm typecheck` / `pnpm test` / `pnpm boundary:check`（127 文件 0 失败）/
  `pnpm docs:check`（136 项 0 失败）全 exit 0；`lib/` 随 `pnpm build` 重建。

**文档（检索层设计稿与 406-12 记忆瘦身方案）**

- 新增 `docs/retrieval-index-design.md`：现状是「装得下内联、装不下给一行指针」，没有索引；
  读上限藏掉字符时整理 pass 整次不跑，与外部持续追加叠加成死锁。给出条目目录 / 关键词倒排 /
  向量三个候选、派生索引的不变量（可删、可重建、stale 视为不存在）、`/memory find` 草案与四条待裁定。
- 新增 `.agents/evidence/2026-11-29-metacrypto-memory-slim/`：406-12 上 `MetaCrypto-Language` 的
  只读实测（MEMORY 215,717 字符 / 上限 48,000，`cappedDroppedChars` 170,209，Pitfalls 与 Index
  整段不在提示里；CONTEXT 152,066 / 切片 32,000）、`probe.mjs` 复测脚本与分步瘦身方案。
- 性质：纯文档，`src/` 未改动。

**文档（README / settings / GLOSSARY 与批次 AC 之后的实现对齐）**

- 性质：纯文档与注释修正，`src/` 只有注释变动（`lib/` 随重建同步），**行为零变化**，
  `pnpm typecheck` / `pnpm test`（832 例全通过）/ `pnpm docs:check` / `pnpm boundary:check` 全 exit 0。
  起因是 2026-11-26 按 `gated-review` 对 `README.md`、`AGENTS.md`、`RULES.md` 做了一次完整审查
  （声称逐条对源码实测 + 冷读 + 设计审问 + 门禁阴性对照），共九处与源码不符：
- `README.md` 配置表只列 20 个键，`DEFAULT_CONFIG` 是 23 个：补 `sessionSettledDays`、`taskMode`、
  `autolearnExpireSkills`——三个键都在 `src/shared/settings.ts` 的 schema 与 `client/card-fields.ts`
  的 `ROWS` 里，卡片上看得见，手册里查不到。提交 `ddc8260`。
- `README.md` 常见问题「先确认改的是 `project-context` 这一条（四个插件共享它）」与同页第 17–19 行
  「配置按卡分成四份 schema」自相矛盾：批次 AC 起是四张卡，改为逐张点名。
- `README.md` 致谢段说 AOCI 的漂移分类词汇「因本仓库没有 INDEX 对账报告面而未采纳」，已过期：
  `src/project-context/session-state.ts` 的 `SessionState` 含 `missing` / `orphan` / `stale` /
  `unbaselined`，`docs/research/2026-11-19-aoci.md:267` 记明 2026-11-21（`9a5062d` + 技能核）**已吸收**，
  并说明当初「不实现」的裁定是对的、所以那一笔是先把报告面建出来再换词。改为「已采纳三条」。
- `README.md:29` 的「（见「开发」）」是悬空引用：`1e3f675` 把 README 从 446 行拆到 141 行时删掉了
  `## 开发` 一节，括号里的节名不是 Markdown 链接，`pnpm docs:check` 查不出。改指 `docs/development.md`。
- `docs/settings.md` 开头仍写卡片「打开后是整理 / 沉淀 / 自动交接三区」，批次 AC 之后是四张卡、
  没有页签（`client/settings-card.tsx:298` 自述 `No tabs`）。改为四张卡并列明合计 23 个键。
- `docs/settings.md` 的字段表漏 `sessionSettledDays` 与 `autolearnExpireSkills`，而 README 第 102 行
  写着「每个键的完整语义见 `docs/settings.md`」——指向链本身不完整。补齐后覆盖 23/23。
- `docs/GLOSSARY.md` 两条术语过期（单独提交 `cad2888`，按 `RULES.md` 2.1 走 `docs(rules)`）：
  「设置命名空间」写「唯一的设置 schema 与发布方」（实为四份，共用十键只由 `project-context` 发布）、
  「设置卡片」写「三个页签」（实为四张卡、无页签）。
- 五个源文件加一个客户端文件的注释把共用键写成 `nine keys` / `shared nine`，而 `SHARED_KEYS` 与共用卡的
  `SHARED_SECTIONS` 都是 **10** 个（`archiveEnabled`、`sessionSettledDays`、`forceDedupeMs`、`maxTokens`、
  `maxOutputTokens`、`maxMemoryChars`、`taskMode`、`provider`、`model`、`handoffLang`）。共 23 行注释，
  提交 `a8f4f53`；`lib/` 随 `pnpm build` 重建，`git diff --exit-code -- lib` 为空。
- 未改的两处按既有豁免保留：`docs/research/2026-11-18-similar-projects.md` 的「四段共享一份配置」是
  2026-11-18 的调研史实；`.agents/evidence/2026-11-21-post-restart-acceptance/README.md` 的「三个页签 /
  三区」在 `.agents/evidence/` 下，按 `RULES.md` 3.7 证据冻结、只新建不回改。
- 登记在案的残余：`docs/batch-ac-settings-split-spec.md` 仍写「每张卡最多 9 行 / 共用 9」，那是批次 AC
  当时的设计规格（该批最终落地 10 键），属带日期的设计文档，按 GLOSSARY 的豁免不动。

**文档（第二轮：全项目覆盖审计，按 `gated-review` 的独立冷读报告逐条复现后修正）**

- 第二轮把审计面从三份治理文档扩到 **25 份现行文档**（`git ls-files '*.md'` 去掉 `.agents/`、`docs/archive/`、
  `docs/changelog/`、`docs/batch-*`、`docs/research/` 等冻结与史实），每处可核对断言都配一条实测命令。
  独立冷读共核 80 条声称、报 16 条不一致；**逐条复现后确认 11 条成立**并修，5 条属史实或已在本轮前修掉。
- `docs/behavior.md:213` 写「②③④ 只作用于顶层会话，① 对子会话同样留档」，与源码相反：`src/project-context/start.ts`
  的 `turn/end`、`agent/status`、`agent/disposed` 三个归档点都先过 `isTopLevel`（注释自述 "this one now does too"），
  用例 `test/top-level-gate.test.mjs:466` 的标题就是 `project-context: a delegated session is not archived on any
  lifecycle event`。改为「①②③④ 都只作用于顶层会话」，并点明显式命令是例外。
- `RULES.md` 7.2 的 append 通道漏了 `session.md` 与 `memory.jsonl`：`src/project-context/session-log.ts:234` 用
  `appendFile` 写 `session.md`，`src/project-memory/journal.ts:54` 用 `open(file, "a")` 写 `memory.jsonl`，journal
  轮转走 `copyFile` + `rename`。按 RULES 第 5 行「规则与代码冲突时以规则为准」，这条原本会让现状代码违规，已补全。
- `RULES.md` 5.1 说 host 侧「唯一值依赖 `schemastery`」：`lib/host/dsh/llm.js` 还值导入 `@deepseek-ai/dsh-llm/brand`
  与 `@deepseek-ai/dsh-session`（`SessionId`、`ReasoningEffortId`、`isSurfaceEligibleType`），三者都是 peer。
  改为列出这三类并保留「不新增运行时依赖」的原意。
- `RULES.md` 11 章说「全仓无 >900 行文件」：只在 `src/` 与 `client/` 成立（最大 801 行 `report.ts`）。
  `test/logic.test.mjs` 6579 行、`docs/upstream-pi-triage.md` 1613 行都超过，已收窄为「源文件」。
- `RULES.md` 8.2 写 `docs/changelog/<version>.md` 而 3.5 写 `v<version>.md`，实际文件名带 `v`（`v0.5.0.md`）；
  统一为后者。`RULES.md` 11 章「已记入 `CHANGELOG.md` 未发布例外」也过期——该记录在 v0.5.0 发布时随整段
  移进了 `docs/changelog/v0.5.0.md`，已改指。
- `docs/architecture.md:28` 说 shared 对插件的 import「唯一例外是 `shared → project-handoff/language`」，但它自己
  的表里列了两条（另一条是 `shared → project-handoff/conversation`，`src/shared/receipt-language.ts:22`）。
  `RULES.md` 4.2 的「两条共享层例外」是对的，已让 architecture 与之一致。
- `README.md` 常见问题里的诊断文案 `N section(s) exceeded their budget` 已从代码里消失（`28d2459` 起是
  `N whole entry(ies) were dropped from M section(s) because the memory document reached its character cap`，
  `src/project-memory/report.ts:241`），用户照手册 grep 会空命中。
- `README.md` 的「手动 `/handoff` **始终执行**」说过头：`src/project-handoff/command.ts` 仍会拒绝三种情形
  （已有交接在跑 `:250`、没有会话控制器 `:256`、有后台子代理在跑 `:265`），且 README 自己下一段就写了会拒绝。
- `README.md` 的「`archiveEnabled: false` 时不发生任何自动写入」也说过头：自动交接经 `performHandoff` →
  `bindHandoffChild`（`src/project-handoff/binding.ts:50`）写 `session-logs/<child>/meta.json`，而
  `grep archiveEnabled src/project-handoff` 为 0。已点名这个例外并说明它记的是交接链身份、不是存档。
- `README.md:72` 的「旧布局迁移：见 docs/architecture.md」指向不存在的内容（`grep -c '旧布局\|legacy\|迁移'
  docs/architecture.md` 为 0，该内容只在 `docs/batch-z-six-problems-spec.md`）。删掉该项，其余四项
  （锁、备份、`autolearn-state.json`、候选、journal 轮转）实测都在。
- `README.md` 命令表漏了 `/memory reconcile`（真实命令，`src/project-memory/start.ts:244` 的 description 与
  input hint 都列了它），已补一行并写明 `--accept` 只对非退役态写确认（`report.ts:655` 的 `retiresEntry`）。
- `README.md` ② 那行「每次整理 pass 之后跑一次清洗」不准确：`src/project-memory/update.ts:406` 的去重 pass
  提前返回，从不进入清洗分支。改为「真正跑了的整理 pass 之后追一次清洗」。
- 复核后**不改**的两处：`docs/memory-rewrite-loss-gate-spec.md:31` 与 `docs/upstream-pi-triage.md:1229` 里的
  `N section(s) exceeded their budget` 是规格与上游记录中的当时原文，属史实。
**文档（第三轮：全项目 25 份现行文档逐条对源码，含跨仓与上游）**

- 审计面扩到全部现行文档，`docgate` 对 36 份 `.md` 跑出失败项 0。每份按「可核对断言 → 实测命令」处理，
  历史档案、`docs/archive/`、带日期 spec 与 `.agents/evidence/` 按既有豁免不动。
- `docs/harness/dsh.md` 的事件表列了 63 个，实测（store 0.2.2-rc.5 的 `packages/*/*/lib/types/*.d.ts`）
  是 **67** 个：补进 `workspace/session-archived`、`workspace/session-unarchiving`、`web/providers-changed`、
  `worktree/cleanup`，表格与实测差集为空；`docs/harness/README.md` 与 `docs/harness/integration.md`
  的 63 同步改为 67。
- `docs/harness/README.md` §4 的复核命令已失效：注册走的是 `HostContext` 的 `host.on`，而命令 grep 的是
  `ctx.on`（核心目录 0 命中，只有 `src/host/dsh/` 还碰原生 ctx），照跑会得到「一个都没注册」。已改成
  扫 `host.on` / `host.registerCommand` / `host.addPromptContext`，并补一条「核心不得直接碰 `ctx.*`」的
  现读判据。改后逐条执行，6 个事件名、服务列表、核心零命中三项都通过。
- `docs/README.md` 说批次 AC 与 2c-1 两份规格「尚未动 `src/`」，两者都已落地（`fc414cf` 随 v0.5.0 发布；
  `210f909` + `00d9070`），已改为「已落地」；同页「四条门禁规则（五条检查）」与
  `docs/core-host-boundary.md` 自己列的 5 条规则、`check-boundary.mjs` 的 6 个检查项都对不上，已改准。
- `docs/development.md` 两处：`:32` 重复了 RULES 5.1 那个「唯一值依赖是 schemastery」的错（`lib/host/dsh`
  还值导入 `dsh-llm/brand` 与 `dsh-session`）；`:48` 说 desktop host「监听 `127.0.0.1:19387`」，而同一页
  `:56` 写着「19387 根本不会被监听」——同页自相矛盾，已改指「端口每次重启都变，见下节」。
- 三份文档的状态行与实现相反：`docs/memory-rewrite-loss-gate-spec.md`（该闸已落地 `406835f`，`missing-literals.ts`
  在树上且已接线）、`docs/batch-v-memory-staleness-spec.md`（`staleness-source.ts` 四态判定已接进
  `entry-states.ts`）、`docs/handoff-candidates-b-c.md`（(c) 子会话标题改写已在 `src/project-handoff/relabel.ts`）
  都写着「`src/` 未改」。
- `docs/changelog/<version>.md` 这一写法在 `CHANGELOG.md` 头部、`docs/README.md` 与发布技能里仍是现状声明，
  实际文件名带 `v`；三处均已统一，只保留 RULES 8.2／3.5 已改好的写法。
- 复核后确认**准确**、未改的：`docs/sibling-repos.md` 的三个远端地址、分支名、codex 的 370 B 入口与
  93 KB `contextctl.py`（执行它自带的现读命令逐项对上）；`docs/harness/pi.md` 的 41 个事件与 33 个方法
  （在 pi 1.6.0 的 `types.d.ts` 里实读）；`docs/harness/codex.md` 的 7 个 hook（`hooks.json` 实读）；
  `docs/compaction-vs-handoff.md` 引用的上游 0.8 / 0.16 与 `resolveCompactSpec`；
  `docs/vocabulary-conventions.md` 引用的两个测试与 23=23 键集一致；`docs/host-context-2c-design.md` 的
  facade 落地声明（四个 `start(host, entry)`、核心零 cordis 类型）。
- `CHANGELOG.md` 自身的标题跳级（h1 → h3，`docgate` 报 `标题跳级：1` 并 rc=1）**改动前就存在**，从 v0.5.0
  发布起就有：顶层是 `# 更新日志`，未发布段却是 `### 未发布（…）`。按 RULES 2.4「冲突先改规则」，同一批把
  `RULES.md` 2.2 与 8.2 的 `### 未发布` 一并改成 `## 未发布`，再改 `CHANGELOG.md` 与三个引用它的技能
  （`dsh-command-receipt-localization`、`dsh-memory-pass-error-triage`、`dsh-project-context-release`）。
  改后 `docgate.py CHANGELOG.md` 从 rc=1 / 失败项 1 变为 rc=0 / 失败项 0。

**记忆标签纪律：保留的条目也要重标（2026-11-30）**

- 改：`MEMORY_LABEL_RULE` 补一句「回执里每一条都要以标签开头，包括原样保留的条目」——保留的是事实、字面量
  与 id，不是当前开头。首个真实读数 6/239 暴露的正是这个缺口：86 条规范化正文完全相同被原样抄回、开头未动，
  153 条改写或新增里只有 6 条带标签，全是本会话从零写的。用例
  `the entry label rule is in the prompt and states the shape the deriver relies on` 新增两条断言
  （`including one you carry over unchanged`、`keeping an entry keeps its facts, literals and id`）；变异：
  删掉这句，该用例变红，同文件其余五条全绿。
- 改：`MEMORY_KEEP_RULE` 把「保留」定义成保事实不保字节（`its facts, literals and id, not necessarily its
  current opening, which the label rule rewrites`）——只改标签规则时，「Keep every entry that is still true」
  仍可读成原样抄回，两条规则会互相抵消。变异：还原该句，`prompt-bounds` 六条仍全绿（它不与别处重复，只是
  把「保留」钉死在事实层）。
- 新增：`NO_OP_RULE`（插在 `CONSOLIDATION_PROMPT_RULES` 里、紧跟标签规则）——无事可做时也要经
  `record_memory` 原样回四段，别回对话式答复。抬 cap 到 60,000 后段目标高于真实内容量，模型开始回「没有需要
  改的」，`consolidate.ts` 的 `semanticEmpty && existing.text.trim()` 拒绝落盘并报 `unchanged`：库安全，但这
  一轮纪律没跑、回执看着像成功。用例 `the consolidation prompt does not let a no-op pass answer in prose`；
  变异：从规则数组删掉该条，该用例变红，同文件其余五条全绿。
- 残余：强制重写 240 条开头正是 2026-11-30 09:14 那次整篇重写丢 39 个唯一字面量的形状；护栏是 tier C、
  `lost-entry-repair` 与整篇重写损失闸，但三者对「字面量级静默消失」只报告不拒绝，所以下一轮 pass 的验收必须
  同时读 `pnpm check:memory-labels` 的 compliant 数与逐行 token 守恒。

## 版本目录

| 版本 | 日期 | 主要变更 | 明细 |
|---|---|---|---|
| `v0.5.0` | 2026-11-24 | 一份设置 schema 拆成四张卡（批次 AC，BREAKING）、SH-10 压缩取证、记忆上限抬到 54000 并零丢失压缩 | [v0.5.0](./docs/changelog/v0.5.0.md) |
| `v0.4.3` | 2026-10-06 | 整理提示词改为「压缩而不是删除」（批次 L） | [v0.4.3](./docs/changelog/v0.4.3.md) |
| `v0.4.2` | 2026-10-06 | 记忆分区预算、注入文档渐进披露、交接不再生成摘要、固定阈值不自称成功等 6 条 | [v0.4.2](./docs/changelog/v0.4.2.md) |
| `v0.4.1` | 2026-10-05 | `lib/` 纳入跟踪、项目根查找 | [v0.4.1](./docs/changelog/v0.4.1.md) |
| `v0.4.0` | 2026-10-05 | 命令面收口、设置名口径、autolearn 拉取模型、批 H 配置键 | [v0.4.0](./docs/changelog/v0.4.0.md) |
| `v0.3.0` | 2026-10-05 | 归档范围与会话索引、四节预算记忆、丢失回执与档 C、批 D/E 等 15 条 | [v0.3.0](./docs/changelog/v0.3.0.md) |
| `v0.2.1` | 2026-09-26 | 设置卡片改用平台组件、并发写入保护、自动沉淀 | [v0.2.1](./docs/changelog/v0.2.1.md) |
| `v0.2.0` | — | dsh 0.1.7-rc.2 宿主 API 适配、设置卡片、源码结构 | [v0.2.0](./docs/changelog/v0.2.0.md) |
| `v0.1.0` | 首个正式版本 | 归档 / 记忆整理 / 自动沉淀 / 交接四阶段首版 | [v0.1.0](./docs/changelog/v0.1.0.md) |
