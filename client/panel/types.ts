/** The two decisions the panel records; they mirror the verbs that own the real state. */
export type Verdict = "doubt" | "retire";

/** One recorded decision: who, why, and when it was taken. */
export interface Mark {
	readonly verdict: Verdict;
	readonly reason: string;
	readonly at?: string;
}

/** Entry id → decision. Ids are the same short hashes `/memory doubt <id>` takes. */
export type Marks = Readonly<Record<string, Mark>>;

/** One memory entry as the document states it. */
export interface MemoryEntry {
	/** The `（abc）` suffix, when the entry carries one. */
	readonly id?: string;
	readonly section: string;
	/** The entry body without its id suffix. */
	readonly text: string;
	/** A one-line label: the index title when known, else the first sentence. */
	readonly label: string;
	/** True when the document carries this id more than once; marks key on the id. */
	readonly duplicated?: boolean;
}

/** One `##` section with the entries that survived index-titling. */
export interface MemorySection {
	readonly name: string;
	readonly entries: readonly MemoryEntry[];
}

/** One skill row, as its own `SKILL.md` states it. */
export interface SkillRow {
	readonly name: string;
	readonly description: string;
	/** True when the body carries the autolearn marker. */
	readonly managed: boolean;
	/** True when the directory exists but its `SKILL.md` could not be read. */
	readonly missing: boolean;
}

/** One task row, as the document's header quote line states it. */
export interface TaskRow {
	readonly slug: string;
	readonly status?: string;
	readonly lastSeen?: string;
	readonly title: string;
	readonly openTasks: number;
	readonly missing?: boolean;
}

/** One directory read: the rows, plus whether the directory itself was readable. */
export interface Loaded<T> {
	readonly ok: boolean;
	readonly code?: string;
	readonly rows: readonly T[];
}

/** The page's load state: one of five phases, each with only the fields it needs. */
export type PanelState =
	| { readonly phase: "loading" }
	| { readonly phase: "unavailable" }
	| { readonly phase: "absent"; readonly code: string }
	| { readonly phase: "failed"; readonly detail: string }
	| {
			readonly phase: "ready";
			/** The workspace root implied by the memory file's absolute path. */
			readonly root?: string;
			readonly sections: readonly MemorySection[];
			readonly entries: readonly MemoryEntry[];
			readonly duplicateIds: readonly string[];
			/** True when the memory read was cut at the page cap. */
			readonly truncated: boolean;
			readonly skills: Loaded<SkillRow>;
			readonly tasks: Loaded<TaskRow>;
	  };
