/**
 * The skill style contract, in three places at once: the write path refuses what the prompt forbids,
 * the probe measures the same rules against the corpus, and the corpus passes.
 *
 * The rules are read from `src/project-autolearn/skill.ts` rather than restated, because the failure
 * this file guards against is exactly a rule that lives in one copy and is forgotten in the other.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { shapeRejection } from "../lib/project-autolearn/candidate.js";
import { BANNED_SYNONYMS, MAX_SKILL_DESCRIPTION_CHARS, bannedSynonyms, bodyHasSection, firstSectionHeading, hasStepList, vagueDirectives } from "../lib/project-autolearn/skill.js";

const SCRIPT = path.resolve("scripts/check-skill-style.mjs");
const prose = "Run the release checklist and record every step in the log before it moves on. ".repeat(4);
const sectioned = (text) => `## When to use\n\n${text}\n`;

test("a body with no section heading is refused, and a sectioned one is not", () => {
  // Long enough to clear `body-too-short`, so the structure rule is the one that answers.
  assert.deepEqual(shapeRejection("a workflow", prose), { code: "body-not-structured" });
  assert.equal(shapeRejection("a workflow", sectioned(prose)), undefined);
  assert.equal(bodyHasSection("## Steps\n\n1. Run it.\n"), true);
  assert.equal(bodyHasSection("Steps\n\n1. Run it.\n"), false);
});

test("a vague directive is refused, and a command's own words are not one", () => {
  assert.deepEqual(shapeRejection("a workflow", sectioned(`${prose}then pick an appropriate flag.`)), { code: "vague-directive" });
  // The discriminator: the same words inside a code span belong to a command, not to the instruction.
  assert.deepEqual(vagueDirectives("## Steps\n\n1. Run `tool --as-needed`\n"), []);
  assert.equal(vagueDirectives("## Steps\n\n1. Run it if necessary.\n").length, 1);
});

test("a banned synonym is refused, and the canonical term is not", () => {
  // A body that passes every other rule, with one word the glossary bans in place of the real one.
  assert.deepEqual(shapeRejection("a workflow", sectioned(`${prose}然后整合日志。`)), { code: "banned-synonym" });
  // Two banned forms prefix their canonical term, so a bare match would refuse the word the reader is
  // told to write: 设置卡片 contains 设置卡, 清洗通道 contains 清洗.
  assert.deepEqual(bannedSynonyms("在 设置卡片 上保存，再由 清洗通道 清掉。"), []);
  assert.deepEqual(bannedSynonyms("打开 设置卡"), [{ word: "设置卡", canonical: "设置卡片" }]);
  // A command's own words are not the skill's wording, exactly as for the vague directives.
  assert.deepEqual(bannedSynonyms("运行 `git log --grep 整合`"), []);
});

test("the banned-synonym list is the glossary's banned-synonym table", () => {
  const glossary = readFileSync(path.resolve("docs/GLOSSARY.md"), "utf8");
  const section = glossary.slice(glossary.indexOf("## 禁止的同义异名"));
  const body = section.slice(0, section.indexOf("\n## ", 1));
  const listed = body
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .flatMap((line) => line.slice(2).split("→")[0].split("/").map((word) => word.trim()).filter(Boolean));
  assert.ok(listed.length >= 10, `parsed only ${listed.length} banned form(s) from docs/GLOSSARY.md`);
  assert.deepEqual(BANNED_SYNONYMS.map((entry) => entry.word).sort(), [...new Set(listed)].sort());
});

test("the body opens with its trigger and carries executable steps", () => {
	// The corpus contract, measured rather than refused at write time: a body opened for its trigger,
	// and steps in a shape a reader can follow (a table counts for a matrix skill).
	assert.equal(firstSectionHeading("## Steps\n\n- run\n"), "Steps");
	assert.equal(firstSectionHeading("## When to use\n\n- trigger\n"), "When to use");
	assert.equal(firstSectionHeading("no headings"), undefined);
	assert.equal(hasStepList("## Steps\n\n1. Run it.\n"), true);
	assert.equal(hasStepList("## Matrix\n\n| a | b |\n|---|---|\n"), true);
	assert.equal(hasStepList("## Notes\n\nplain prose only.\n"), false);
	// A code fence's contents are not a step list: a command block must not satisfy the rule by itself.
	assert.equal(hasStepList("## Notes\n\n```\n- not a step\n```\n"), false);
});

test("the catalog line is a routing sentence, and the cap may not grow back", () => {
  // The catalog is injected into every turn and repeated in each pass, so this is a budget rather than
  // a measurement: the corpus rewrote 15,749 characters down to 4,705 at this cap.
  assert.ok(MAX_SKILL_DESCRIPTION_CHARS <= 120, `the description cap grew to ${MAX_SKILL_DESCRIPTION_CHARS}`);
  assert.deepEqual(shapeRejection("d".repeat(MAX_SKILL_DESCRIPTION_CHARS + 1), sectioned(prose)), { code: "description-too-long" });
});

test("the style probe reports both verdicts and fails a corpus that breaks the contract", () => {
  const self = spawnSync(process.execPath, [SCRIPT, "--self-test"], { encoding: "utf8" });
  assert.equal(self.status, 0, self.stdout + self.stderr);
  assert.match(self.stdout, /self-test PASS/);

  const root = mkdtempSync(path.join(tmpdir(), "dsh-skillstyle-"));
  const skill = path.join(root, ".agents", "skills", "too-long");
  mkdirSync(skill, { recursive: true });
  writeFileSync(path.join(skill, "SKILL.md"), `---\nname: too-long\ndescription: "${"x".repeat(MAX_SKILL_DESCRIPTION_CHARS + 1)}"\n---\n\n${sectioned(prose)}`);
  const failing = spawnSync(process.execPath, [SCRIPT, root], { encoding: "utf8" });
  assert.equal(failing.status, 1, failing.stdout + failing.stderr);
  assert.match(failing.stdout, /too-long: description \d+ > \d+ chars/);
});

test("the tracked skill corpus passes the style gate", () => {
  const result = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const report = JSON.parse(result.stdout.trim().split("\n").pop());
  assert.equal(report.violations, 0);
  assert.equal(report.withHeadings, report.skills, `${report.skills - report.withHeadings} skill(s) have no section heading`);
});