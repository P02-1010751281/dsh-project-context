/**
 * The skill shapes and their rendering: the model's proposed skill, the `SKILL.md` document
 * it becomes, and the body/description safety checks every write goes through.
 */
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
export declare const MAX_SKILL_DESCRIPTION_CHARS = 120;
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
export declare const VAGUE_DIRECTIVE_PATTERNS: readonly RegExp[];
/** The vague directives a body carries, deduplicated and lowercased; empty means none. */
export declare function vagueDirectives(body: string): string[];
/**
 * True when the body has at least one `##` section. A procedure written as one undivided block of
 * prose cannot be scanned for the step being executed, so the write path refuses it — the prompt
 * asks for `## When to use` first, but only this predicate is load-bearing.
 */
export declare function bodyHasSection(body: string): boolean;
/** True when this `SKILL.md` carries the pipeline's provenance marker (frontmatter or body). */
export declare function autolearnProvenance(raw: string): boolean;
/** The body with the marker stripped, so a merge prompt never carries pipeline metadata. */
export declare function withoutAutolearnProvenance(body: string): string;
/** Everything after the `SKILL.md` frontmatter, marker included. */
export declare function skillBody(raw: string): string;
/**
 * The `SKILL.md` a promoted skill becomes: frontmatter, provenance marker, then the body.
 *
 * One owner for that document, so the marker cannot be forgotten in one of the write paths — the
 * pass's live publish and `/autolearn approve` both go through here.
 */
export declare function promotedDocument(name: string, description: string, body: string): string;
export declare function skillDocument(skill: ProposedSkill): string;
export declare function skillBodyUnsafe(body: string): boolean;
/** Description from a skill/candidate document's frontmatter. Exported for the plugin. */
export declare function skillDescription(raw: string, limit?: number): string;
