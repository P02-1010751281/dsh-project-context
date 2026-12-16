/**
 * The archive view's rendered document (Batch AD3): the second memory view, never injected.
 *
 * `MEMORY.archive.md` is a derived cache of the archive view in the journal, with the same
 * four-section grammar as `MEMORY.md` and no render cap. A v1 write renders it next to the core
 * document; prompt assembly only adds one pointer line when the file exists, parses, and is not
 * older than the journal, so a missing or stale artifact degrades to the previous prompt instead of
 * advertising content that is no longer there.
 */
import type { DocumentLanguage } from "../shared/language.js";
import { type OpLogState } from "./oplog.js";
/** The archive document's path shown to a reader, relative to the project root. */
export declare const ARCHIVE_DOC_PATH = ".agents/memory/MEMORY.archive.md";
/** Render the archive view of one fold state; no cap, because the archive is never injected. */
export declare function renderArchiveDocument(state: OpLogState): string;
/** Write the archive view's derived document (callers hold the memory lock). */
export declare function writeArchiveDocument(projectRoot: string, state: OpLogState): Promise<void>;
/**
 * Rebuild the derived archive document when it is missing or older than the journal, or remove it
 * when the archive view is empty. Best effort by contract, like the catalog rebuild: the caller
 * decides whether a failure is worth a log line. Returns whether the document changed.
 */
export declare function ensureArchiveDocument(projectRoot: string, limit?: number, coreLimit?: number): Promise<boolean>;
/**
 * How many archive entries the fresh archive document carries, or `undefined` when there is nothing
 * trustworthy to point at: the file is missing, unparseable, older than the journal, or empty.
 */
export declare function archiveDocumentCountSync(projectRoot: string): number | undefined;
/**
 * The one injected archive pointer line, or `""` when no fresh archive document exists.
 * Names both readers: the model reads the document; the user can print one entry with `/memory show`.
 */
export declare function archiveInjectionLineSync(projectRoot: string, language: DocumentLanguage): string;
