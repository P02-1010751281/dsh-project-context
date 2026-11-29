# 406-12「纠正要反复强调」的瘦身方案

对象：406-12 上的 `MetaCrypto-Language` 项目（`/run/media/user/6b058d20-…/Projects/MetaCrypto-Language`）。
症状：用户已经说过的纠正，模型下一轮又不遵守，必须再说一次。

> 状态：2026-11-29 已执行完毕，前后读数与验收见 `result.md`（步骤 0.5 已按计划先做）。

## 1 结论（已被数字证实）

不是模型健忘，是**纠正所在的那一段从来没进过提示**：

- `MEMORY.md` 215,717 字符，profile 的 `maxMemoryChars` 是 48,000；`loadMemory` 折叠时
  `cappedDroppedChars = 170,209`（79%），折叠后的文档只剩 `Project` 与 `Invariants`——
  **`## Pitfalls` 与 `## Index` 整段不在**。纠正通常记成 Pitfall，所以等于没记。
- `CONTEXT.md` 152,066 字符，读取前被 `.slice(0, 32000)`，隐藏 120,066 字符。
- 整理 pass 自 2026-11-12 起每次都拒绝运行：
  `the consolidation pass was not run: … would have been hidden from the model`。
  这是读上限闸（`consolidateProjectState`（src/project-memory/consolidate.ts:69））的正确行为，
  但与「外部持续追加」叠加成死锁：越超限越不能压缩，越不能压缩越超限。
- 佐证：`memory.jsonl` 末条停在 2026-11-11T08:30（之后没有一次写），`entries.json` 不存在，
  说明这两份文档从那以后就不是插件写路径的产品，而是外部/手写维护的账本。

复现命令（只读，406-12 上跑）：

```
node ~/.agents/evidence/2026-11-29-metacrypto-memory-slim/probe.mjs <project-root> 48000
```

把本目录的 `probe.mjs` scp 过去即可；`measurements.txt` 是 2026-11-29 的冻结读数。

## 2 目标与验收

目标：让两份受注入文档回到读上限以内，从而（a）Pitfalls/Index 重新进提示，（b）整理 pass 恢复运行，
之后由它自己维持在限内。

验收（每条都要现测，不看文档大小猜）：

0. `sectionsFromMarkdown` 对该 `MEMORY.md` 返回四段；当前返回 `undefined`（3 行非 bullet），先按 §3 步骤 0.5 修结构。
1. `probe.mjs` 输出 `cappedDropped 0`。
2. 注入块里四个段落都在（`Project` 可为指针行）。
3. `CONTEXT.md` 长度 ≤ 32,000，`hidden 0`。
4. 下一次整理 pass 不再打印 `the consolidation pass was not run`，且 `memory.jsonl` 的末条时间前进。
5. 抽查 3 条最近纠正：`grep` 在被注入的段落里能命中。

## 3 步骤（先备份，再搬，最后让插件接手）

0. **冻结**：`cp -a .agents/memory /tmp/mcl-memory-before-20261129`，并 `sha256sum` 存档。
0.5. **修结构**（必须先做）：把第 3 行 preamble 的 blockquote 移到 `## Index` 下（直接改成 `- ` 仍会被判
   `entry before heading`），第 48–49 两段散文各加 `- `；修完 `sectionsFromMarkdown` 返回 22 / 234 / 23 / 12
   = 291 条。最小修复集与实测见 `.agents/evidence/2026-11-29-retrieval-preflight/finding.md` §4（行号以
   2026-11-29 的 215,717 字符版本为准，之后会漂）。
1. **CONTEXT.md 瘦身**（152,066 → ≤32,000）：
   - 保留：`## Summary`、`## Key points（本轮新增或改写）`、最近 2–3 个 `## 上一笔：…`、
     最后一个 `## Open tasks（未修 / 待拍板 / 下一件事）`。
   - 搬出：`## 历史轮次摘要（最新在上，逐轮追加…）`（120,433 字符）以及更早的 `## 上一笔：…`，
     追加到已有的 `CONTEXT-LEDGER.md`（同目录，169,774 字节），加一行来源说明。
   - 注意该文档里 `## Open tasks` 标题出现两次；搬走时按**区段整体**搬，别按行首匹配。
2. **MEMORY.md 瘦身**（215,717 → ≤48,000）：
   - 先处理 88 条超过 800 字符的条目（最长 7,474）：拆条或压成「事实 + 指向项目文档的指针」，
     因为单条上限会在渲染时静默截断。
   - 把已结案的 Project 历史与不再生效的 Pitfalls 搬到同目录新建的 `MEMORY-ARCHIVE.md`，
     在原 `## Index` 里加一行指向它；只留仍在生效的约束。
3. **不要手写回 MEMORY.md 之外的新格式**：每步之后在该机器上跑
   `node <profile>/node_modules/dsh-project-context/lib/...` 的
   `sectionsFromMarkdown` + `renderMemoryDocument`（cap 48000）做一次往返，要求字节一致、
   `sectionDropped 0`、`droppedItems 0`、`itemTruncated 0`。
4. **让插件接手**：用户在 406-12 上跑一次 `/memory update`。它会把外部改写 adopt 进 journal，
   并在两份文档都回到限内后真正执行整理。之后检查 `errors.log` 没有新的
   `the consolidation pass was not run`，且 `memory.jsonl` 时间前进。
5. **回归**：第二天再看一次 `probe.mjs`，确认 `cappedDropped` 仍为 0、段落仍齐。

## 4 风险与边界

- **别只抬 `maxMemoryChars`**：闸要求两侧都是零隐藏，`MAX_CONTEXT_CHARS` 写死 32,000，
  只抬记忆上限仍会被 CONTEXT 那一半拒掉。
- **别用插件写路径硬写超限文档**：写路径会用渲染结果覆盖，等于删掉放不下的条目。
  所有搬移先在文件层面完成并做往返验证，再让 `/memory update` 接手。
- **搬走的字节不能丢**：`CONTEXT-LEDGER.md` / `MEMORY-ARCHIVE.md` 是给人看的仓库文件，
  搬完用 `grep -c` 对每条搬走的条目标题核数，并将备份留在 `/tmp` 到验收通过。
- 这不是本仓库的改动：动手在 406-12 上，属于用户的项目与文档；本方案只读测量，不改那边的文件。

## 5 与检索设计的关系

瘦身让 79% 的内容重新可见，是止血；检索层（`docs/retrieval-index-design.md`）解决的是
「文档再大也能按条目定位」，是根治。两者不替代：先止血，再做索引。