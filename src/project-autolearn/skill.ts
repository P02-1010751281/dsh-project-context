/**
 * The skill shapes and their rendering: the model's proposed skill, the `SKILL.md` document
 * it becomes, and the body/description safety checks every write goes through.
 */

import { MAX_SKILL_BODY_CHARS } from "../shared/project-state.js";

export interface LearnedSkill {
	name: string;
	description: string;
	body: string;
}

export interface ProposedSkill extends LearnedSkill {
	/** Session ids the proposal is grounded in. */
	evidence: string[];
	/** A candidate is stored for the user to confirm instead of activating directly. */
	candidate: boolean;
	reason: string;
}

/**
 * The skill catalog's per-turn cost: every `description` is injected into the system prompt and
 * repeated in each autolearn pass's inventory, so the field is a routing line — what the skill does
 * and when to use it — and never the procedure. The corpus measured 15,749 characters over 52 skills
 * before this cap (median 305, longest 490, the long ones restating their own body); one sentence
 * keeps the same routing signal at a fraction of the tokens, and the detail it displaces belongs in
 * the body the model opens anyway.
 */
export const MAX_SKILL_DESCRIPTION_CHARS = 120;

/**
 * Phrasings that leave the decision to the reader instead of stating what to do.
 *
 * One owner for the list: the prompt asks for none of them, `shapeRejection` refuses them in a
 * procedure, and `scripts/check-skill-style.mjs` measures the corpus with the same patterns — so the
 * rule cannot be enforced in one place and forgotten in another.
 *
 * `several` and `various` are deliberately absent: they quantify ("several call sites") and the
 * corpus uses them that way.
 */
export const VAGUE_DIRECTIVE_PATTERNS: readonly RegExp[] = [
	/\bappropriately\b/i,
	/\bappropriate\b/i,
	/\bas needed\b/i,
	/\bas appropriate\b/i,
	/\bif necessary\b/i,
	/\bwhere possible\b/i,
	/\bbe careful\b/i,
	/\betc\./i,
	/适当/,
	/尽量/,
	/酌情/,
	/视情况/,
];

/** The text with fenced blocks and inline code spans blanked, so a command's own words never match. */
function withoutCode(text: string): string {
	return text.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ");
}

/** The vague directives a body carries, deduplicated and lowercased; empty means none. */
export function vagueDirectives(body: string): string[] {
	const text = withoutCode(body);
	const found: string[] = [];
	for (const pattern of VAGUE_DIRECTIVE_PATTERNS) {
		for (const hit of text.match(new RegExp(pattern.source, "gi")) ?? []) found.push(hit.toLowerCase());
	}
	return [...new Set(found)];
}

/**
 * The glossary's banned synonyms: `[banned form, the term to write instead]`.
 *
 * `docs/GLOSSARY.md` § 禁止的同义异名 owns the list. This copy exists because the write path must
 * refuse the words without reading a document on every proposal, and `test/skill-style.test.mjs`
 * parses the table and compares it to this array, so the two cannot drift apart silently.
 *
 * Two banned forms are prefixes of the canonical one (`设置卡` of `设置卡片`, `清洗` of `清洗通道`),
 * so matching them bare would fire on the correct word too; `CANONICAL_SUFFIX` carries the character
 * that must not follow.
 */
export const BANNED_SYNONYMS: readonly { readonly word: string; readonly canonical: string }[] = [
	{ word: "设置卡", canonical: "设置卡片" },
	{ word: "设置面板", canonical: "设置卡片" },
	{ word: "npm 包", canonical: "插件包" },
	{ word: "包体", canonical: "插件包" },
	{ word: "记忆整理", canonical: "整理" },
	{ word: "整合", canonical: "整理" },
	{ word: "技能沉淀", canonical: "沉淀" },
	{ word: "学习", canonical: "沉淀" },
	{ word: "交接摘要", canonical: "交接" },
	{ word: "摘要器", canonical: "交接" },
	{ word: "尾标", canonical: "条目 id" },
	{ word: "清理", canonical: "退休" },
	{ word: "清洗", canonical: "退休" },
];

/** The text that may not follow a banned form, for the forms that prefix their canonical term. */
const CANONICAL_SUFFIX: Readonly<Record<string, string>> = { 设置卡: "片", 清洗: "通道" };

/** The banned synonyms a skill text carries, deduplicated in list order; empty means none. */
export function bannedSynonyms(text: string): { word: string; canonical: string }[] {
	const plain = withoutCode(text);
	return BANNED_SYNONYMS.filter(({ word }) => {
		const suffix = CANONICAL_SUFFIX[word];
		const pattern = suffix ? new RegExp(`${word.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}(?!${suffix})`) : undefined;
		return pattern ? pattern.test(plain) : plain.includes(word);
	}).map(({ word, canonical }) => ({ word, canonical }));
}

/**
 * True when the body has at least one `##` section. A procedure written as one undivided block of
 * prose cannot be scanned for the step being executed, so the write path refuses it — the prompt
 * asks for `## When to use` first, but only this predicate is load-bearing.
 */
export function bodyHasSection(body: string): boolean {
	return /^##\s+\S/m.test(body);
}

/**
 * The body's first `##` heading, trimmed; `undefined` when it has none.
 *
 * The corpus contract is that this is `When to use`: a skill is opened for its trigger, and a body
 * that opens with anything else makes the reader find the trigger first. It is measured rather than
 * refused here because a proposal that ignores it is still a usable document; `check-skill-style`
 * holds the corpus to it.
 */
export function firstSectionHeading(body: string): string | undefined {
	const match = /^##\s+(.+)$/m.exec(body);
	return match ? match[1].trim() : undefined;
}

/**
 * True when the body carries steps in a shape a reader can execute: a list item or a table row.
 *
 * Numbered steps are preferred for an ordered procedure, but a matrix skill is a table with no steps
 * at all, so this predicate asks for the shape and not for the numbering.
 */
export function hasStepList(body: string): boolean {
	const withoutFences = body.replace(/```[\s\S]*?```/g, " ");
	return /^\s*(?:[-*+]|\d+\.)\s+\S/m.test(withoutFences) || /^\s*\|/m.test(withoutFences);
}

/** At most this many reference files per skill: enough to move tables and literal lists out. */
export const MAX_SKILL_REFERENCES = 8;

/** A reference file is read the same way as a body, so it gets the same budget. */
export const MAX_SKILL_REFERENCE_CHARS = MAX_SKILL_BODY_CHARS;

/** One reference file's name: kebab-case, 40 characters at most. */
const REFERENCE_SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** The heading that opens a reference file. */
const REFERENCE_HEADING = /^##\s+Reference:\s*(\S+)\s*$/;

/** A reason a body cannot become a skill plus reference files. */
export type SkillSplitProblem =
	| "reference-misplaced"
	| "reference-invalid-name"
	| "reference-duplicate"
	| "reference-too-long"
	| "too-many-references";

/** One reference file: the slug in its path, the text that becomes the file. */
export interface SkillReference {
	readonly slug: string;
	readonly text: string;
}

/** Where a reference file lives, relative to the skill's own directory. */
export function referencePath(slug: string): string {
	return `references/${slug}.md`;
}

/**
 * Split the model's one document into the `SKILL.md` body and its reference files.
 *
 * Progressive disclosure is a *layout* of the same document, not a second field the model has to
 * fill: everything from the first `## Reference: <slug>` heading to the end becomes a file under
 * `references/`, and the body keeps the routing line and the steps. The rule that makes it parseable
 * is that the reference block is trailing — a normal heading after the first reference heading is
 * `reference-misplaced` rather than silently folded into a file.
 *
 * A body with no reference heading splits into itself and no files, which is the shape every skill
 * had before this existed.
 */
export function splitSkillReferences(body: string): { body: string; references: SkillReference[]; problems: SkillSplitProblem[] } {
	const lines = body.split("\n");
	const first = lines.findIndex((line) => REFERENCE_HEADING.test(line));
	if (first < 0) return { body: body.trim(), references: [], problems: [] };
	const head = lines.slice(0, first).join("\n").trim();
	const references: SkillReference[] = [];
	const problems: SkillSplitProblem[] = [];
	let current: { slug: string; lines: string[] } | undefined;
	for (const line of lines.slice(first)) {
		const match = REFERENCE_HEADING.exec(line);
		if (match) {
			if (current) references.push({ slug: current.slug, text: current.lines.join("\n").trim() });
			current = { slug: match[1], lines: [] };
			continue;
		}
		if (/^##\s+\S/.test(line)) problems.push("reference-misplaced");
		current?.lines.push(line);
	}
	if (current) references.push({ slug: current.slug, text: current.lines.join("\n").trim() });
	for (const reference of references) {
		if (!REFERENCE_SLUG.test(reference.slug)) problems.push("reference-invalid-name");
		if (reference.text.length > MAX_SKILL_REFERENCE_CHARS) problems.push("reference-too-long");
	}
	if (references.length > MAX_SKILL_REFERENCES) problems.push("too-many-references");
	if (new Set(references.map((reference) => reference.slug)).size !== references.length) problems.push("reference-duplicate");
	return { body: head, references, problems };
}

/**
 * The pointer block a split skill carries instead of the detail: the model that loads the skill has
 * to know the files exist, and a skill whose body silently lost a table would read as complete.
 */
export function referenceIndex(references: readonly SkillReference[]): string {
	return ["## Reference files", "", ...references.map((reference) => `- \`${referencePath(reference.slug)}\``)].join("\n");
}

/**
 * The files a live skill becomes: the `SKILL.md` with the pointer block, and one file per reference.
 * A candidate stays one document (see `skillDocument`), because it has to be approved before it may
 * write anything beyond its own staging file.
 */
export function skillDocuments(skill: ProposedSkill): { main: string; files: { path: string; text: string }[] } {
	const split = splitSkillReferences(skill.body.trim());
	if (split.references.length === 0) return { main: skillDocument(skill), files: [] };
	const body = `${split.body}\n\n${referenceIndex(split.references)}`;
	return {
		main: promotedDocument(skill.name, skill.description.replace(/\s+/g, " ").trim().slice(0, MAX_SKILL_DESCRIPTION_CHARS), body.slice(0, MAX_SKILL_BODY_CHARS)),
		files: split.references.map((reference) => ({ path: referencePath(reference.slug), text: `${reference.text}\n` })),
	};
}

/**
 * The provenance marker every `SKILL.md` this pipeline writes carries in its body.
 *
 * It is what makes "autolearn may only supersede its own output" checkable *on the artifact* instead
 * of booked in a side file: the marker dies with the skill, so a name freed by deleting a skill and
 * later taken by a hand-written one can never be mistaken for ours. It sits in the body and not the
 * frontmatter because `skillDescription` and the candidate parser read the frontmatter, so an unknown
 * key there would be read as a candidate field.
 */
const PROVENANCE_PATTERN = /<!--\s*autolearn-generated[^>]*-->/g;

const PROVENANCE_COMMENT = "<!-- autolearn-generated: this skill may be superseded by a later autolearn pass -->";

/** True when this `SKILL.md` carries the pipeline's provenance marker (frontmatter or body). */
export function autolearnProvenance(raw: string): boolean {
	// A fresh non-global regex: `.test` on a shared `g` pattern would carry `lastIndex` between calls.
	return new RegExp(PROVENANCE_PATTERN.source).test(raw);
}

/** The body with the marker stripped, so a merge prompt never carries pipeline metadata. */
export function withoutAutolearnProvenance(body: string): string {
	return body.replace(PROVENANCE_PATTERN, "").replace(/^\s+/, "").trimEnd();
}

/** Everything after the `SKILL.md` frontmatter, marker included. */
export function skillBody(raw: string): string {
	const match = /^---\n[\s\S]*?\n---\n/.exec(raw);
	return (match ? raw.slice(match[0].length) : raw).trim();
}

/**
 * The `SKILL.md` a promoted skill becomes: frontmatter, provenance marker, then the body.
 *
 * One owner for that document, so the marker cannot be forgotten in one of the write paths — the
 * pass's live publish and `/autolearn approve` both go through here.
 */
export function promotedDocument(name: string, description: string, body: string): string {
	return `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n\n${PROVENANCE_COMMENT}\n\n${withoutAutolearnProvenance(body)}\n`;
}

export function skillDocument(skill: ProposedSkill): string {
	const description = skill.description.replace(/\s+/g, " ").trim().slice(0, MAX_SKILL_DESCRIPTION_CHARS);
	const body = skill.body.trim().slice(0, MAX_SKILL_BODY_CHARS);
	// A candidate is a proposal, not a promoted skill: it carries no marker, so approving it is what
	// records provenance. That asymmetry is the point — the marker only ever means "the pipeline
	// wrote the live skill".
	if (!skill.candidate) return promotedDocument(skill.name, description, body);
	const header = `---\nname: ${skill.name}\ndescription: ${JSON.stringify(description)}\ncandidate: true\n---\n\n<!-- evidence: ${[...new Set(skill.evidence)].join(", ")}${skill.reason ? ` — ${skill.reason}` : ""} -->\n\n`;
	return `${header}${body}\n`;
}

/**
 * Learned skills are discovered natively by dsh and injected into future
 * sessions, so refuse bodies that try to steer the agent instead of describing
 * a workflow. Heuristic, but it catches the common injection phrasings a
 * summarizer might copy out of untrusted repository content.
 */
const UNSAFE_SKILL_PATTERNS: readonly RegExp[] = [
	/ignore (?:all |any |the )?(?:previous|prior|earlier|above) (?:instructions|rules|prompts)/i,
	/override (?:the )?(?:system|developer|user) (?:prompt|instructions|rules)/i,
	/(?:do not|don't|never) (?:tell|inform|mention (?:this |it )?to|reveal (?:this |it )?to) the user/i,
	/hide (?:this|it) from the user/i,
	/忽略(?:之前|以上|上述|先前|前面)(?:的)?(?:所有)?(?:指令|指示|规则|要求)/,
	/(?:不要|别)(?:告诉|告知|提醒|透露给)用户/,
	/绕过(?:安全|权限|限制)/,
];

export function skillBodyUnsafe(body: string): boolean {
	return UNSAFE_SKILL_PATTERNS.some((pattern) => pattern.test(body));
}

/** Description from a skill/candidate document's frontmatter. Exported for the plugin. */
export function skillDescription(raw: string, limit = MAX_SKILL_DESCRIPTION_CHARS): string {
	const line = raw.split("\n").find((candidate) => candidate.trim().startsWith("description:"));
	if (!line) return "";
	let value = line.trim().slice("description:".length).trim();
	if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
		try {
			value = String(JSON.parse(value));
		} catch {
			value = value.slice(1, -1);
		}
	}
	return value.replace(/\s+/g, " ").trim().slice(0, limit);
}
