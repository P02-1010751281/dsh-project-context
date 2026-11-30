/**
 * The autolearn prompts: the shared rules, the forward pass, and the backtrack pass.
 */
/**
 * How a learned skill must read. The corpus this replaced was 52 skills whose descriptions restated
 * their own bodies (median 305 characters, longest 490) and whose procedures ran as dense paragraphs;
 * the rules below are the four measurable properties `scripts/check-skill-style.mjs` reports, phrased
 * as instructions, plus the language and terminology requirements that cannot be measured.
 *
 * The shape and wording half is not decoration: `shapeRejection` refuses a body with no `##` section
 * and a body carrying a vague directive, so a proposal that ignores these rules is refused rather
 * than stored.
 */
export declare const SKILL_STYLE_RULES: readonly ["The description is the routing line, not the procedure: one sentence saying what the skill does and when to use it. It is injected into the catalog on every turn, so it must stay short.", "Start the body with `## When to use` (an optional `# Title` line may come first): the trigger in one or two sentences, plus what the skill is not for when that is not obvious.", "Then one `##` section per phase, and the steps as a list: one action per line, imperative, numbered when the order matters. A matrix skill may use a table instead of steps.", "Keep sentences short — at most one sentence in ten may run past 40 words.", "Write plain written English (or the project's own language): no metaphors, slogans, self-praise, or conversational filler.", "Use the project's terms as `docs/GLOSSARY.md` spells them, and never a form its banned-synonym table lists: the write path refuses those. Do not coin a synonym for a term that already exists.", "Give exact values — paths, commands, thresholds. Never write \"as needed\", \"appropriate\", \"if necessary\", or \"etc.\": the reader cannot act on them.", "Move long tables, literal lists and long examples out of the body into trailing `## Reference: <kebab-name>` sections. They become files under the skill's `references/` directory, loaded only when a step needs them; the body keeps the routing line and the steps, and a heading may not follow the first reference section."];
/**
 * The first look: memory, context, the index and the inventory. It carries **no** learned skill body
 * — a learned name becomes reusable only after the model asks for that body with `inspect_skill`,
 * which the follow-up attaches — so the prompt no longer grows with the learned population and the
 * skills past a character budget stop being silently overwritable.
 */
export declare function basePrompt(projectRoot: string, memoryText: string, contextText: string, indexText: string, skillsText: string): string;
/**
 * The follow-up: the material the first look asked for, and it is the only round that can show a
 * learned body. The session-log block and the untrusted-data warning appear only when logs are
 * actually attached, so a follow-up that carries bodies alone never claims to carry transcripts.
 */
export declare function backtrackPrompt(projectRoot: string, memoryText: string, skillsText: string, extracts: string, learnedText?: string, notShown?: readonly string[]): string;
