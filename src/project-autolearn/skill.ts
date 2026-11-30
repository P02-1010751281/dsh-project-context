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
 * True when the body has at least one `##` section. A procedure written as one undivided block of
 * prose cannot be scanned for the step being executed, so the write path refuses it — the prompt
 * asks for `## When to use` first, but only this predicate is load-bearing.
 */
export function bodyHasSection(body: string): boolean {
	return /^##\s+\S/m.test(body);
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
