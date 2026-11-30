/**
 * Tests that the prompts state the bounds the code actually enforces.
 *
 * The defect this pins: both prompts stated a *word* hint ("below 6000 words", "below 3000 words")
 * where the write path enforces *characters* — a reply can satisfy the hint and still be cut, and
 * whatever sat at the end is lost with nothing said. Ported from pi's batch C
 * (`d02e869`'s first half and `024b3db`).
 *
 * (The handoff's summarizer prompt, which once carried a "under 900 words" line, was deleted with the
 * generated summary — the handoff builds its payload from mechanical parts only, so there is no such
 * prompt left to bound. The autolearn and consolidation prompts above are the remaining ones.)
 *
 * Run `pnpm test`, which builds `lib/` first and then runs `node --test`.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { basePrompt, backtrackPrompt } from "../lib/project-autolearn/prompt.js";
import { MAX_SKILL_DESCRIPTION_CHARS } from "../lib/project-autolearn/skill.js";
import { CONSOLIDATION_PROMPT_RULES, MEMORY_RETENTION_LADDER, memoryBudgetRule } from "../lib/project-memory/consolidate.js";
import { MAX_SKILL_BODY_CHARS } from "../lib/shared/project-state.js";

/** A word-count hint is what the code does not enforce; no prompt may carry one. */
const WORD_HINT = /\b(?:below|under|at most)\s+\d[\d,]*\s+words?\b/i;

test("the consolidation prompt states the enforced character cap and the current size", () => {
	const rule = memoryBudgetRule(40_000, 12_345);
	assert.match(rule, /at or under 40000 characters/);
	assert.match(rule, /currently about 12345/);
	assert.match(rule, /hard cap in characters, not words/);
	assert.doesNotMatch(rule, WORD_HINT);
	// The cap is per project, so the line has to change with it — a fixed number in the static
	// rules would be a second source of truth again.
	assert.match(memoryBudgetRule(120_000, 0), /at or under 120000 characters/);
});

test("the retention ladder appears only when the stored document is near its cap", () => {
	// Two branches, both pinned: a roomy document must not spend prompt tokens on the ladder, and a
	// near-cap one must carry it — the branch this rule exists for is the one production will hit.
	const roomy = memoryBudgetRule(40_000, 12_345);
	assert.doesNotMatch(roomy, /buy room in this order/i, "a roomy document is not told to buy room");
	assert.ok(!roomy.includes(MEMORY_RETENTION_LADDER));
	const tight = memoryBudgetRule(40_000, 34_000);
	assert.ok(tight.includes(MEMORY_RETENTION_LADDER), "85% of the cap is already near it");
	assert.match(tight, /merge entries that restate one fact/, "the ladder states the order");
	assert.match(tight, /Never shorten a still-true entry's wording to buy room/, "and the move it forbids");
	// The boundary is inclusive on purpose: 85% is the trigger, not 86%. The trigger sits below the
	// output-budget gate (measured at ~98.5% of the cap on a reasoning route), so the ladder can reach
	// the model before a pass is refused for its fit.
	assert.ok(memoryBudgetRule(40_000, 34_000).includes(MEMORY_RETENTION_LADDER));
	assert.ok(!memoryBudgetRule(40_000, 33_999).includes(MEMORY_RETENTION_LADDER));
});

test("no consolidation rule states a word count", () => {
	for (const rule of CONSOLIDATION_PROMPT_RULES) assert.doesNotMatch(rule, WORD_HINT, rule);
	assert.doesNotMatch(CONSOLIDATION_PROMPT_RULES.join("\n"), /6000 words/);
});

test("the entry label rule is in the prompt and states the shape the deriver relies on", () => {
	// The title `/memory find` shows is the entry's first sentence, so the write path has to say what
	// that sentence must be. Each anchor is a clause whose removal changes behaviour: the cap, the
	// closing `。` (without it `retrievalTitle` keeps reading into the detail), the point-not-topic ask
	// (what the measurement improved), and the forbid-appending clause (prepending is what grows the
	// document — the ten measured rewrites replaced the opening instead, at net -4 characters).
	const prompt = CONSOLIDATION_PROMPT_RULES.join("\n");
	assert.match(prompt, /at most 20 characters/);
	assert.match(prompt, /closed by `。`/);
	assert.match(prompt, /never a topic category/);
	assert.match(prompt, /replace its opening with the label/);
	// The recast has to say it is not a licence to buy room by shortening elsewhere:
	// `MEMORY_SURVIVAL_CAPTION` forbids exactly that, and two rules that disagree are read as one.
	assert.match(prompt, /not licence to shorten a still-true entry elsewhere to buy room/);
	// A kept entry still has to be relabelled: the measured pass copied 86 entries verbatim and
	// labelled only the 6 it wrote from scratch, so "keep" and "relabel" have to be the same act.
	assert.match(prompt, /including one you carry over unchanged/);
	assert.match(prompt, /keeping an entry keeps its facts, literals and id/);
});

test("the consolidation prompt does not let a no-op pass answer in prose", () => {
	// The gate in `consolidate.ts` refuses a non-document reply and reports `unchanged`, which is
	// safe but silent: the pass wrote nothing and the label discipline never ran. The prompt has to
	// say that a pass with nothing to change still returns the document.
	const prompt = CONSOLIDATION_PROMPT_RULES.join("\n");
	assert.match(prompt, /A pass with nothing to change still returns the whole document/);
	assert.match(prompt, /written back unchanged/);
});

test("both autolearn prompts state the enforced body and description caps", () => {
	const prompts = [
		basePrompt("/tmp/p", "# Project Memory", "# Project Context", "", "(none)"),
		backtrackPrompt("/tmp/p", "# Project Memory", "(none)", "(no extracts)"),
	];
	for (const prompt of prompts) {
		const body = /body under (\d+) characters/.exec(prompt);
		const description = /description under (\d+) characters/.exec(prompt);
		assert.ok(body, "the prompt states the body cap");
		assert.ok(description, "the prompt states the description cap");
		// The numbers must be the same constants the validator truncates with, not a pasted copy.
		assert.equal(Number(body[1]), MAX_SKILL_BODY_CHARS);
		assert.equal(Number(description[1]), MAX_SKILL_DESCRIPTION_CHARS);
		assert.doesNotMatch(prompt, WORD_HINT);
	}
});
