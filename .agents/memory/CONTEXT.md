# Project Context

Last updated: 2026-12-13T09:39:20.096Z

## Summary

用户在会话末追问「插件适配了吗？project-context 根据新版本更新了吗？」，本会话把这轮 0.3.0-rc.1 兼容工作分成三层回答并完成可执行的部分。①代码适配已做完两处：`src/host/dsh/llm.ts` 改从 `@deepseek-ai/dsh-llm` 包根取 `ReasoningEffortId`（`a806e77`），`src/project-memory/consolidate.ts` 的 `extraCodes` 同时列 `MALFORMED_RESPONSE` 与 `INVALID_TOOL_ARGUMENTS`（`d51fb63`，新用例 `a malformed record_memory reply reported as INVALID_TOOL_ARGUMENTS is retried once without tools`，变异删新码只打红它）。②依赖声明故意没抬：devDependencies 与 peer 仍是 0.2.2-rc.5，只是 peer 下限在 includePrerelease 下已接受新线；抬不抬待用户点头。③运行期仍缺：本机宿主是 0.2.2-rc.5（pid 5809），`/etc/nixos` 那个会话已在 17:26 填掉 pnpmDeps fakeHash、构建出 `dsh-lib-0.3.0-rc.1` 与 `dsh-desktop-0.3.0-rc.1.drv`，正在跑 `nix build .#dsh`（pid 62849）。插件侧已就位：desktop/web pin 都是 `#d51fb63`，两 lock 的 resolution.commit 一致，逐文件 259 files / 0 mismatch，装好的 consolidate.js 里有两个 INVALID_TOOL_ARGUMENTS；记忆文档由插件自己写成 240 条、59,543 字符并被单独提交为 `3bf9988`。门禁（本轮）：typecheck 0、build 0（client.js 83262 B）、test 896 pass / 0 fail、docs:check 137/0、boundary 129/0、labels 240/240、skill-style 0、lib↔src 无漂移；推送两次都被代理 fake-IP 挡、都走 406-12 跳板成功。

## Key points

- `INVALID_TOOL_ARGUMENTS` 是 0.3.0-rc.1 才拆出的错误码（指南 v0.2.3-alpha.2/invalid-tool-arguments-code；经 pi-ai 与 deepseek 适配器抛出），旧线零命中；只放行旧码会让无工具重试在新线静默消失、整个 pass 失败，提交 `d51fb63`。
- `dsh-llm/brand` 子路径在 0.3.0-rc.1 的 exports 被删（成员仍在包根），改为包根导入 `a806e77`；同批删掉的 `dsh-commands/brand`、`dsh-session/{fork,surface}` 本包不用。
- 预检方法：076 候选树从 npm 装（store 里当时没有候选线），78 份中间版本升级指南取 description 建清单、再拿指南点到的 API 名撞 src/client，撞中的才读正文；本轮只撞出 INVALID_TOOL_ARGUMENTS 一处，413/`tools: []` 属误报。
- 核对后判定不用改的运行期面：`HTTP_413` 仍在 deepseek 适配器、`model-call.ts` 本来就省略 tools、投影 snapshot / sessionActivities / tools-pre-execute parent / agents.create agentPreset / remote.workspaceFiles 对我们零命中或只类型面。
- 门禁（2026-12-13）：typecheck 0、build 0（client.js 83262 B）、test 896 pass / 0 fail、docs:check 137/0、boundary 129/0、labels 240/240、skill-style 0、lib 与 HEAD 一致。
- 提交：`a806e77` fix(host)、`d51fb63` fix(memory)、`3bf9988` docs(memory)（记忆 240 条无丢失）；两次推送都被 `Connection closed by 198.18.0.179` 挡，走 406-12 跳板成功。
- 两个 profile pin 都抬到 `#d51fb63…`（不是最新 3bf9988，因为后者只动 .agents/，包 files 不含它）；备份 `/tmp/pin-backup-1726/`；两 lock resolution.commit 一致，逐文件 sha256 各 259 files / 0 mismatch，`lib/client.js` 三处同哈希。
- 本机宿主仍是 0.2.2-rc.5（pid 5809，16:46:57 启动）；`/etc/nixos` 已构建 dsh-lib-0.3.0-rc.1 与 dsh-desktop drv，`nix build .#dsh` 在跑（pid 62849）——那棵树不是本会话的。
- CHANGELOG 未发布段与 `docs/development.md` 的 host 值依赖段落已同笔更新；证据在 `.agents/evidence/2026-12-13-dsh-030rc1-api-compat/`（README、mk-probe.mjs、logs/results.txt）。
- 自动交接：本会话上下文 157,179 / 1,048,576（15%）已越 157,000 膝点，但宿主判定没有足够旧内容可丢而跳过交接。

## Open tasks

- 待用户裁定：是否现在把 `devDependencies` 的 dsh 包抬到 0.3.0-rc.1（倾向等宿主 switch 之后一次做，peer 下限可留 `>=0.2.2-rc.5`）。
- 宿主 switch + 重启后按运行期清单验证：cordis 监听器移除/emit 聚合、client 动态插件包、bundle 行选择、投影 snapshot、与压缩的交互——类型检查与 grep 都证明不了这些。
- 宿主升级本身属 `/etc/nixos` 那个会话；switch 由用户执行，重启只属于用户。
- 记忆治本仍是 Batch AD：`docs/batch-ad-memory-mechanism-spec.md` 的 AD0 冻结数据模型与迁移/拒绝语义 → AD1 操作日志 → AD2 档案读取 → AD3 核心/档案与两个预算 → AD4 提示词。
- 406-12：该机 `cordis.patch.yml` 仍是 `maxMemoryChars: 48000`，宿主重启后需在同机跑一次 `/memory update` 让插件 adopt 外部改写，再验 `/memory find handoff` 与提示末尾目录行。
- 待用户决定：是否跑 `/autolearn bind` 给未建基线的技能补基线（只让将来的删除可判）。
- 待用户裁定：`rejectCandidate` 无拒绝账本（被拒主题下次会重新提议）是否补一条拒绝记录。
- 待用户裁定：是否做 `/memory doubt`/`retire` 之外的批量入口。
- 技能语料剩余项：白话书面语仍只能靠审查；「简洁」只有上限；技能仍平铺无族入口；`references/` 通道已建（`75c78ee`）但尚未把任何技能正文迁进去。
- 召回缺口：`bb6`/`c95` 的正文措辞缺口；`RETRIEVAL_FIND_LIMIT` 5 是否放宽到 10–20；是否给 `MEMORY_KEEP_RULE` 补独立用例。
- desktop profile 的 `created-plugins/5f035490-…` 与 `.dsh-created-plugins/` 源目录已无引用、保留着；是否删除待用户决定。
- subagent-codex 的 pin 失效（`auto/claude-opus-5-5` 不在网关目录），是否改钉属用户决定，按 `- id: subagent-codex` 键定位。
- SH-10 接线前仍差：真实 performHandoff/scheduleRetirement 与压缩的端到端交叠、压缩后 gate 重算、自动压缩三条路径、其余五个 ManualCompactionError 码。
- 如需第二份独立 AD 评审：`opus-review` 失败，可换 Sonnet 5.5 或 Kimi K3.1 Pro。
- 待裁定的小项：`--verify-only` 回落到 19387 的假失败是否写进 docs/；`subagent-claude-code` 的 store 路径缺失改 profile 还是重建 store；406-12 的 `MEMORY-ARCHIVE.md`/`CONTEXT-LEDGER.md` 是否进那个项目的 git。

<!-- latest-session-title: dsh 0.3.0-rc.1 兼容：代码两处已适配，依赖声明与运行期验证待定 -->
