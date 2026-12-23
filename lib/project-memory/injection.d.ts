/**
 * Progressive disclosure for the two documents injected into every turn's system prompt.
 *
 * The kept sections are the ones whose omission would be costly on the spot: `## Invariants` (a
 * wrong answer violates a rule) for the memory document, and `## Key points` for the session/task
 * documents. A bound task keeps `## Open tasks` inline too so continuation does not have to read for
 * the work still open; the project-level context points at its historical backlog instead, asking the
 * reader to verify current status before resuming. Every other section costs one pointer line naming
 * the file instead of its whole body, and the block ends with a read-first sentence. The split is by
 * heading, never by meaning: the headings are the ones the
 * render schemas own, so a section is either rendered whole or replaced by its own line and can
 * never take another's slot. A heading the spec does not name stays inline, and a document with no
 * usable heading is injected whole — a schema change degrades to the previous behaviour instead of
 * dropping content.
 *
 * The read-first sentence is not decoration: pi's own probe found a bare pointer leaves a
 * non-reading model answering confidently and wrongly, while the same pointer with this sentence
 * makes it read. The language follows the document, through the detector the handoff shares.
 */
import { type DocumentLanguage } from "../shared/language.js";
/** One string per language; either can be rendered into the same slot. */
type LocalizedText = Record<DocumentLanguage, string>;
interface InjectionSpec {
    /**
     * Headings declared as staying inline. The renderer does not branch on this: a heading with no
     * pointer is inline by construction, so the list states the intent and lets a test check coverage.
     */
    readonly keep: readonly string[];
    /** One line per indexed heading; a heading here must not also be kept. */
    readonly pointers: Readonly<Record<string, LocalizedText>>;
    /** Introduces the pointer list; `{path}` is replaced with the resolved path. */
    readonly heading: LocalizedText;
    /** The read-first sentence that follows the pointer list. */
    readonly instruction: LocalizedText;
    /** The path the pointers resolve to, shown to the reader. */
    readonly path: string;
}
/**
 * The level-two headings a rendered document actually carries, in document order.
 *
 * Exported so a test can derive its expectation from the same scan the renderer uses: a fence-blind
 * `/^## (.+)$/gm` reports a heading inside a fenced example, and the renderer — correctly — treats it
 * as content, so a test that scans by regex asks about a section that does not exist and turns a
 * correct render red. One rule, two readers.
 * @param text - a rendered document.
 * @returns each `## <heading>` outside a fenced block, duplicates preserved in order.
 */
export declare function documentHeadings(text: string): string[];
/**
 * The body for one injected document: the preamble and every document-level note stay inline, the
 * kept sections follow in document order, and the sections with a pointer are reduced to one line
 * each. `root` is where the pointer path resolves when the caller knows the project root, because
 * the reader's `read` tool resolves relative paths against its own cwd, not against the directory
 * the injected prompt was built in. Returns the text unchanged when no section has a pointer.
 */
export declare function renderProgressiveBody(text: string, spec: InjectionSpec, language: DocumentLanguage, root?: string): string;
/** The two documents as they enter the system prompt. Exported so a test can pin the specs. */
export declare const MEMORY_INJECTION: InjectionSpec;
export declare const CONTEXT_INJECTION: InjectionSpec;
/** MEMORY.md as it enters the system prompt. */
export declare function buildMemoryInjection(text: string, projectRoot: string): string;
/** CONTEXT.md as it enters the system prompt, the same shape as the memory injection. */
export declare function buildContextInjection(text: string, projectRoot: string): string;
/** The project-relative path of one task document, as the pointer block shows it. */
export declare function taskInjectionPath(slug: string): string;
/**
 * A task document enters the prompt through the same renderer CONTEXT.md uses, but under its own
 * spec: a bound session keeps `## Open tasks` inline so the unfinished work of the task survives
 * continuation without a read, while only `## Summary` becomes a pointer. What changes besides the
 * kept set is where the pointer resolves: a bound session's Summary is the task's, and the path must
 * name the task's own file or the read-first instruction would send the model to the wrong document.
 */
export declare function buildTaskInjection(text: string, projectRoot: string, slug: string): string;
/** One task as the "other tasks" block lists it: slug, derived status and label only. */
export interface TaskListEntry {
    readonly slug: string;
    readonly status: string;
    readonly title: string;
}
/**
 * The one-line-per-task list injected beside the context document.
 *
 * Deliberately small: a session's own task document is the state, and this block exists so the
 * model knows other workflows exist without paying for their bodies. The current task is excluded
 * (the caller removes it), and a project with no tasks produces no block at all — which is what
 * keeps an unbound session's prompt byte-identical to the pre-task behaviour.
 */
export declare function buildTaskListInjection(entries: readonly TaskListEntry[], language: DocumentLanguage): string;
export {};
