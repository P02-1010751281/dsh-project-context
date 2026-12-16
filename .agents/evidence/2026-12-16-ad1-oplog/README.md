# Batch AD1 操作日志 — 证据（2026-12-16）

实现依据：`docs/batch-ad-memory-mechanism-spec.md` §9（AD0 冻结稿，提交 `832e3aa`）。

## 落地文件

- `src/project-memory/oplog.ts`（新）：v1 记录类型、fold（views/tiers/aliases/tombstones）、原子校验与拒绝词表、snapshot 序列化/反序列化、`opsFromDocument`、`materializeDraftOps`。
- `src/project-memory/ops-tool.ts`（新）：operation 形状的 `record_memory` 工具（strict schema）与 `draftFromOpsToolArgs`。
- `src/project-memory/journal.ts`：batch/snapshot 解析（未知 op/v 计 `unsupported-record`）、v1 折叠、`snapshot` 轮转保真、`appendMemoryBatch`/`appendMemorySnapshot`。
- `src/project-memory/record.ts`：`recordMemoryOps`、`recordWithOps`（op 路径）、v1 存在时旧式整篇写入拒绝 `legacy-write-refused`。
- `src/project-memory/consolidate.ts` / `reply.ts` / `prompt.ts`：`memoryOpLog` 打开时工具换成 ops 形状，materialize 后走既有损失闸/退休管线；写端 diff 成 batch；被显式 retire/merge 掉的条目不再被回填闸当丢失。
- `src/project-memory/update.ts` / `report.ts`：新状态 `write-refused` 与 `writeRefused` 回执。
- `src/shared/config.ts` / `settings.ts` / `client/card-fields.ts` / `client/locales.ts`：新键 `memoryOpLog`（默认 false，记忆卡片）。
- `test/memory-oplog.test.mjs`（新，29 条）。

## 变异矩阵（每条经 `pnpm build` 编译并确认进入 `lib/` 后跑 `node --test test/memory-oplog.test.mjs`）

| # | 变异 | 结果 | 变红用例 |
|---|---|---|---|
| 1 | `record.ts` 的 v1 守卫 `options.opLog !== true` 改成 `=== true` | killed | `a journal that already holds v1 records refuses a legacy whole-document write by name` |
| 2 | `journal.ts` 未知 op 的 `unsupported += 1` 改成 `damaged += 1` | killed | `the parser counts an unknown operation or version as unsupported, not damaged` |
| 3 | `oplog.ts` 的 add 忽略记录 id，改用 `mintEntryId(body.text, …)` | killed | `an add operation keeps the id recorded in the batch and replay never re-mints it` 等 |
| 4 | `oplog.ts` `cloneState` 直接返回入参 | killed | `a batch is atomic: a failing later operation leaves the earlier ones unapplied` |
| 5 | `oplog.ts` `applyMemoryBatch` 的 `itemTruncated > 0` 改成 `> 99` | killed | `a batch whose core view would render lossily is refused whole` |
| 6 | `journal.ts` 轮转记录 `op:"snapshot"` 改写成 `op:"replace"`（首次 `op:"replace"` 且去掉 `snapshotStateOf` 的变异因 TS6133 编译失败，已作废并重塑） | killed | `rotation collapses a v1 journal into a snapshot whose fold matches the original state` |
| 7 | `oplog.ts` 旧 `replace` 的 v1 折叠丢掉 archive 条目 | killed | `a legacy replace in a v1 journal replaces only the core view`；`an external edit adopted into a v1 journal still replaces only the core view` |

还原方式：变异前 `cp -a src /tmp/src-ad1-snapshot` 并导出 `sha256sum` 清单；每个变异后用哈希校验的副本还原，`sha256sum -c --quiet` rc=0；最终 `pnpm build` 后确认 `lib/` 中 0 个变异标记，全门禁复跑。

## 最终门禁（2026-12-16）

- `pnpm typecheck` rc=0
- `pnpm build` rc=0（`lib/client.js` 83973 bytes）
- `pnpm test` rc=0（930 pass / 0 fail）
- `pnpm boundary:check` rc=0（132 source file(s), 0 failure(s)）
- `pnpm docs:check` rc=0（137 item(s), 0 failure）
- `pnpm check:memory-labels` rc=0（249/249 compliant）
- `pnpm check:skill-style` rc=0（51 skills, 0 violations）
