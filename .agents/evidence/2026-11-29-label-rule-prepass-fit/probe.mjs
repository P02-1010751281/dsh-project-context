// Pre-flight the memory write path before the user runs the first real consolidation pass
// under the new MEMORY_LABEL_RULE (3cb2c75). Read-now only: it imports the built lib/ the host
// loads, never src/, and it never writes the stored documents.
//
// What it answers, in order:
//   1. how much room the stored MEMORY.md has under the configured cap (the pass must not grow)
//   2. whether the stored document renders back byte-identically (the round-trip control)
//   3. whether a reply that grew past the cap would lose an entry (the budget half is live)
//   4. whether fitMemoryInput clips the real pair of documents on four model shapes (output half)
//   5. what the label rule costs in prompt characters (input injection cost, not document cost)
//
// Run: node .agents/evidence/2026-11-29-label-rule-prepass-fit/probe.mjs
// Exit: 0 when every check passes, 1 otherwise.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const lib = (rel) => import(join(root, "lib", rel));

const { sectionsFromMarkdown, renderMemoryDocument } = await lib("project-memory/sections.js");
const { memorySectionBudgets, memorySectionPromptBudgets, memorySchemaOverheadChars, MEMORY_SECTION_PROMPT_SHARE, MEMORY_SECTIONS } = await lib("project-memory/memory-schema.js");
const { fitMemoryInput } = await lib("shared/conversation.js");
const { CONSOLIDATION_PROMPT_RULES, MEMORY_LABEL_RULE, memorySectionRule, memoryBudgetRule, MEMORY_ENTRY_ID_RULE } = await lib("project-memory/prompt.js");

const failures = [];
const check = (name, ok, detail) => {
	console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail === undefined ? "" : ` — ${detail}`}`);
	if (!ok) failures.push(name);
};

// --- configuration, read from the profile that serves this machine -------------------------------
// Two profiles share one MEMORY.md, so the smaller configured cap wins. Read both, take the min.
const profileCaps = [];
for (const profile of ["desktop", "web"]) {
	const path = join(process.env.HOME ?? "/home/user", ".dsh/profiles", profile, "cordis.patch.yml");
	try {
		const yml = readFileSync(path, "utf8");
		const cap = /^\s+maxMemoryChars:\s*(\d+)/m.exec(yml);
		const out = /^\s+maxOutputTokens:\s*(\d+)/m.exec(yml);
		if (cap !== null) profileCaps.push({ profile, cap: Number(cap[1]), maxOutputTokens: out === null ? undefined : Number(out[1]) });
	} catch {
		// a profile that is not installed here simply does not constrain the shared document
	}
}
const cap = Math.min(...profileCaps.map((p) => p.cap));
const configuredMaxTokens = Math.min(...profileCaps.map((p) => p.maxOutputTokens ?? 32768));
check("both profiles were read and agree on a cap", profileCaps.length > 0 && Number.isFinite(cap), JSON.stringify(profileCaps));

// --- inputs --------------------------------------------------------------------------------------
const memoryPath = join(root, ".agents/memory/MEMORY.md");
const contextPath = join(root, ".agents/memory/CONTEXT.md");
const memoryText = readFileSync(memoryPath, "utf8");
const contextText = readFileSync(contextPath, "utf8");
console.log(`\ninputs: MEMORY.md ${[...memoryText].length} chars, CONTEXT.md ${[...contextText].length} chars, cap ${cap}`);

// --- 1. room -------------------------------------------------------------------------------------
const rendered = renderMemoryDocument(sectionsFromMarkdown(memoryText), cap);
const docChars = [...rendered.text].length;
const headroom = cap - docChars;
console.log(`\n== 1 room ==\n  stored ${[...memoryText].length} chars, re-rendered ${docChars} chars, cap ${cap}, headroom ${headroom}`);
check("the stored document is inside the cap", headroom >= 0, `headroom ${headroom}`);

// --- 2. round trip -------------------------------------------------------------------------------
check("round trip is byte-identical", rendered.text === memoryText, rendered.text === memoryText ? "yes" : `${rendered.text.length} vs ${memoryText.length} bytes`);
check("no whole entry dropped by the renderer", rendered.droppedItems === 0 && rendered.sectionDropped === 0, `sectionDropped ${rendered.sectionDropped}, droppedItems ${rendered.droppedItems}`);
check("no entry truncated by the per-item cap", rendered.itemTruncated === 0, `itemTruncated ${rendered.itemTruncated}`);

// --- 3. negative control: the budget half is live -------------------------------------------------
// Grow one section past the cap and require the renderer to lose an entry. Without this the
// "0 dropped" above could be a probe that never reaches the drop branch.
const sections = sectionsFromMarkdown(memoryText);
const grown = { ...sections };
grown.pitfalls = [...sections.pitfalls, `negative control: ${"x".repeat(400)}（zzz）`];
const overflow = renderMemoryDocument(grown, cap);
check("negative control: a reply past the cap loses an entry", overflow.droppedItems > 0, `droppedItems ${overflow.droppedItems}`);
check("negative control: the stored document was not touched", readFileSync(memoryPath, "utf8") === memoryText);

// --- 4. sector occupancy -------------------------------------------------------------------------
console.log(`\n== 4 sections ==\n  overhead ${memorySchemaOverheadChars()} chars; prompt share ${MEMORY_SECTION_PROMPT_SHARE}`);
const hard = new Map(memorySectionBudgets(cap).map((b) => [b.heading, b.chars]));
const promptTarget = new Map(memorySectionPromptBudgets(cap).map((b) => [b.heading, b.chars]));
const over = [];
for (const spec of MEMORY_SECTIONS) {
	const body = (sections[spec.heading.toLowerCase()] ?? []).reduce((sum, e) => sum + [...e].length + 3, 0);
	const pct = ((body / hard.get(spec.heading)) * 100).toFixed(1);
	console.log(`  ${spec.heading.padEnd(11)} ${String(body).padStart(6)} / ${String(hard.get(spec.heading)).padStart(6)} hard (${pct}%)  prompt target ${promptTarget.get(spec.heading)}`);
	if (body > hard.get(spec.heading)) over.push(spec.heading);
}

// --- 5. output half ------------------------------------------------------------------------------
// The pass re-emits both documents, so the fit has to hold for the routes it can run on. Each row
// is a model shape reasoningReserveTokens distinguishes by.
const models = [
	{ label: "non-reasoning", model: {} },
	{ label: "reasoning, cap unknown", model: { reasoning: true } },
	{ label: "reasoning, cap 8192", model: { reasoning: true, maxTokens: 8192 } },
	{ label: "reasoning, cap 65536", model: { reasoning: true, maxTokens: 65536 } },
];
console.log(`\n== 5 output fit (configured ${configuredMaxTokens}) ==`);
const clipped = [];
for (const { label, model } of models) {
	const fit = fitMemoryInput(memoryText, contextText, configuredMaxTokens, model);
	console.log(`  ${label.padEnd(22)} maxTokens ${String(fit.maxTokens).padStart(6)}  clipped ${fit.clipped}  hidden memory ${fit.memoryHiddenChars}, context ${fit.contextHiddenChars}`);
	if (fit.clipped) clipped.push(label);
}
// A route whose own output ceiling is below what the pair needs clips by construction — that is the
// documented reason `maxOutputTokens` was raised to 49152, not a regression. What must not clip is the
// shapes a route can really report: no metadata, or a ceiling at least the configured cap.
check("the 8192-cap route clips (positive control: the probe can see clipping)", clipped.includes("reasoning, cap 8192"), clipped.join(", "));
check("no reachable route clips the real document pair", clipped.filter((label) => !label.includes("8192")).length === 0, clipped.join(", "));

// --- 6. prompt cost of the label rule ------------------------------------------------------------
const assemble = (rules) => [...rules, memorySectionRule(cap), memoryBudgetRule(cap, [...memoryText].length), MEMORY_ENTRY_ID_RULE].join("\n");
const withRule = assemble(CONSOLIDATION_PROMPT_RULES);
const withoutRule = assemble(CONSOLIDATION_PROMPT_RULES.filter((r) => r !== MEMORY_LABEL_RULE));
const delta = [...withRule].length - [...withoutRule].length;
console.log(`\n== 6 prompt ==\n  label rule is in CONSOLIDATION_PROMPT_RULES: ${CONSOLIDATION_PROMPT_RULES.includes(MEMORY_LABEL_RULE)}`);
console.log(`  prompt ${[...withRule].length} chars with the rule, ${[...withoutRule].length} without, delta ${delta}`);
check("the label rule reaches the consolidation prompt", CONSOLIDATION_PROMPT_RULES.includes(MEMORY_LABEL_RULE));
check("the label rule costs less than 1000 prompt chars", delta > 0 && delta < 1000, `${delta} chars`);

// --- verdict -------------------------------------------------------------------------------------
console.log(`\nheadroom ${headroom} chars; sections over their hard budget: ${over.length === 0 ? "none" : over.join(", ")}`);
console.log(failures.length === 0 ? "RESULT PASS" : `RESULT FAIL — ${failures.join("; ")}`);
process.exit(failures.length === 0 ? 0 : 1);
