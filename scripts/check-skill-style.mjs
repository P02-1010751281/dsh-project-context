/**
 * Acceptance probe for the skill style contract (`SKILL_STYLE_RULES` in
 * `src/project-autolearn/prompt.ts`).
 *
 * The prompt asks the model to write short, plain, structured skills; a prompt string proves nothing
 * about the artifacts. This measures the tracked corpus in `.agents/skills/` and fails on the same
 * properties the write path refuses, read from the one module that owns them
 * (`src/project-autolearn/skill.ts`):
 *
 * 1. routing line — `description` fits `MAX_SKILL_DESCRIPTION_CHARS`;
 * 2. headings — the body has at least one `##` section (`bodyHasSection`);
 * 3. vague directives — none (`vagueDirectives`);
 * 4. terminology — no form the glossary bans (`bannedSynonyms`).
 *
 * It adds one measurement the validator cannot make cheaply: how many prose sentences run past 40
 * words (`LONG_SENTENCE_SHARE`). Code spans and fenced blocks are removed before counting, and CJK
 * counts two characters per word because there is no segmenter here. That approximation is fine for
 * a self-comparison: the same conversion applies to every body.
 *
 * Run: `node scripts/check-skill-style.mjs [projectRoot]`; `--self-test` proves both verdicts.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const lib = (relative) => import(path.join(root, "lib", relative));

/** One sentence longer than this many words is a long sentence. */
export const LONG_SENTENCE_WORDS = 40;

/** Share of long sentences a body may carry; a tenth keeps the dense ones visible. */
export const LONG_SENTENCE_SHARE = 0.1;

/** The frontmatter `description`, unquoted, exactly as the skill loader reads it. */
function frontmatterDescription(raw) {
	const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(raw);
	const line = (frontmatter ? frontmatter[1] : "").split("\n").find((entry) => entry.trim().startsWith("description:"));
	if (!line) return "";
	let value = line.trim().slice("description:".length).trim();
	if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
		try {
			value = String(JSON.parse(value.replace(/^'/, '"').replace(/'$/, '"')));
		} catch {
			value = value.slice(1, -1);
		}
	}
	return value.replace(/\s+/g, " ").trim();
}

/** Everything after the frontmatter. */
function bodyOf(raw) {
	const frontmatter = /^---\n[\s\S]*?\n---\n/.exec(raw);
	return (frontmatter ? raw.slice(frontmatter[0].length) : raw).trim();
}

/** Approximate word count: ASCII word runs plus one word per two CJK characters. */
function words(text) {
	const ascii = (text.match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) ?? []).length;
	const cjk = (text.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g) ?? []).length;
	return ascii + Math.ceil(cjk / 2);
}

/**
 * The body's prose sentences — only paragraphs, because that is what the rule is about.
 *
 * Headings, list items, table rows, block quotes and HTML comments are dropped rather than joined:
 * a numbered step and a table row are read line by line, so counting a 60-word table as one sentence
 * would report a defect nobody can fix. Fenced blocks and inline code are blanked first, so a command
 * never contributes words.
 */
function proseSentences(body) {
	const withoutComments = body.replace(/<!--[\s\S]*?-->/g, " ");
	const withoutFences = withoutComments.replace(/```[\s\S]*?```/g, " ");
	const withoutInline = withoutFences.replace(/`[^`\n]*`/g, " ");
	const blocks = withoutInline.split(/\n\s*\n/);
	const prose = [];
	for (const block of blocks) {
		const lines = block.split("\n").map((line) => line.trim()).filter((line) => line.length > 0);
		if (lines.length === 0) continue;
		if (lines.some((line) => /^(?:#{1,6}\s|[-*+]\s|\d+\.\s|\||>)/.test(line))) continue;
		prose.push(lines.join(" "));
	}
	// Per paragraph, never joined: a paragraph ending in a colon would otherwise swallow the next
	// one, and that merge is exactly the false 50-word "sentence" this probe must not report.
	const sentences = [];
	for (const paragraph of prose) {
		// CJK terminators do not take a following space, so they split without one.
		for (const sentence of paragraph.split(/(?<=[。！？])\s*|(?<=[.!?])\s+/)) {
			const trimmed = sentence.replace(/\s+/g, " ").trim();
			if (words(trimmed) > 0) sentences.push(trimmed);
		}
	}
	return sentences;
}

/**
 * Measure one `SKILL.md` with the rules bound from the plugin module.
 * @returns the counts the verdict is read from; `violations` is empty for a conforming skill.
 */
function measureSkill(raw, rules) {
	const description = frontmatterDescription(raw);
	const body = bodyOf(raw);
	const sentences = proseSentences(body);
	const long = sentences.filter((sentence) => words(sentence) > LONG_SENTENCE_WORDS).length;
	const share = sentences.length === 0 ? 0 : long / sentences.length;
	const vague = rules.vagueDirectives(body);
	const banned = rules.bannedSynonyms(`${description}\n${body}`);
	const headings = (body.match(/^##\s+\S/gm) ?? []).length;
	const numbered = (body.match(/^\s*\d+\.\s+\S/gm) ?? []).length;
	const violations = [];
	if (description.length > rules.cap) violations.push(`description ${description.length} > ${rules.cap} chars`);
	if (!rules.bodyHasSection(body)) violations.push("no ## section in the body");
	else if (rules.firstSectionHeading(body) !== "When to use") violations.push(`first section is "${rules.firstSectionHeading(body)}", not "When to use"`);
	if (!rules.hasStepList(body)) violations.push("no step list and no table");
	if (share > LONG_SENTENCE_SHARE) violations.push(`${long}/${sentences.length} sentences over ${LONG_SENTENCE_WORDS} words`);
	if (vague.length > 0) violations.push(`vague directive: ${vague.join(", ")}`);
	if (banned.length > 0) violations.push(`banned synonym: ${banned.map((entry) => `${entry.word} → ${entry.canonical}`).join(", ")}`);
	return {
		descriptionChars: description.length,
		bodyChars: body.length,
		sentences: sentences.length,
		longSentences: long,
		longShare: Number(share.toFixed(3)),
		headings,
		numberedSteps: numbered,
		vague,
		banned,
		violations,
	};
}

async function selfTest() {
	const rules = await lib("project-autolearn/skill.js").then((module) => ({ cap: module.MAX_SKILL_DESCRIPTION_CHARS, vagueDirectives: module.vagueDirectives, bannedSynonyms: module.bannedSynonyms, bodyHasSection: module.bodyHasSection, firstSectionHeading: module.firstSectionHeading, hasStepList: module.hasStepList }));
	const clean = [
		"---",
		"name: clean-skill",
		'description: "Fix a flaky gate: use when one test fails only under load."',
		"---",
		"",
		"## When to use",
		"",
		"Use when one test fails only under load.",
		"",
		"## Steps",
		"",
		"1. Run the suite five times.",
		"2. Compare the failing set.",
		"",
	].join("\n");
	const dirty = [
		"---",
		"name: dirty-skill",
		`description: "${"x".repeat(rules.cap + 1)}"`,
		"---",
		"",
		`No heading here. ${"This sentence keeps going and going until it is far too long to read quickly in one pass and still keeps going well past the fortieth word of the run on and on and on and on and on and on."} Use the appropriate command as needed. Then 整合 the log.`,
		"",
	].join("\n");
	// Every branch needs a reachable failure: a body that has a section but opens with the wrong one,
	// and a body with no executable shape, are separate verdicts.
	const wrongFirst = measureSkill("---\nname: wrong-first\ndescription: \"a skill\"\n---\n\n## Steps\n\n- run it\n", rules);
	const good = measureSkill(clean, rules);
	const bad = measureSkill(dirty, rules);
	const fired = bad.violations.join(" | ");
	const ok =
		good.violations.length === 0 &&
		bad.violations.length === 6 &&
		/description \d+ > \d+ chars/.test(fired) &&
		fired.includes("no ## section") &&
		fired.includes("no step list and no table") &&
		wrongFirst.violations.join(" | ").includes('first section is "Steps", not "When to use"') &&
		/sentences over 40 words/.test(fired) &&
		fired.includes("vague directive: appropriate, as needed") &&
		fired.includes("banned synonym: 整合 → 整理");
	console.log(
		JSON.stringify({
			clean: { violations: good.violations, headings: good.headings, numbered: good.numberedSteps },
			wrongFirst: { violations: wrongFirst.violations },
			dirty: { violations: bad.violations },
			verdict: ok ? "self-test PASS" : "self-test FAIL",
		}),
	);
	return ok ? 0 : 1;
}

function skillsIn(dir) {
	return fs
		.readdirSync(dir, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => path.join(dir, entry.name, "SKILL.md"))
		.filter((file) => fs.existsSync(file))
		.map((file) => ({ name: path.basename(path.dirname(file)), file }));
}

const args = process.argv.slice(2);
if (args.includes("--self-test")) {
	process.exit(await selfTest());
}
const skillModule = await lib("project-autolearn/skill.js");
const rules = { cap: skillModule.MAX_SKILL_DESCRIPTION_CHARS, vagueDirectives: skillModule.vagueDirectives, bannedSynonyms: skillModule.bannedSynonyms, bodyHasSection: skillModule.bodyHasSection, firstSectionHeading: skillModule.firstSectionHeading, hasStepList: skillModule.hasStepList };
const project = path.resolve(args.find((arg) => !arg.startsWith("-")) ?? root);
const skillsDir = path.join(project, ".agents", "skills");
let skills;
try {
	skills = skillsIn(skillsDir);
} catch (error) {
	console.error(`cannot read ${skillsDir}: ${error.message}`);
	process.exit(2);
}
if (skills.length === 0) {
	console.error(`no SKILL.md under ${skillsDir}`);
	process.exit(2);
}
const measured = skills.map((skill) => ({ ...skill, ...measureSkill(fs.readFileSync(skill.file, "utf8"), rules) }));
const failing = measured.filter((entry) => entry.violations.length > 0);
for (const entry of failing) console.log(`  ${entry.name}: ${entry.violations.join("; ")}`);
const total = measured.reduce(
	(acc, entry) => ({
		descChars: acc.descChars + entry.descriptionChars,
		bodyChars: acc.bodyChars + entry.bodyChars,
		sentences: acc.sentences + entry.sentences,
		longSentences: acc.longSentences + entry.longSentences,
	}),
	{ descChars: 0, bodyChars: 0, sentences: 0, longSentences: 0 },
);
console.log(
	JSON.stringify({
		skillsDir: path.relative(process.cwd(), skillsDir),
		skills: measured.length,
		descriptionChars: total.descChars,
		descriptionCap: rules.cap,
		bodyChars: total.bodyChars,
		longSentences: `${total.longSentences}/${total.sentences}`,
		withHeadings: measured.filter((entry) => entry.headings > 0).length,
		withNumberedSteps: measured.filter((entry) => entry.numberedSteps > 0).length,
		violations: failing.length,
	}),
);
process.exit(failing.length === 0 ? 0 : 1);