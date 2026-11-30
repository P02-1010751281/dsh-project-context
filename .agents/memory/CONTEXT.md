# Project Context

Last updated: 2026-11-30T06:18:36.772Z

## Summary

本会话从 session-9ed2f243 续接。前半（用户已批准的两件事）已完成并推送：补回上一 pass 丢掉的 39 个反引号字面量（`a4478b1`）与应用标签硬格式补丁（`2a231d7`，`MEMORY_LABEL_RULE` 增「保留条目也重标」、`MEMORY_KEEP_RULE` 改「保事实不保字节」、新增 `NO_OP_RULE`）。本轮把两个 profile 的 pin 从 `62c0f97` 抬到 `2a231d7`，用各自 store 里的 pnpm 11.27.0 重装（desktop 12.9 s、web 0.94 s），`lib/` 两侧各 257 个受跟踪文件逐个 sha256 对 `git show 2a231d7:<path>` 全等、0 不匹配；`pnpm-lock.yaml` 只有 4 处 hunk / 8 行、全是同一 sha 的替换，无别的包变动；备份为 `package.json.bak-20261130-1100-pin2a231d7` 与同后缀的 `pnpm-lock.yaml.bak`。`lib/client.js` 两侧 sha256 与仓库副本一致（`fe2817e5…`），客户端无变化。已在装好的模块里现读 `lib/project-memory/prompt.js` 四个读数：`labelRuleCarryOver` / `keepRuleFactsNotBytes` / `noOpInRulesArray` 全为 true、`rulesCount: 17`，证明新提示进了安装副本。期间发现宿主在 11:03:44 用旧代码（`62c0f97`）跑了一次整理并落盘：`MEMORY.md` 51,524 → 52,238 字符、条目 240 → 243、标签合规 7/240 → 11/243；`errors.log` 该批只有 CONTEXT 的 22 条字面量 churn 行，没有 MEMORY 的字面量丢失行，三条 `memory regression` 是开头改写导致的 `removedSectionEntries` 噪声（已知 `e46`）。这批改动提交为 `897a1eb docs(memory): land the pass that labelled its own new entries` 并推送，`HEAD == origin/main == 897a1eb`，工作树干净；该提交只动 `.agents/memory/`，所以 pin 指 `2a231d7` 仍正确、不必跟抬。用户随后重启了宿主（新进程 141660，11:08:19 启动，加载 `2a231d7` 的 lib）并在 11:12:08 跑了 `/memory update`，标签硬格式首次真实生效：243 条里 230 条一次改成标签开头（旧代码那轮只有 11/243）；但模型整条丢了 `dd3`（交接自动触发）连同它的 `/handoff threshold 0.4`、`nothing-to-drop` 两个字面量，而 `missing-literals` 只报 2、照样落盘。按 HEAD 逐条复验后经插件自己的写路径补回该条并缩短 12 条超 20 字符的标签，现 243/243 全合规、对 HEAD 0 字面量丢失（1021 → 1024，新增 3 条全来自新条目 `a69`）。探针踩到一个新坑：profile 的 `node_modules` 只有 peer 依赖，导入已装 `lib/host/dsh/types.js` 会 `ERR_MODULE_NOT_FOUND: Cannot find package '@deepseek-ai/dsh-session'`，核对已装内容要读文件字节或只导入无宿主 import 的模块。

## Key points

- 已推送四笔：`5d33b2b`（标签渗透读数）、`a4478b1`（补回 39 个字面量）、`2a231d7`（标签硬格式 + no-op 规则）、`897a1eb`（落 11:03:44 那次 pass 的产物）；本轮 pass 产物、`dd3` 补回与 12 条标签缩短在同一笔 `docs(memory)` 里，提交号现读 `git log -1 --oneline`。
- 两个 profile 现钉 `2a231d74f8ac6c8a5dc79bb96391e874757e51bb`（desktop `package.json:20`、web `:18`），lockfile `resolution.commit` 同步；257 文件逐文件 sha256 全等，所以所装字节 = `2a231d7` 的 `lib/`。
- `2a231d7..897a1eb` 只动 `.agents/memory/{MEMORY.md,CONTEXT.md}`（27 增 25 删），`git diff --name-only 2a231d7 897a1eb | grep -E '^(lib|src|client|scripts)/'` 为 0，所以 pin 不必再抬。
- 装好的提示副本实测：`labelRuleCarryOver true`、`keepRuleFactsNotBytes true`、`noOpInRulesArray true`、`rulesCount 17`；`lib/client.js` 两侧 sha256 `fe2817e5e43e61ccf126f1878bf616526b46cfb1643d905e83cd0eb86513bd02` 与仓库一致。
- 11:03:44 那次 pass（旧代码）读数：`MEMORY.md` 52,238 字符、243 条目、标签合规 11/243、cap 60,000 余量 7,762；无 MEMORY 字面量丢失行，CONTEXT 有 22 条 churn。
- 11:12:08 那次 pass（新代码）读数：`pnpm check:memory-labels` 230/243（合规数从 7 直接到 230），`git diff --numstat .agents/memory` 为 `MEMORY.md` 233/234、`CONTEXT.md` 16/18，`errors.log` 报缺失字面量 2、`memory regression` 179 条、CONTEXT churn 43。
- 179 条 regression 里只有 `dd3` 是真的：条目 id 是判定「条还在不在」的硬凭据（本轮 id 集合只少了 `dd3`），只读字面量数会被「引号风格与开头改写」的假丢失盖住——这就是 `e46` 说计数要当噪声读，但噪声里仍可能藏一条真丢失。
- 抬 pin 的安装噪声属既有状态：`Installing a dependency from a non-existent directory: …/subagent-claude-code` 与 peer 警告；PATH 上 pnpm 是 12.9.0，必须用 store 里的 11.27.0。
- 宿主现为 141660（11:08:19，`nix-project/y3bas851…-dsh-desktop-0.2.2-rc.5`），`/etc/nixos/scripts/dsh-desktop-restart.sh` 在 dsh 会话里 rc=3，重启属用户动作。

## Open tasks

- 验收剩余一项：确认驻留宿主加载的确实是 `2a231d7`（读驻留模块源码或比对已装 `lib/` 的 sha256），不能只凭启动时间。
- 本节由人工在 11:12:08 pass 之后改写（那次 pass 看不到重启已发生）；下一轮 pass 会用自己的 Summary 覆盖它，届时核对是否仍准确。
- 判 `errors.log` 有无新失败签名按行首时间戳 grep，不在会话回显里数；开头改写造成的 `memory regression` 行当噪声读。
- 决定是否给 `MEMORY_KEEP_RULE` 的措辞补一条独立用例（M3 变异全绿的空缺，已在 CHANGELOG 记录）。
- 形态裁定待用户：是否接受全指针化（内联注入降到约 10K 字符、记忆变按需检索），前置是检索质量。
- 召回缺口：`bb6` 与 `c95` 的查询词不在正文；`/memory find` 的 `RETRIEVAL_FIND_LIMIT` 5 是否放宽到 10–20 仍待裁定。
- 侧车标题设计搁置：只有首句标签被证明守不住预算或保真时才做，届时标题元数据放 journal、`index.json` 仍是可弃投影、正文不动、`tidFor`/`stampEntryIds` 不碰，并先给 `searchMemory` 加读取路径。
- 406-12：宿主重启后需在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 与提示末尾目录行。
- subagent-codex 的 pin 失效（`auto/claude-opus-5-5` 不在网关目录 `~/.codex/magpie-models.json`），是否改钉属用户决定，按 `- id: subagent-codex` 键定位。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 回滚/备份件确认无碍后清理：`/tmp/mem-headroom-20261129`、`/tmp/pin-backup-20261129`、406-12 `/tmp/mcl-memory-before-20261129`、`.bak-20261124-*`、`/tmp/vendor-0.4.3-tgz`、四个 `*.bak-20261130-1100-pin2a231d7`、`/tmp/prompt-label-rule.patch`。
- 待裁定：`--verify-only` 回落到 19387 的假失败是否写进 docs/；`subagent-claude-code` 的 store 路径缺失改 profile 还是重建 store；406-12 的 MEMORY-ARCHIVE.md / CONTEXT-LEDGER.md 是否进那个项目的 git。

<!-- latest-session-title: 标签硬格式生效：243/243 合规，补回被整条丢掉的 dd3 -->
