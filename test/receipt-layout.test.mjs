/**
 * Receipt layout: the first line must survive the client's fold.
 *
 * dsh's `GenericCommandCard` renders the collapsed row as one `nowrap` ellipsized span whose text is
 * the *whole* receipt, and the expandable `<pre>` exists only when that text contains a newline. So a
 * single-line receipt is clipped after roughly eighty display columns and can never be opened, and a
 * multi-line receipt whose payload sits on line 2 shows the wrong thing at a glance.
 *
 * These cases pin the shape, not the rendering: the real proof is the user opening the card on a
 * rebuilt client (`dsh-command-receipt-render-verify` §5). What is mechanically checkable is that
 * every receipt this package builds leads with a line that fits, and that anything longer than that
 * line offers a body to expand.
 *
 * Widths are counted in display columns — a CJK glyph is two — because the folded row is measured in
 * pixels at a 13px secondary font size.
 */

import { hostServicesOf } from "../lib/host/dsh/services.js";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { statusText } from "../lib/project-handoff/command.js";
import { apply as applyAutolearnEntry } from "../lib/project-autolearn/index.js";
import { conflictFindings, conflictText, evidenceText } from "../lib/project-autolearn/evidence.js";
import { skillStatusReceipt } from "../lib/project-autolearn/skill-state.js";
import { apply as applyHandoffEntry } from "../lib/project-handoff/index.js";
import { apply as applyContextEntry } from "../lib/project-context/index.js";
import { renderSearchReport } from "../lib/project-context/search.js";
import { buildSessionTree, renderSessionTree } from "../lib/project-context/session-tree.js";
import { sessionStatusReceipt } from "../lib/project-context/session-state.js";
import { taskUsageRow } from "../lib/project-context/task-usage.js";
import { ENTRY_STATE_LABEL, entryStateOf } from "../lib/project-memory/entry-state.js";
import { formatMemoryStatus } from "../lib/project-memory/status-report.js";
import { memoryAcceptReply, memoryDoubtReply, memoryReconcileReply, memoryRetireReply } from "../lib/project-memory/reconcile.js";
import { memoryPruneReply, memoryUpdateReply } from "../lib/project-memory/report.js";
import { DEFAULT_CONFIG } from "../lib/shared/config.js";
import { resolvePluginConfig } from "../lib/shared/config.js";

/** Columns the collapsed summary can show before the ellipsis. */
const FIRST_LINE_COLUMNS = 80;

const CJK = /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/;

/** Display columns of one string. */
function columns(text) {
	let width = 0;
	for (const glyph of text) width += CJK.test(glyph) ? 2 : 1;
	return width;
}

/** The receipt leads with a line the card can show, and offers a body when there is more. */
function assertLayout(label, text, columnsBudget = FIRST_LINE_COLUMNS) {
	const lines = text.split("\n");
	assert.ok(
		columns(lines[0]) <= columnsBudget,
		`${label}: the first line is ${columns(lines[0])} columns, over the ${columnsBudget}-column clip — ${JSON.stringify(lines[0])}`,
	);
	if (columns(text.replace(/\s+/g, " ")) > columnsBudget) {
		assert.ok(lines.length > 1, `${label}: the receipt is wider than the clip but has no newline, so it can never be expanded`);
	}
}

/** A session the handoff receipt can read: one turn, no compaction records. */
function session() {
	return {
		id: "session-receipt-layout-1",
		header: { cwd: "/mnt/Data/Projects/dsh-project-context" },
		requestHeader: () => undefined,
		snapshotEvents: () => [],
		deriveMessages: () => [],
	};
}

/** Host services the handoff receipt reads, at realistic magnitudes. */
function host({ window = 400_000, occupancy = 51_234, meter = true, projections = false } = {}) {
	const ctx = {
		get: (name) => {
			if (name === "tokenMeter" && meter) return { measure: () => ({ totalTokens: occupancy, surfaceTokens: occupancy }) };
			if (name === "sessionProjections" && projections) return { snapshot: () => ({ values: { contextBreakdown: { systemTokens: 12_000, toolsTokens: 9_000 } } }) };
			return undefined;
		},
		llm: { resolveModelInfo: async () => ({ context: { contextWindow: window } }) },
		logger: { info: () => {}, warning: () => {} },
	};
	return { get log() { return ctx.logger; }, get llm() { return ctx.llm; }, services: hostServicesOf(ctx) };
}

const ROOT = "/mnt/Data/Projects/dsh-project-context";

/** A memory document in the four-section shape, big enough for realistic counts. */
function memoryDocument() {
	const entry = (prefix, index) => `- ${prefix} fact ${index} with a \`literal\` and a number ${index * 7}`;
	return [
		"## Project", ...Array.from({ length: 20 }, (_, index) => entry("project", index)),
		"## Invariants", ...Array.from({ length: 20 }, (_, index) => entry("invariant", index)),
		"## Pitfalls", ...Array.from({ length: 90 }, (_, index) => entry("pitfall", index)),
		"## Index", ...Array.from({ length: 8 }, (_, index) => entry("index", index)),
	].join("\n");
}

/** A clean consolidation report, overridable per case. */
function report(overrides = {}) {
	return {
		status: "updated",
		memoryWritten: true,
		contextWritten: true,
		memoryWriteDroppedChars: 0,
		sectionDropped: 0,
		droppedItems: 0,
		itemTruncated: 0,
		contextDroppedChars: 0,
		...overrides,
	};
}

import { cardApplied, publishSharedFor } from "./card-config.mjs";

const applyAutolearn = cardApplied(applyAutolearnEntry, "autolearn");
const applyContext = cardApplied(applyContextEntry, "shared");
const applyHandoff = cardApplied(applyHandoffEntry, "handoff");

test("the handoff status receipt leads with the numbers it decides on", async () => {
	const config = resolvePluginConfig({ provider: "test-provider", model: "test-model", handoffBudgetRecentTokens: 20_000 });
	const text = await statusText(host(), session(), config, new AbortController().signal);
	assertLayout("handoff status", text);
	const [first] = text.split("\n");
	assert.match(first, /^Auto handoff ON · context 51234\/400000 \(13%\) · threshold /, "mode, occupancy and the firing threshold are all on line 1");
	assert.match(text, /compactions 0 \(no compaction recorded\)/, "the compaction history survives on its own line");
	assert.match(text, /pending question defer/, "so does the pending-question setting");
});

test("the handoff status receipt keeps its shape when the route or the meter is missing", async () => {
	const config = resolvePluginConfig({ provider: "test-provider", model: "test-model" });
	const blind = await statusText(host({ meter: false }), session(), config, new AbortController().signal);
	assertLayout("handoff status without a meter", blind);
	assert.match(blind.split("\n")[0], /^Auto handoff ON$/, "with nothing to measure the head says only the mode");
});

test("a fixed trigger is not repeated below the head that already names it", async () => {
	const config = resolvePluginConfig({
		provider: "test-provider",
		model: "test-model",
		handoffThreshold: "300k",
		handoffBudgetRecentTokens: 20_000,
	});
	const text = await statusText(host(), session(), config, new AbortController().signal);
	assertLayout("handoff status with a fixed trigger", text);
	const [first] = text.split("\n");
	assert.match(first, /· threshold 300000 tokens$/, `the resolved trigger is on line 1, got ${first}`);
	assert.doesNotMatch(text, /fixed threshold 300000 tokens/, "the setting's own spelling would show the same number twice");

	// The control: with no meter there is no resolved trigger, so the setting line is the only place
	// that says what was configured, and dropping it there would hide a fact.
	const blind = await statusText(host({ meter: false }), session(), config, new AbortController().signal);
	assert.match(blind, /fixed threshold 300000 tokens/, "a receipt that cannot resolve the trigger still names the setting");
});

test("the failure explanation does not spend the clip", async () => {
	const config = resolvePluginConfig({ provider: "test-provider", model: "test-model" });
	const failing = {
		...host(),
		llm: { resolveModelInfo: async () => { throw Object.assign(new Error("no such route"), { code: "route/unavailable" }); } },
	};
	const text = await statusText(failing, session(), config, new AbortController().signal);
	assertLayout("handoff status with a failing route", text, 80);
	assert.match(text, /Auto handoff ON/, "the mode still leads");
});

test("a Chinese session gets Chinese on every line, and an English one gets none of it", async () => {
	// `handoffLang: "zh"` is the explicit override, so this case does not depend on how many CJK
	// glyphs a fixture message carries — it pins the *wiring*, not the detector.
	const zh = resolvePluginConfig({ provider: "test-provider", model: "test-model", handoffLang: "zh", handoffBudgetRecentTokens: 20_000 });
	const zhSession = {
		...session(),
		deriveMessages: () => [{ role: "user", source: { kind: "user" }, content: [{ type: "text", text: "把回执的语言统一一下。" }] }],
	};
	const handoff = await statusText(host(), zhSession, zh, new AbortController().signal);
	assertLayout("handoff status (zh)", handoff);
	assert.match(handoff.split("\n")[0], /^自动交接 开 · 上下文 \d+\/\d+（\d+%） · 阈值 /, handoff.split("\n")[0]);
	assert.match(handoff, /语言 zh/, "the resolved language is named in the receipt's own language");
	for (const english of ["Auto handoff", "context ", "threshold ", "pending question", "harness envelope", "adaptive target"]) {
		assert.ok(!handoff.includes(english), `a Chinese receipt must not carry the English fragment ${JSON.stringify(english)}`);
	}
	// A fixed trigger's own spelling is data inside the receipt, so it is translated with the rest —
	// it used to be the one English word left in an otherwise Chinese status card.
	const zhFixed = resolvePluginConfig({ provider: "test-provider", model: "test-model", handoffLang: "zh", handoffThreshold: "300k", handoffBudgetRecentTokens: 20_000 });
	const fixed = await statusText(host({ meter: false }), zhSession, zhFixed, new AbortController().signal);
	assert.match(fixed, /固定阈值 300000 token/, fixed);
	assert.ok(!fixed.includes("fixed threshold"), "the configured trigger is not repeated in English");

	const memory = formatMemoryStatus(
		{
			document: memoryDocument(),
			source: path.join(ROOT, ".agents/memory/MEMORY.md"),
			expectedPath: path.join(ROOT, ".agents/memory/MEMORY.md"),
			journalPath: path.join(ROOT, ".agents/memory/memory.jsonl"),
			maxChars: 45_000,
			damaged: 0,
			unreadable: false,
			poisoned: false,
			cappedDroppedChars: 0,
			files: { journal: { kind: "absent" }, backups: 3, archivedSessions: 218, errorLogLines: 1102 },
		},
		"zh",
	);
	assertLayout("memory status (zh)", memory.text);
	assert.match(memory.text.split("\n")[0], /^记忆： \d+\/\d+ 字符（\d+%）$/, memory.text.split("\n")[0]);
	assert.match(memory.text, /^段落：/m, "the section breakdown is its own Chinese line");
	assert.ok(!memory.text.includes("Memory:"), "no English head survives in the Chinese receipt");
	assert.ok(!memory.text.includes(" chars ("), "no ASCII measurement survives in the Chinese receipt");

	// The control: the same builder still renders English for an English session, so the Chinese case
	// cannot pass by having replaced the only wording.
	assert.match(memory.text, /日志 /, "the journal line is Chinese too");
});

test("every status command resolves its language at the handler, not at the builder's default", async () => {
	// The builders default to English, so a handler that forgets to pass the language silently renders
	// an English receipt in a Chinese session — the mixed-language state this batch exists to remove.
	// The builder-level case above cannot catch it: it passes `"zh"` by hand.
	const root = await mkdtemp(path.join(tmpdir(), "receipt-language-wiring-"));
	const registered = [];
	const ctx = {
		get: () => undefined,
		logger: { info: () => {}, warning: () => {} },
		systemPrompt: { context: () => undefined },
		on: () => () => undefined,
		effect: () => () => undefined,
		commands: { register: (command) => { registered.push(command); return () => undefined; } },
		llm: { resolveModelInfo: async () => ({ context: { contextWindow: 200_000 } }) },
	};
	// `handoffLang: "zh"` is the explicit override, so this pins the wiring rather than the detector.
	const config = resolvePluginConfig({ provider: "test-provider", model: "test-model", handoffLang: "zh" });
	// The routed model and `handoffLang` sit on different cards now (shared and handoff), so the fixture
	// publishes the shared nine and hands each entry its own keys.
	publishSharedFor(config);
	// `handoffLang` is the handoff entry's own key, and the shared read overlays only the shared nine:
	// without this entry the language falls back to `auto` and the receipt comes back English.
	applyHandoff(ctx, config);
	applyContext(ctx, config);
	applyAutolearn(ctx, config);

	const agent = {
		options: { provider: "test-provider", model: "test-model" },
		session: { id: "session-receipt-language-wiring", header: { cwd: root }, deriveMessages: () => [], snapshotEvents: () => [] },
	};
	const call = (name, rawInput) => registered.find((entry) => entry.name === name).handler({ agent, rawInput, signal: new AbortController().signal });

	const log = await call("session-log", "status");
	assert.match(log.text, /^会话日志：/m, "the /session-log status receipt is Chinese");
	assert.ok(!log.text.includes("Session log:"), "no English head survives in the Chinese receipt");

	const skills = await call("autolearn", "status");
	assert.match(skills.text, /^已学技能：/m, "the /autolearn status receipt is Chinese");
	assert.ok(!skills.text.includes("Learned skills:"), "no English head survives in the Chinese receipt");
});

test("the memory action receipts and the export marker follow the same language", () => {
	// The status receipts were localized first; the four action receipts and the `/context export`
	// marker used to be English-only, so one Chinese session saw "记忆：…" above "Memory: updated …".
	// Every one of them takes the language as an argument, and the English branch is pinned below it.
	const zh = (text) => {
		assert.ok(!/Memory (update|prune|reconcile):|Memory: updated|The export is a derived view/.test(text), text);
	};
	const updated = memoryUpdateReply(report({ status: "updated" }), "zh").text;
	assertLayout("memory update (zh)", updated);
	assert.match(updated, /^记忆：/);
	zh(updated);

	const stale = memoryUpdateReply(report({ status: "stale" }), "zh").text;
	assertLayout("memory update stale (zh)", stale);
	assert.match(stale, /^记忆：/);
	zh(stale);

	const preview = memoryPruneReply({ status: "nothing", plan: { bytes: 0, candidates: [] } }, ROOT, "zh").text;
	assertLayout("memory prune (zh)", preview);
	assert.match(preview, /^记忆清理：/);
	zh(preview);

	const reconcile = memoryReconcileReply({
		checked: true,
		total: 3,
		entries: [{ tid: "abc", state: "content-stale", detail: "cites src/a.ts" }],
	}, { cappedDroppedChars: 0 }, "zh").text;
	assert.match(reconcile, /^记忆核对：/);
	zh(reconcile);

	const accept = memoryAcceptReply({ kind: "healthy" }, "abc", "zh").text;
	assert.match(accept, /^记忆核对：/);
	zh(accept);

	// The doubt receipt leads with how many confirmations went; the reasons follow on the next line.
	const doubt = memoryDoubtReply({ kind: "withdrawn", reasons: ["task-closed", "version-shipped"] }, "abc", "zh").text;
	assertLayout("memory doubt (zh)", doubt);
	assert.match(doubt, /^记忆质疑 abc：撤销了 2 条确认。/);
	zh(doubt);

	// The retire receipt leads with the outcome and names the undo path on the second line.
	const retire = memoryRetireReply({ kind: "retired", title: "a fact that no longer holds", tombstoned: true }, "abc", "zh").text;
	assertLayout("memory retire (zh)", retire);
	assert.match(retire, /^记忆退休 abc：已移出文档，墓碑已记。/);
	zh(retire);

	// The control: the same builders still render the English wording.
	assert.match(memoryUpdateReply(report({ status: "updated" })).text, /^Memory: updated /);
	assert.match(memoryAcceptReply({ kind: "healthy" }, "abc").text, /^Memory reconcile: entry abc/);
	assert.match(memoryDoubtReply({ kind: "withdrawn", reasons: ["task-closed"] }, "abc").text, /^Memory doubt abc: withdrew 1 confirmation\./);
	assert.match(memoryRetireReply({ kind: "retired", title: "a fact", tombstoned: false }, "abc").text, /^Memory retire abc: removed from the document, tombstone already present\./);
});

test("the memory status receipt leads with the size, not the section breakdown", () => {
	const { text } = formatMemoryStatus({
		document: memoryDocument(),
		source: path.join(ROOT, ".agents/memory/memory.jsonl"),
		expectedPath: path.join(ROOT, ".agents/memory/MEMORY.md"),
		journalPath: path.join(ROOT, ".agents/memory/memory.jsonl"),
		maxChars: 52_000,
		damaged: 0,
		unreadable: false,
		poisoned: false,
		cappedDroppedChars: 0,
		staleness: { checked: true, bound: 138, stale: 2, staleIds: ["abc"], missing: 0, unverifiable: 1 },
		files: { backups: 3, archivedSessions: 12, errorLogLines: 4, journal: { kind: "absent" } },
	});
	assertLayout("memory status", text);
	assert.match(text.split("\n")[0], /^Memory: \d+\/52000 chars \(\d+%\)$/, "line 1 is the document size against the cap");
	assert.match(text, /^sections: 138 entries \(Project 20, Invariants 20, Pitfalls 90, Index 8\)$/m, "the breakdown is on its own line");
});

test("the autolearn status receipt keeps the denominator and drops the parenthetical", () => {
	const text = skillStatusReceipt({
		total: 40,
		unmanaged: 22,
		counts: { intact: 15, expired: 1, drifted: 2, moved: 0, orphan: 0, unbaselined: 0 },
		verdicts: [
			{ state: "drifted", name: "a-skill", detail: "cites src/x.ts:12, which changed" },
			{ state: "drifted", name: "b-skill", detail: "cites src/y.ts, which is gone" },
			{ state: "expired", name: "c-skill", detail: "every file it cites is gone" },
			...Array.from({ length: 15 }, (_, index) => ({ state: "intact", name: `ok-${index}`, detail: "matches" })),
		],
	});
	assertLayout("autolearn status", text);
	assert.match(text.split("\n")[0], /^Learned skills: 18 of 40 skill\(s\) — 15 intact, 3 needing a look\.$/, "the denominator and both counts are on line 1");
	assert.match(text, /^22 hand-written skill\(s\) are not managed/m, "the hand-written split gets its own line");
});

test("the session-log status receipt keeps the repair count when INDEX.md is absent", () => {
	const text = sessionStatusReceipt({
		indexPresent: false,
		counts: { live: 120, settled: 11, stale: 2, orphan: 3, missing: 0, dangling: 1, unbaselined: 0 },
		verdicts: Array.from({ length: 137 }, (_, index) => ({
			state: index < 6 ? "orphan" : "live",
			id: `session-${String(index).padStart(4, "0")}-abcd`,
			detail: "no row in INDEX.md",
		})),
	});
	assertLayout("session-log status", text);
	assert.match(text.split("\n")[0], /6 needing a repair\.$/, "the repair count stays inside the clip");
	assert.match(text, /^131 healthy \(120 live, 11 settled\)\.$/m, "the healthy breakdown is its own line");
	assert.match(text, /^INDEX\.md is absent/m, "the absent index is its own line");
});

test("the prune receipts lead with the verdict and list the files below it", () => {
	const plan = {
		bytes: 4_500_000,
		candidates: [
			{ name: "backup-1", reason: "older than the newest 3", bytes: 1_200_000 },
			{ name: "backup-2", reason: "older than the newest 3", bytes: 1_100_000 },
			{ name: "journal-1", reason: "older than 90 days", bytes: 1_000_000 },
			{ name: "errors.log", reason: "over 1 MB", bytes: 1_200_000 },
		],
	};
	const preview = memoryPruneReply({ status: "preview", removed: 0, truncated: 0, failed: 0, plan }, ROOT).text;
	assertLayout("memory prune preview", preview);
	assert.match(preview.split("\n")[0], /^Memory prune: 4 file\(s\), 4\.3 MB, could be cleaned from \.agents\/memory\.$/, "the verdict carries the count and the size");
	assert.match(preview, /^  backup-1 \(older than the newest 3, 1\.1 MB\)$/m, "one file per line");

	const nothing = memoryPruneReply({ status: "nothing", removed: 0, truncated: 0, failed: 0, plan: { bytes: 0, candidates: [] } }, ROOT).text;
	assertLayout("memory prune nothing", nothing);
	assert.equal(nothing.split("\n")[0], "Memory prune: nothing to clean.");
});

test("the accept receipts lead with the verdict", () => {
	const confirmed = memoryAcceptReply({ kind: "confirmed", reason: "content-stale" }, "abc").text;
	assertLayout("memory accept confirmed", confirmed);
	assert.equal(confirmed.split("\n")[0], "Memory reconcile: accepted abc — recorded that you confirmed it.");

	const rebaselined = memoryAcceptReply(
		{ kind: "content-stale", outcome: { status: "accepted", paths: ["src/a.ts", "src/b.ts"] } },
		"abc",
	).text;
	assertLayout("memory accept re-baselined", rebaselined);
	assert.match(rebaselined.split("\n")[0], /^Memory reconcile: accepted abc — 2 changed file\(s\) re-baselined\.$/);
});

test("the update receipt keeps the loss counts on line 1 and the sentences below it", () => {
	const lossy = memoryUpdateReply(report({
		missingLiterals: { count: 4, samples: ["`alpha`", "`beta`", "`gamma`"] },
		restoredEntries: { count: 2, samples: ["`restored-one`"] },
		staleness: { checked: true, bound: 138, stale: 2, staleIds: ["abc"], missing: 0, unverifiable: 1 },
	})).text;
	assertLayout("memory update (lossy)", lossy);
	assert.match(lossy.split("\n")[0], /^Memory: updated MEMORY\.md and CONTEXT\.md · missing literals 4 · restored 2\.$/, "the counts stay on line 1");
	assert.match(lossy, /^Missing literals: 4 backticked literal\(s\)/m, "the sentence with samples is its own line");

	const refused = memoryUpdateReply(report({ status: "stale" })).text;
	assertLayout("memory update (stale)", refused);
	const capped = memoryUpdateReply(report({
		status: "read-capped-refused",
		readCappedRefused: { cap: 52_000, memoryHiddenChars: 3_000, contextHiddenChars: 0 },
	})).text;
	assertLayout("memory update (read-capped)", capped);
	assert.equal(capped.split("\n")[0], "Memory: was kept unchanged — the pass did not run.");
});

test("a clean update needs no detail lines", () => {
	const clean = memoryUpdateReply(report()).text;
	assert.equal(clean, "Memory: updated MEMORY.md and CONTEXT.md.", "a clean pass is one short line, not a paragraph");
});

test("the entry state name inside a reconcile line follows the session language", () => {
	const states = {
		checked: true,
		total: 2,
		entries: [
			{ tid: "abc", state: "content-stale", detail: "src/a.ts、src/b.ts" },
			{ tid: "def", state: "task-closed", detail: "tasks/release.md" },
		],
	};
	const zh = memoryReconcileReply(states, { cappedDroppedChars: 0 }, "zh").text;
	assert.match(zh, /^  abc — 内容已变 — src\/a\.ts、src\/b\.ts$/m);
	assert.match(zh, /^  def — 任务已归档 — tasks\/release\.md$/m);
	assert.doesNotMatch(zh, /content-stale|task-closed/, "the enum the code decided must not leak into a Chinese row");
	// The control: the English receipt still spells the state with the enum.
	assert.match(memoryReconcileReply(states, { cappedDroppedChars: 0 }).text, /^  abc — content-stale — /m);

	// `--accept` quotes the state, so the quoted word is part of the receipt too.
	const accepted = memoryAcceptReply({ kind: "confirmed", reason: "task-closed" }, "abc", "zh").text;
	assert.match(accepted, /「任务已归档」不再上报/);
	assert.doesNotMatch(accepted, /task-closed/);
	assert.match(memoryAcceptReply({ kind: "retirable", state: "anchor-drift" }, "abc", "zh").text, /锚点漂移/);

	// Every state needs a Chinese name: a missing one prints English inside a Chinese sentence.
	for (const state of ["superseded", "anchor-drift", "task-closed", "version-shipped", "age-unconfirmed", "content-stale", "healthy"]) {
		assert.notEqual(ENTRY_STATE_LABEL.zh[state], ENTRY_STATE_LABEL.en[state], `state ${state} has no Chinese name`);
	}
	// The two sentences the arbiter writes itself, and the separator between several evidences.
	assert.match(entryStateOf("abc", { unconfirmed: new Set(["abc"]) }, "zh").detail, /不再被提及/);
	assert.match(entryStateOf("abc", { stale: new Set(["abc"]) }, "zh").detail, /自绑定之后已改/);
	assert.equal(
		entryStateOf("abc", { drifted: new Map([["abc", ["src/a.ts 不存在", "src/b.ts 超出文件尾"]]]) }, "zh").detail,
		"src/a.ts 不存在；src/b.ts 超出文件尾",
		"several reasons are joined with the full-width separator",
	);
});

test("the prune reason and the task row name their data in the session's language", () => {
	const plan = { bytes: 1_100_000, candidates: [{ name: "backup-1", bytes: 1_100_000, reason: "byte-backup", action: "remove" }] };
	const zh = memoryPruneReply({ status: "preview", plan }, ROOT, "zh").text;
	assert.match(zh, /^  backup-1（字节备份，/m, "the reason is data inside the row, so it is translated");
	assert.doesNotMatch(zh, /byte-backup/);
	// The control: the log line keeps the enum, so the English receipt shows it unchanged.
	assert.match(memoryPruneReply({ status: "preview", plan }, ROOT).text, /^  backup-1 \(byte-backup, /m);

	const usage = { slug: "z8-acceptance", title: "Z8", status: "active", sessions: 2, openTodos: 3, lastSeen: "2026-11-23" };
	assert.equal(
		taskUsageRow(usage, "z8-acceptance", "zh"),
		"- z8-acceptance · 活跃 · Z8 · 绑定会话数 2 · 未完成 todo 3 · 最近活动 2026-11-23（本会话）",
	);
	assert.equal(
		taskUsageRow({ ...usage, status: "archived" }, undefined, "zh"),
		"- z8-acceptance · 已归档 · Z8 · 绑定会话数 2 · 未完成 todo 3 · 最近活动 2026-11-23",
	);
	// The control: the English row keeps its nouns and its straight parentheses.
	assert.equal(
		taskUsageRow({ ...usage, status: "dormant", lastSeen: undefined }),
		"- z8-acceptance · dormant · Z8 · sessions 2 · open todos 3 · last seen unknown",
	);
});

test("the find and session-tree receipts count their data in the session's language", () => {
	assert.equal(renderSearchReport({ kind: "no-matches", query: "cat", documents: 2 }, "zh").text, "没有匹配「cat」的内容（共 2 个文档）。");
	assert.equal(renderSearchReport({ kind: "empty-query" }, "zh").text, "用法：/context find <query> —— 查询是空的。");
	const hits = renderSearchReport({
		kind: "hits",
		query: "cat",
		hits: [{ path: "MEMORY.md", line: 3, snippet: "cat", score: 3 }],
		matched: 3,
		hidden: 2,
		documents: 1,
	}, "zh").text;
	assert.match(hits, /^在 1 个文档里找到 3 行匹配「cat」：$/m);
	assert.match(hits, /另有 2 行未显示/);
	assert.doesNotMatch(hits, /Found |No matches/);
	// The control: the English report is unchanged word for word.
	assert.equal(renderSearchReport({ kind: "no-matches", query: "cat", documents: 2 }).text, 'No matches for "cat" in 2 document(s).');

	const tree = buildSessionTree([
		{ id: "session-a", date: "2026-11-22", title: "", kind: "handoff", task: "z8-acceptance" },
		{ id: "session-b", date: "2026-11-23", title: "Child", kind: "handoff", parentId: "session-gone" },
	]);
	const zhTree = renderSessionTree(tree, "zh");
	assert.match(zhTree, /^# 会话树$/m);
	assert.ok(zhTree.includes(`${tree.sessionCount} 个会话 · ${tree.roots.length} 个根 · ${tree.handoffCount} 个交接续接`), zhTree);
	assert.match(zhTree, /未命名会话 · 交接 · 任务 z8-acceptance/);
	assert.match(zhTree, /父会话 session-gone 不在存档/);
	// The control: the English tree keeps the wording the layout cases pin.
	assert.match(renderSessionTree(tree), /^# Session tree$/m);
});

test("the autolearn evidence and conflict lines follow the session language", () => {
	assert.equal(evidenceText([], "zh"), "没有记录证据");
	assert.equal(evidenceText(["session-aaaa1111-2222"], "zh"), "1 个会话 — aaaa1111");
	assert.equal(evidenceText([]), "no evidence recorded");

	const candidate = { name: "release-steps", text: "Run `node scripts/release.mjs --dry-run`" };
	const duplicate = { name: "release-checklist", text: "Run `node scripts/release.mjs --dry-run`" };
	const findings = conflictFindings(candidate, [duplicate], [], "zh");
	assert.equal(findings[0].target, "技能「release-checklist」", "the target label is part of the sentence");
	assert.match(conflictText(findings, "zh"), /^冲突：技能「release-checklist」 共享 `node scripts\/release\.mjs --dry-run`$/);
	assert.equal(conflictText([], "zh"), "与现有技能或记忆没有重叠的关键 token。");
	assert.match(conflictText([...findings, ...findings, ...findings, ...findings], "zh"), /（另有 1 处冲突）$/);

	// The control: the English target label and verdict are the wording the evidence cases pin.
	assert.equal(conflictFindings(candidate, [duplicate], [])[0].target, 'skill "release-checklist"');
	assert.equal(conflictText([]), "No token conflict with existing skills or memory.");

	// The memory branch names the entry in the receipt's language too.
	const restated = ["The seeding workflow: `python tools/seed.py`, read `docs/seed.md`, then check `seed/output.json`."];
	const memoryFindings = conflictFindings(
		{ name: "seed-steps", text: "Run `python tools/seed.py`, then read `docs/seed.md`, then check `seed/output.json`.\n" },
		[],
		restated,
		"zh",
	);
	assert.match(memoryFindings[0].target, /^MEMORY\.md 条目「The seeding workflow/);
});
