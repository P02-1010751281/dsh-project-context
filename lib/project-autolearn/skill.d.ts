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
export declare const BANNED_SYNONYMS: readonly {
    readonly word: string;
    readonly canonical: string;
}[];
/** The banned synonyms a skill text carries, deduplicated in list order; empty means none. */
export declare function bannedSynonyms(text: string): {
    word: string;
    canonical: string;
}[];
/**
 * True when the body has at least one `##` section. A procedure written as one undivided block of
 * prose cannot be scanned for the step being executed, so the write path refuses it — the prompt
 * asks for `## When to use` first, but only this predicate is load-bearing.
 */
export declare function bodyHasSection(body: string): boolean;
/**
 * The body's first `##` heading, trimmed; `undefined` when it has none.
 *
 * The corpus contract is that this is `When to use`: a skill is opened for its trigger, and a body
 * that opens with anything else makes the reader find the trigger first. It is measured rather than
 * refused here because a proposal that ignores it is still a usable document; `check-skill-style`
 * holds the corpus to it.
 */
export declare function firstSectionHeading(body: string): string | undefined;
/**
 * True when the body carries steps in a shape a reader can execute: a list item or a table row.
 *
 * Numbered steps are preferred for an ordered procedure, but a matrix skill is a table with no steps
 * at all, so this predicate asks for the shape and not for the numbering.
 */
export declare function hasStepList(body: string): boolean;
/** At most this many reference files per skill: enough to move tables and literal lists out. */
export declare const MAX_SKILL_REFERENCES = 8;
/** A reference file is read the same way as a body, so it gets the same budget. */
export declare const MAX_SKILL_REFERENCE_CHARS = 20000;
/** A reason a body cannot become a skill plus reference files. */
export type SkillSplitProblem = "reference-misplaced" | "reference-invalid-name" | "reference-duplicate" | "reference-too-long" | "too-many-references";
/** One reference file: the slug in its path, the text that becomes the file. */
export interface SkillReference {
    readonly slug: string;
    readonly text: string;
}
/** Where a reference file lives, relative to the skill's own directory. */
export declare function referencePath(slug: string): string;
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
export declare function splitSkillReferences(body: string): {
    body: string;
    references: SkillReference[];
    problems: SkillSplitProblem[];
};
/**
 * The pointer block a split skill carries instead of the detail: the model that loads the skill has
 * to know the files exist, and a skill whose body silently lost a table would read as complete.
 */
export declare function referenceIndex(references: readonly SkillReference[]): string;
/**
 * The files a live skill becomes: the `SKILL.md` with the pointer block, and one file per reference.
 * A candidate stays one document (see `skillDocument`), because it has to be approved before it may
 * write anything beyond its own staging file.
 */
export declare function skillDocuments(skill: ProposedSkill): {
    main: string;
    files: {
        path: string;
        text: string;
    }[];
};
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
