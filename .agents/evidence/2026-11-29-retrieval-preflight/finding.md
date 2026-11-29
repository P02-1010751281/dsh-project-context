# 检索层与 406-12 瘦身的预检（2026-11-29）

对象：`docs/retrieval-index-design.md`（候选 A 的预算）与 `.agents/evidence/2026-11-29-metacrypto-memory-slim/plan.md`
（406-12 的执行前提）。只读；读数由同目录 `probe.mjs` 复现，全文见 `measurements.txt`。

## 1 结论先行

1. 406-12 的 `MEMORY.md` **不在插件语法内**：3 行非 bullet（第 3、48、49 行），`sectionsFromMarkdown` 返回
   `undefined`。所以检索目录（A）在该文档上建不起来，plan 的「渲染往返」验证也无法执行——瘦身之前必须先修结构。
2. 读上限的裁剪发生在指针化**之前**：被截掉的尾段连指针行都没有。406-12 的提示里只有 Invariants 正文与
   Project 一行指针，`Pitfalls` 一个字都不出现——模型连「这一段存在」都不知道。
3. A 在本仓 237 条上的成本：`index.json` 45,631 字节（80 字标题）、29,259 字节（60 字子句标题），注入行 87 字符；
   `/memory find` 的 5 行摘要 178–307 字符，5 条全文 642–1,821 字符。

## 2 406-12 现状（cap 48,000，HEAD 的 lib）

| 项 | 读数 |
|---|---|
| `MEMORY.md` | 215,717 JS 字符（215,714 码点 / 360,387 字节） |
| 折叠后 | 45,507 字符，`cappedDroppedChars` 170,209（79%） |
| 注入块 | 40,033 字符，标题只有 `Invariants`，指针行 1 条（`## Project`） |
| `Pitfalls` 在注入块里 | 否（连指针都没有）；`Index` 只作为正文里的词出现 |
| 非 bullet 行 | 3 行：第 3 行（preamble 的 blockquote）、第 48–49 行（两段散文） |
| `sectionsFromMarkdown` | `undefined`；按标题回退只有 4 个段名，没有条目 |
| `CONTEXT.md` | 152,066 字符 → 切片 32,000（隐藏 120,066）→ 注入 31,499 |
| 注入的 CONTEXT 段 | 4 个 `上一笔`、Key points、Open tasks、`历史轮次摘要`（正文在 32K 处被截断，却渲染成正常段落，无标记） |

## 3 机制：指针只对「折叠后仍在的段」生成

`loadMemory`（src/project-memory/load.ts）先按 cap 做 `clipToLineBoundary`；`buildMemoryInjection` 再到
`renderProgressiveBody`（src/project-memory/injection.ts）里按 `spec.pointers` 把段压成一行。裁掉的段不在输入里，
自然没有指针行。两个后果：

- 406-12 的 `Pitfalls` 与 `Index` 整段不可见，且模型不知道它们存在；
- 折叠切口落在 `Invariants` 内部，注入出来的 `Invariants` 看起来是完整段（渲染器不加截断标记）。

## 4 结构修复的最小集（已实测）

- 第 3 行的 blockquote 位于 preamble：直接改成 `- ` 仍会被判 `entry before heading`（`parseStructuralSections`
  要求条目必须在某个 `##` 之后），必须移到某个段下（`## Index` 最合适）或删除；
- 第 48–49 行两段散文各加 `- `，留在 `Invariants` 内；
- 修完：`sectionsFromMarkdown` 解析为 22 / 234 / 23 / 12 = **291 条**；
- 此时若直接 `renderMemoryDocument(sections, 48000)`：正文 47,998 字符、`sectionDropped 1`、
  `droppedItems 188`、`itemTruncated 41`——即「让插件自己写」会丢掉 188 条。先搬出再写不是保守，是必需。

行号以 2026-11-29 的 215,717 字符版本为准，之后会漂。

## 5 目录（A）的读数

| 指标 | 本仓（237 条） | 406-12 修结构后（291 条） |
|---|---|---|
| `index.json`（80 字标题） | 45,631 B | 57,820 B |
| `index.md` | 37,086 B | 47,210 B |
| `index.json`（60 字子句标题） | 29,259 B | — |
| 条目字符 中位 / p90 / 最大 | 188 / 392 / 772 | 294 / 1,906 / 7,472 |
| 超 800 字的条目 | 0 | 88 |
| 标题贴 80 字上限 | 209 / 237 | 290 / 291 |
| 前 80 字内有子句边界 | 168 / 237 | — |

`/memory find` 按正文子串（本仓）：`handoff` 38 命中、`记忆` 24、`git` 21、`cap` 12、`Pitfalls` 5、`406-12` 4、`锁` 3；
5 行摘要 178–307 字符，5 条全文 642–1,821 字符。注入行：长格式 87 字符、短格式 55 字符。

## 6 对设计稿 §7 四条的答复（建议）

1. **只做 A**：正文子串已能把命中缩到 3–38 条，B（bigram + BM25）补的是排序而不是可达性；A 收口后按真实 miss 再定。
2. **预算 200 字符**：实测 87，留英文、复数与计数变化的余量；400 可作为不变量的硬上限。
3. **只打摘要**（段 · id · 标题）：5 条全文 0.6–1.8 KB，而回执折叠成一行（`6ad`）——摘要适合定位，原文交 `read`。
4. **写一行**：失败一次写一行，符合「每条拒绝一行」（`15f`）；不阻塞提示组装。

## 7 对 plan.md 的修正

- 新增步骤 0.5（结构修复，最小集见 §4）与验收 0（`sectionsFromMarkdown` 返回四段）；
- 88 条超 800 字的条目只在文档可解析后才受单条上限约束；现在它们不受（整篇被裁剪，不是按条截断）；
- 修结构后先跑本 probe 的目录段，确认目录能建（§5 的 291 条读数），再搬内容。

## 8 未做与口径

- 未改 406-12 的任何文件；副本在 `/tmp/mcl-20261129`（sha256 见 `measurements.txt`），只读。
- 未实现目录、命令或注入行；设计稿 §7 四条仍待用户裁定。
- 口径：本次用 HEAD 的 `lib/`。与 desktop profile 已装包（`package.json` 报 0.4.3）的 `lib/project-memory`
  逐文件比较，`load` / `injection` / `sections` / `journal` / `document` 等字节一致，只有 `index` / `start` /
  `update` 四个（host 接线）不同，所以读数不依赖版本差。与当天早些时候的封存读数（45,566 / 40,158）相差
  59 / 125 字符，来自两次脚本的口径，不改变三条结论（79% 丢弃、只剩 Invariants、Pitfalls 无指针）。