# 记忆「短句 + 索引」的效果实验（2026-11-29）

问题：把长条目压成一句结论 + 指针，能不能把每轮注入从 39.5 K 字符降下来，同时不丢事实。
读数由同目录三个脚本复现（`1-candidates.mjs` 选条目并判「细节是否已有归属」，`2-shorten.mjs`
做替换并验往返，`3-verify.mjs` 走插件的 `loadMemory` / `renderMemoryDocument`），全文见
`measurements.txt`。

## 1 结论先行

1. **「截到首句」可行但不安全**：237 条 51,616 字符，每条切在第一处 `。`/`；` 之后，注入
   39,529 → 23,525（−16,004，−40%），但反引号字面量 + 数字从 1,198 掉到 786（−412，34%）——
   丢的正是 `~/.dsh/profiles`、`git ls-remote`、`file:`、`@deepseek-ai/*`、`DSH-AV/.dsh-sec` 这类判据。
2. **长条目的细节大多没有别的家**：≥375 字符的条目 25 条、11,414 字符；其中 11 条（5,277 字符）
   带的字面量在整个 `.agents/skills/` + `docs/` 里一次都不出现——它们自己就是那份事实的唯一副本。
   只有 3 条在正文里点名了一个归属文件（`docs/batch-ac-settings-split-spec.md`、`docs/architecture.md`、
   `.agents/skills/dsh-command-receipt-localization/SKILL.md`）。
3. **因此按「一句结论 + 指针」能安全压缩的只有少数**，且省下来的未必是注入：`Project` / `Index`
   本来就只有一行指针，压缩它们对每轮注入零收益。

## 2 已做的那两条与实测收益

| 条目 | 段 | 之前 | 之后 | 依据 |
|---|---|---|---|---|
| `5d1`（设置拆分 spec 的六条裁定与实现面） | Project | 553 | 359 | 细节在 `docs/batch-ac-settings-split-spec.md` §8.3/§8.4；六个拍板点只留指针 |
| `6d1`（2c-1 设置端口落地） | Invariants | 395 | 304 | 细节在 `docs/host-context-2c1-settings-port-spec.md`；保留 `SettingsPort.current(): unknown` 等判据字面量 |

文档 53,998 → 53,713 字符（−285）；**每轮注入 39,548 → 39,457（−91）**。差的 194 字符全落在
`5d1` 所在的 `Project` 段——它本来就不进提示（`6d1` 省的 91 字符全部计入注入）。这条读数本身就是结论：**只有 `Invariants` / `Pitfalls`
里的条目能换注入。**

## 3 为什么没有把 24 条都压掉

- 11 条长条目把事实唯一地握在自己手里；压缩它们要么丢字面量，要么先给每条写一个归属文档——
  那是内容迁移（写 11 份文档/技能正文），不是压缩。
- 剩下 14 条虽只有 1–2 个字面量无处安放，但把 1–2 个保留在句子里之后，可省的只是连接词与铺垫，
  按本文第 2 节的实测，收益在几十到一两百字符量级。
- 仓库自己的既定裁定（记忆条目 `614`）已写明：合并同义重述最便宜，措辞压缩最弱，指针化要先把
  字面量搬进目标；本次实验把「先搬」这一步的规模量出来了——25 条里 11 条需要先建归属。

## 4 验证

改完按 `dsh-project-memory-cap-guard` 的口径复验（`3-verify.mjs`）：

```
fileChars 53713 / loadedChars 53713 / same true
cappedDropped 0 / truncated false
roundtrip true / sectionDropped 0 / droppedItems 0 / itemTruncated 0
entries 239 / injectedChars 39457
```

## 5 下一步（若要把注入真正降下来）

只有两条路，都不是编辑技巧：

1. **内容迁移**：给 11 条「唯一副本」的长条目各建归属（写进对应技能或 `docs/`），再把条目压成一句
   + 指针。按 11 条约 5.3 K 字符估，注入最多降到约 34 K。
2. **改注入策略**：把 `Pitfalls` 整段降为指针（注入约 −17 K），代价是召回从「必然看到」变成实测
   前 5 命中 8/12——需要先做检索质量的三个前置（标题派生、中英词表、截断 5→10），见
   `.agents/evidence/2026-11-29-index-retrieval-quality/finding.md`。
