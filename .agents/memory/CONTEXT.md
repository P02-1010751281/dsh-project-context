# Project Context

Last updated: 2026-11-29T10:44:42.881Z

## Summary

本会话从 session-770eecd7 交接续接。前半段收尾检索层变异轮 M1–M6（目录陈旧判据、标题排序与五行上限、`/memory find` 条数、条目 id 与段序、fresh 判据、锁内 `rebuildCatalog`），逐个确认变红、还原后全绿（M6 首轮锚不匹配因重建在 `withMemoryLock` 的 try 块内，读源码改锚后通过），随后三笔提交并推送：`511c24d` 落 14:41 整理 pass 产物、`9c9a31e` 跟踪 autolearn 派生的 `dsh-memory-overcap-archive-slim` 技能、`8407d4b` 腾记忆余量（53,996 → 51,984 字符），`pnpm test` 846 通过 0 失败、`pnpm docs:check` 136 项 0 失败。之后转入「能力要不要暴露给模型」：结论是读路径不必新增会话工具（模型每轮已拿到记忆块与 `index.json` 路径，且有 `read`/`grep`），真正要修的是注入行以模型为读者却只点了只有用户能敲的 `/memory find`；写路径不建议工具化。用户追问「索引能否省 token 并改善召回」，先给了「Pitfalls 降指针」提案。本段的实质进展是把那个提案测了：在真实 store 上驱动已装 `lib/` 跑召回与成本探针，四条对照全过（C1 首轮 11/12 不一致，查明 `title` 须用 `retrievalTitle(body)`），提交证据 `73215e3` 并推送；结论是「省 17K 算术成立、按现召回不成立」——瓶颈是 5 条上限与中英词表隔断而非权重，命中行标题常切在反引号内。用户随即说「主要是 session-logs 吧？那玩意东西多。memory 可以短句+索引？」，于是核了 session-logs 体积（2.0 GB，其中渲染副本 `session.md` 1,179 MB 比权威 jsonl 775 MB 还大且渲染无上限，另有 26.8 MB 崩溃残留 `.tmp`），确认整仓只有三个提示上下文、session-logs 每轮注入 0 字符；又测了条目长度分布与「截到首句」的代价（注入 −16,004 字符但丢 412 个字面量）。现给出两件可做项（session-logs 减体积 / memory 点状缩短）并等用户裁定顺序与保留策略（倾向 `session.md` 保最近 30 个）。18:03 那次 pass 的 `MEMORY.md`/`CONTEXT.md` 改动仍在工作树未提交。

## Key points

- 变异轮 M1–M6 全部按预期变红、还原后全绿；M6 首次锚不匹配是因为 `update.ts` 的重建在 `withMemoryLock` 内的 try 块，读源码改锚后通过。
- 证据提交 `73215e3`（`docs(evidence)`，已推送，`HEAD = origin/main = 73215e3`）：`.agents/evidence/2026-11-29-index-retrieval-quality/` 的 `probe.mjs`、`finding.md`、`measurements.txt`，在真实 store（237 条、53,579 字符）上驱动已装 `lib/`。
- 四条对照全过：C1 本地重放 = 现装排序 12/12（首轮 11/12 不一致，原因是 `title` 应用 `retrievalTitle(body)`）、C2 不存在的词 `total=0`、C3 目录条目数 = 解析条目数 237/237、C4 逐字引用正文排第一。
- 召回（12 条用户口吻查询，正确答案是否进前 N）：现装 @5 8/12、@10 10/12、@20 11/12；+30 对中英别名 @5 10/12、@10 11/12、@20 11/12；+IDF @5 8/12、@10 11/12。唯一始终缺的是「索引文件要不要提交」（@44 或 @23）。
- 结论：瓶颈是「取 5 条」与中英词表隔断（交接↔handoff、索引↔index），不是权重——IDF 换了命中的是哪几条、命中数不变。
- 命中行缺陷：`title` 是正文首子句、按 `.` `：` 切，61/237（26%）短于 12 码点，18 条切在反引号/斜杠/点上（`a43`→「`cordis」、`0d6`→「远端 `ssh」、`28a`→「`CHANGELOG」）；标题合计 7,230 码点。
- 注入成本形状（同文档现算）：现装 39,529 字符/轮；只内联 Invariants 22,547；四段全指针 249；整篇内联 53,579；整份目录 id·标题 8,414；现装目录行 62；20 条命中 948。
- 条目分布：237 条 51,616 字符，中位 192、p90 375、最长 700；≤200 字符的 124 条占 32.8%，最长 25%（≥277）60 条占 43.3%。
- 「截到首句」实测：文档 51,616 → 30,156（−42%），注入 39,529 → 23,525（−16,004），反引号字面量+数字 1,198 → 786（丢 412，如 `~/.dsh/profiles`、`git ls-remote`、`file:`、`@deepseek-ai/*`、`DSH-AV/.dsh-sec`）→ 截断只能当写出规范，不能当规则。
- session-logs 2.0 GB 组成：`session.md` 217 份 1,179 MB（最大 20.3 MB，渲染无上限）、`session.jsonl` 229 份 775 MB、`.tmp` 11 个 26.8 MB（最早 11-05，最大 7.6 MB）、230 个目录（194 个 `meta.json` 无 `kind`、36 个 `handoff`）、13 个目录没有 `session.md`、前 10% 目录占 432 MB；`.git` 54 MB；`session-logs` 受跟踪文件 0（`.gitignore` 有 `session-logs/`）。
- 整仓只有三个 `addPromptContext`：`src/project-memory/start.ts:167`、`:173`、`src/project-handoff/start.ts:137`，`project-context` 一个都没有 → session-logs 每轮注入 0 字符；它花 token 只在 autolearn 摘录（`MAX_BACKTRACK_CHARS` 16,000）与 `/session-log find` 输出预算（8 KiB）。
- `session.md` 的读者只有四处：handoff 把路径写进种子（不读内容）、`/session-log find` 抓取、INDEX 链接目标、活动判定；`session-index.ts:148` 的注释已写明 jsonl 才是每个读者真正打开的东西。
- 模型每轮拿到的记忆注入来自 `src/project-memory/start.ts:167` 的 `addPromptContext`（`interpolate: false`，thunk 每次准入现算）；末尾目录行由 `retrievalLineSync`（`src/project-memory/retrieval.ts`）产出，上限 `RETRIEVAL_LINE_MAX_CHARS` 200。
- 三件机制必须分开读：①静态指针（`MEMORY_INJECTION` keep/pointers 表，零注入成本）；②写时丢条（`renderMemoryDocument(sections, cap)` 按段落预算整条丢，计 `droppedItems`）；③读时切尾（`loadMemory` → `foldMemoryJournalWithDrop` → `normalizeMemoryWithDrop` → `clipToLineBoundary`，计 `cappedDroppedChars`）。注入的段落选择完全不查索引（设计稿 §3 写成非目标）。
- 「短句」作为写出规范的可行做法就是 `8407d4b` 做过的那 13 条：一句结论 + 指针到条目自己已点名的技能/文档，不是新机制；白拿的结构杠杆是选段——长条目写进 `Project`/`Index`（指针段）零注入成本。
- 18:03 又跑了一次 pass：`MEMORY.md`（工作树现状）与 `CONTEXT.md` 已改好但未提交，往返字节相同、`sectionDropped`/`droppedItems`/`itemTruncated` 全 0、`cappedDropped 0`、`isMemoryTruncated false`。
- 回滚点：`/tmp/mem-headroom-20261129/MEMORY.md.before`（与 `511c24d` 的 HEAD 版一致），或 `git show 511c24d:.agents/memory/MEMORY.md`。

## Open tasks

- 等用户裁定：先做 session-logs 减体积还是 memory 点状缩短？若做 session-logs，`session.md` 保留最近多少个会话（我倾向 30，约省 1 GB，代价是旧 INDEX 链接指向不存在的文件）？
- 若做 session-logs：先删 11 个 `.tmp`（26.8 MB，纯崩溃残留），再定 `session.md` 的保留策略（写时只对最近 N 个会话渲染 vs 之后清理），并决定旧 INDEX 链接失效是否可接受。
- 若做 memory 缩短：挑最长 24 条（≥375 字符，占 21.4% 字符）逐条判「细节能否搬进它自己已点名的技能/文档」，目标注入 −8K 左右；每条照旧验字节相同往返 + 字面量不丢。
- 索引替代 `Pitfalls` 的前置（未拍板）：修标题派生（不切在反引号内、不从 `：` 断句）、补中英词表、`/memory find` 截断 5→10–20，按同一 12 条查询复测够 11/12 才动提示面；动这些会改 `/memory find` 输出与 `index.json` 字节，要带具名用例 + 变异 + `CHANGELOG` 未发布条目。
- 18:03 pass 的 `MEMORY.md` / `CONTEXT.md` 改动仍在工作树未提交；本 pass 写入会覆盖它们，落盘后待用户确认再 commit。
- 只改 `retrievalLineSync` 一行（补「模型可直接 read 该文件」）这个零风险方案仍未实施：改文案 + `RETRIEVAL_LINE_MAX_CHARS` 断言 + 中英用例 + `pnpm test`。
- 406-12：宿主重启后才加载 `e96c7aa`（包已抬到 main），重启后在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 有命中行与提示末尾的目录行。
- 本机：重启 desktop/web 宿主后验收检索行（目录提示出现、条目数正确），这一步只能用户做。
- 记忆余量：本 pass 合并了旧的检索层两条（`525`+`9da`）并新增三条事实，余量仍薄；下次继续按「合并同义重述 + 指针化」腾地方，或由用户决定抬 `maxMemoryChars`。
- 406-12 的 `MEMORY-ARCHIVE.md` / `CONTEXT-LEDGER.md` 是否提交进那个项目的 git 由用户定（不在插件忽略清单里）。
- 回滚件验收后可删：本机 `/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`，406-12 `/tmp/mcl-memory-before-20261129`；待用户确认才清 406-12 的 `.bak-20261124-*` 与 `/tmp/vendor-0.4.3-tgz`。
- SH-10 接线前仍差：真实 `performHandoff`/`scheduleRetirement` 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 `ManualCompactionError` 码。
- 待裁定：`--verify-only` 回落到 19387 的假失败是否写进 `docs/`；`subagent-claude-code` 的 store 路径缺失要改 profile 依赖还是重建 store。

<!-- latest-session-title: 索引检索质量与注入成本实测 + session-logs 体积核算，等用户选先做哪件 -->
