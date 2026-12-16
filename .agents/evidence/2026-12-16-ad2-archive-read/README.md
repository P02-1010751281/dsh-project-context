# Batch AD2 证据：档案读取路径（2026-12-16）

对象：`/memory find` 与 `/memory show <id>` 覆盖核心+档案、目录 v2 从两份视图重建、过期退化、档案条目可经
`/memory retire` 退役。实现见 `src/project-memory/views.ts`、`retrieval.ts`、`report.ts`、`reconcile.ts`、
`start.ts`、`oplog.ts`（`resolveAliasId`）；用例 `test/memory-views.test.mjs`（13 条）与
`test/retrieval-index.test.mjs` 的版本/tier/回执行同步更新。

## 变异轮

方法：`src/` 只改一处 → `pnpm build`（编译通过、突变标记出现在 `lib/`）→ 跑负责该行为的套件 → 从
`/tmp/ad2-src`（`/tmp/src-ad2.sha256` 逐文件 sha256 清单）还原并校验 → 最终重建后 `lib/` 中突变标记为 0。

| # | 变异（src） | 进入 lib 的标记 | 变红的具名用例 |
|---|---|---|---|
| 1 | `catalogFromViews` 只遍历 core 行 | `retrieval.js`：`views.entries.filter(... tier === "core")` | `the catalog is rebuilt from both views and includes archive-only entries` 等 3 条 |
| 2 | `searchMemory` 只搜核心条目 | `retrieval.js`：`outcome.views.entries.filter(... tier === "core")` | `the catalog is rebuilt from both views and includes archive-only entries`、`the registered /memory command routes show, and find prints the tier of an archive hit` |
| 3 | `catalogStateSync` 的 `sourceMtime` 只取文档 mtime | `retrieval.js`：`const sourceMtime = documentMtime;` | `a journal newer than the catalog makes it stale and drops the injected line` |
| 4 | `findViewEntry` 只匹配核心条目 | `views.js`：`entry.tier === "core" && entry.id === resolved` | `show reads an archived entry and resolves a merge alias`、`a journal newer than the catalog ...`、`the registered /memory command routes show ...`、两个档案退休用例 |
| 5 | `resolveAliasId` 只在链尾返回原 id | `oplog.js`：`if (next === undefined) return id;` | `show reads an archived entry and resolves a merge alias`、`show resolves transitive aliases and refuses an alias cycle as ambiguous`、`the registered /memory command routes show ...`、`a retire by a merge alias resolves to the surviving archive entry`、`a retire by an alias resolves to the live core entry when the operation log is on` |
| 6 | 档案退休写入错误的 id | `reconcile.js`：`op: "retire", id: "000"` | `retiring an archive entry writes a retire op and leaves the core render byte-identical`、`a retire by a merge alias resolves to the surviving archive entry` |
| 7 | `parseCatalog` 对无 `tier` 行返回空目录而不是 `undefined` | `retrieval.js`：`return { version: RETRIEVAL_INDEX_VERSION, entries: [] };` | `the same document serializes to the same bytes, and the stored catalog parses back` |

每个变异均 `pnpm build` rc=0（编译通过），标记 grep 命中于 `lib/`，对应具名用例变红；还原
`sha256sum --quiet -c /tmp/src-ad2.sha256` rc=0，重建后 `grep` 标记零命中。

## 门禁

见本次交付的最终汇报（typecheck/build/test/boundary/docs/labels/skill-style 与两个 profile pin 的逐文件
sha256 核对）。
