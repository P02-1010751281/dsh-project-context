/**
 * The numeric contracts shared by the host plugins and the client card: the character budgets of the
 * stored documents and the rendered prompt inputs, and the accepted range of a fixed window fraction
 * (the ratio branch of `handoffThreshold`).
 */
/** Default cap on the rendered memory document; the project's `maxMemoryChars` overrides it. */
export declare const MAX_MEMORY_CHARS = 40000;
/** Accepted bounds for `maxMemoryChars`: below this a memory is useless, above it cannot be re-emitted. */
export declare const MIN_MEMORY_CHARS = 4000;
export declare const MAX_MEMORY_CHARS_LIMIT = 200000;
/**
 * Default character budget of the injected core view (Batch AD3). The core view is the document every
 * request pays for; the archive view has no render cap, so this number is the whole prompt cost.
 */
export declare const CORE_MEMORY_CHARS = 16000;
/** Accepted bounds for `coreChars`; the same range `maxMemoryChars` accepts, stated once here. */
export declare const MIN_CORE_CHARS = 4000;
export declare const MAX_CORE_CHARS_LIMIT = 200000;
export declare const MAX_CONTEXT_CHARS = 32000;
export declare const MAX_CONVERSATION_CHARS = 50000;
export declare const MAX_SKILL_BODY_CHARS = 20000;
export declare const MAX_SUMMARY_CHARS = 6000;
export declare const MAX_LIST_ITEM_CHARS = 800;
/** Maximum bullet items a CONTEXT.md list section renders. */
export declare const MAX_LIST_ENTRIES = 50;
/**
 * Accepted range for a fixed window fraction — the ratio branch of `handoffThreshold` — the one source
 * the config validator, the settings schema, the command parser, the usage sentence and the card hints
 * all read, so no two of them can disagree about what a ratio may be.
 *
 * Exported as a **pair** on purpose. pi exported only its maximum, left a literal minimum in its parser,
 * and its guard stayed green while the parser accepted `0.95` that the validator then dropped back to the
 * default on the next load; the mirror mutation (move the minimum, keep the parser) slipped through both
 * the guard and the config tests. A guard on this pair must therefore cover both bounds, not one.
 */
export declare const MIN_THRESHOLD_RATIO = 0.1;
export declare const MAX_THRESHOLD_RATIO = 0.95;
/**
 * Accepted bounds for the two handoff budget amounts — the one source the settings schema, the config
 * validator, the `/handoff budget` parser and the settings card all read, so a value the card accepts
 * is a value the Host keeps. `summary` sizes the override report, `recent` sizes the verbatim tail.
 */
/**
 * Default for `handoffBudgetSummaryTokens`. It lives here rather than only in `config.ts` because the
 * card's hint states it: `config.ts` pulls `node:` modules, so the browser half cannot read
 * `DEFAULT_CONFIG` — and a default restated in copy is the drift class this file exists to prevent.
 */
export declare const DEFAULT_HANDOFF_SUMMARY_TOKENS = 64000;
export declare const MIN_HANDOFF_SUMMARY_TOKENS = 8000;
export declare const MAX_HANDOFF_SUMMARY_TOKENS = 200000;
export declare const MIN_HANDOFF_RECENT_TOKENS = 0;
export declare const MAX_HANDOFF_RECENT_TOKENS = 200000;
