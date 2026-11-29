/**
 * Acceptance probe for the entry-label discipline (`MEMORY_LABEL_RULE`).
 *
 * The prompt asks every entry to open with `<subject>·<the point>。`: at most 20 characters, a `·`
 * between the subject and the point, a closing full stop, and the detail after it. This checks the
 * landed document against that shape — a prompt string proves nothing about what the model wrote.
 *
 * It reports `compliant/total` and every violation, and exits non-zero when the shape is not met, the
 * document cannot be parsed, or it holds no entries. Expected to fail on a document written before the
 * rule existed: that is the measurement, not a broken probe.
 *
 * Run: `node scripts/check-memory-labels.mjs [projectRoot]`; `--self-test` proves both verdicts.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const lib = (relative) => import(path.join(root, "lib", relative));
const cp = (text) => [...text].length;

/** The shape `MEMORY_LABEL_RULE` states; one number, so the probe and the prompt cannot drift. */
export const LABEL_MAX_CHARS = 20;
const SEPARATOR = "·";

/**
 * Check one entry body (id already stripped).
 * @returns the violations; an empty array means the entry complies.
 */
export function labelViolations(body) {
	const stop = body.indexOf("。");
	if (stop < 0) return ["no closing 。"];
	const label = body.slice(0, stop);
	const detail = body.slice(stop + 1).trim();
	const violations = [];
	if (cp(label) > LABEL_MAX_CHARS) violations.push(`label ${cp(label)} > ${LABEL_MAX_CHARS} chars`);
	if (!label.includes(SEPARATOR)) violations.push(`no ${SEPARATOR} separator`);
	const [subject = "", ...rest] = label.split(SEPARATOR);
	if (subject.trim() === "") violations.push("empty subject");
	if (rest.join(SEPARATOR).trim() === "") violations.push("empty point");
	if (detail === "") violations.push("no detail after the label");
	if (label.includes("\n")) violations.push("label spans a line");
	return violations;
}

/** Check a whole document: every entry in the four sections, plus the derived-title equality. */
export async function checkDocument(text) {
	const { sectionsFromMarkdown } = await lib("project-memory/sections.js");
	const { stripEntryTid, entryTid } = await lib("project-memory/retirement.js");
	const { MEMORY_SECTIONS } = await lib("project-memory/memory-schema.js");
	const { retrievalTitle } = await lib("project-memory/retrieval.js");
	const sections = sectionsFromMarkdown(text);
	if (sections === undefined) return { parsed: false, total: 0, compliant: 0, violations: [] };
	const violations = [];
	let total = 0;
	let compliant = 0;
	for (const spec of MEMORY_SECTIONS) {
		for (const raw of sections[spec.heading.toLowerCase()]) {
			const body = stripEntryTid(raw).trim();
			if (body === "") continue;
			total += 1;
			const id = entryTid(raw) ?? "(no id)";
			const found = labelViolations(body);
			if (found.length > 0) {
				violations.push({ section: spec.heading, id, label: body.slice(0, Math.min(40, body.indexOf("。") < 0 ? 40 : body.indexOf("。"))), reasons: found });
				continue;
			}
			// The label is only useful if the product's deriver reads exactly it; a `。` inside a code
			// span or a missing terminator would silently yield a longer title than the label.
			const label = body.slice(0, body.indexOf("。"));
			if (retrievalTitle(body) !== label) violations.push({ section: spec.heading, id, label, reasons: [`retrievalTitle returned "${retrievalTitle(body)}"`] });
			else compliant += 1;
		}
	}
	return { parsed: true, total, compliant, violations };
}

async function selfTest() {
	const good = [
		"# Project Memory",
		"",
		"## Project",
		"",
		"- 记忆超限·改指针段省钱。抬 `maxMemoryChars` 只买时间，结构杠杆是选段。（aaa）",
		"",
		"## Invariants",
		"",
		"- 换行前·先备份再改。每次都要现读。（bbb）",
		"",
		"## Pitfalls",
		"",
		"- 这条标题太长了而且没有分隔符。正文在这里，故意的失败样本。（ccc）",
		"",
		"- 主题词太多了·这条标签超过二十个字符的上限所以必须被判红。正文。（eee）",
		"",
		"## Index",
		"",
		"- 文档指针·查 docs 与技能。`docs/behavior.md` 拥有归档行为。（ddd）",
		"",
	].join("\n");
	const result = await checkDocument(good);
	const failed = result.violations.map((entry) => entry.id);
	const ok = result.parsed && result.total === 5 && result.compliant === 3 && failed.join(",") === "ccc,eee";
	const malformed = await checkDocument("# Not the four sections\n\n- one\n");
	const empty = await checkDocument("# Project Memory\n\n## Project\n\n## Invariants\n\n## Pitfalls\n\n## Index\n");
	console.log(
		JSON.stringify({
			goodDocument: { parsed: result.parsed, total: result.total, compliant: result.compliant, violating: failed },
			negativeControls: {
				malformedParsed: malformed.parsed,
				emptyTotal: empty.total,
			},
			verdict: ok && !malformed.parsed && empty.total === 0 ? "self-test PASS" : "self-test FAIL",
		}),
	);
	return ok && !malformed.parsed && empty.total === 0 ? 0 : 1;
}

const args = process.argv.slice(2);
if (args.includes("--self-test")) {
	process.exit(await selfTest());
}
const project = path.resolve(args[0] ?? root);
const memory = path.join(project, ".agents", "memory", "MEMORY.md");
let text;
try {
	text = fs.readFileSync(memory, "utf8");
} catch (error) {
	console.error(`cannot read ${memory}: ${error.message}`);
	process.exit(1);
}
const report = await checkDocument(text);
for (const entry of report.violations.slice(0, 12)) {
	console.log(`  [${entry.id}] ${entry.section}: ${entry.reasons.join("; ")} — ${entry.label}`);
}
if (report.violations.length > 12) console.log(`  … and ${report.violations.length - 12} more`);
console.log(
	JSON.stringify({
		document: path.relative(process.cwd(), memory),
		parsed: report.parsed,
		total: report.total,
		compliant: report.compliant,
		violations: report.violations.length,
	}),
);
process.exit(report.parsed && report.total > 0 && report.violations.length === 0 ? 0 : 1);
