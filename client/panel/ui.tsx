/**
 * The project panel's view: one right-sidebar page listing this project's memory entries, its
 * skills and its task documents, letting a reader record one decision per memory entry and export
 * the whole decision list as paste-ready text.
 *
 * The page never writes the project's files. `MEMORY.md` is a derivative of the plugin-owned
 * journal, so a second writer here would be a second source of truth; the marks stay in this
 * machine's `localStorage`, and the export is how they reach the agent that owns the verbs.
 */

import {
	Button,
	InlineEditor,
	Input,
	Pill,
	SegmentedControl,
	Tag,
	writeClipboard,
} from "@deepseek-ai/dsh-client-ui-primitives";
import type { UseSidebarRightTabInfo } from "@deepseek-ai/dsh-client-ui-sidebar-right/client";
import { Component, Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildExport, marksKeyFor, readMarks, writeMarks } from "./parse.ts";
import { loadProject, type WorkspaceFiles } from "./remote.ts";
import type { Mark, Marks, MemoryEntry, PanelState, SkillRow as SkillRowData, TaskRow as TaskRowData, Verdict } from "./types.ts";

const DOUBT: Verdict = "doubt";
const RETIRE: Verdict = "retire";
const VERDICT_LABEL: Record<Verdict, string> = { [DOUBT]: "质疑", [RETIRE]: "待退休" };
const VERDICT_TONE: Record<Verdict, "info" | "warning"> = { [DOUBT]: "info", [RETIRE]: "warning" };

/** Prefix of the view switcher's DOM ids; the pane id keeps two panes distinct. */
const VIEWS_ID_PREFIX = "dsh-project-panel-views";

/**
 * The workspace-file namespace a mounted page reads through; resolved once by the registration and
 * handed down so a missing namespace degrades into a stated state instead of blocking the mount.
 */
export type WorkspaceFilesReader = () => WorkspaceFiles | undefined;

/** The guide/tab glyph: a card with three lines and a check. */
export function PanelGlyph({ size = 16 }: { size?: number }): JSX.Element {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			strokeWidth={1.3}
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<rect x={1.75} y={2.5} width={12.5} height={11} rx={2.25} />
			<path d="M4.5 6h5" />
			<path d="M4.5 8.75h3.25" />
			<path d="M9.5 10.25l1.35 1.35 2.4-2.6" />
		</svg>
	);
}

/** The chip title: the glyph, then the page name. */
export function PanelTabTitle(): JSX.Element {
	return (
		<Fragment>
			<span className="dshPpmTitleIcon">
				<PanelGlyph size={16} />
			</span>
			<span>项目面板</span>
		</Fragment>
	);
}

/** One memory entry: its id, its label, the two verdict chips and the reason line. */
function MemoryEntryRow({
	entry,
	mark,
	editing,
	draft,
	onVerdict,
	onOpenReason,
	onDraft,
	onSave,
	onCancel,
}: {
	entry: MemoryEntry;
	mark: Mark | undefined;
	editing: boolean;
	draft: string;
	onVerdict: (id: string, verdict: Verdict) => void;
	onOpenReason: (id: string) => void;
	onDraft: (value: string) => void;
	onSave: () => void;
	onCancel: () => void;
}): JSX.Element {
	const verdict = mark?.verdict;
	const markable = entry.id !== undefined;
	return (
		<li className="dshPpmEntry">
			<div className="dshPpmRow">
				{markable ? <span className="dshPpmId">{entry.id}</span> : null}
				{entry.duplicated === true ? <Tag tone="warning">id 重复</Tag> : null}
				<span className="dshPpmLabel" title={entry.text}>
					{entry.label}
				</span>
				{markable ? (
					<span className="dshPpmMarks">
						<Pill
							key={DOUBT}
							active={verdict === DOUBT}
							aria-pressed={verdict === DOUBT}
							title="我不同意这条：撤销确认，让下一次整理重新判定"
							onClick={() => onVerdict(entry.id as string, DOUBT)}
						>
							{VERDICT_LABEL[DOUBT]}
						</Pill>
						<Pill
							key={RETIRE}
							active={verdict === RETIRE}
							aria-pressed={verdict === RETIRE}
							title="这条该退了：按退休流程移出文档、留下墓碑"
							onClick={() => onVerdict(entry.id as string, RETIRE)}
						>
							{VERDICT_LABEL[RETIRE]}
						</Pill>
					</span>
				) : (
					<span className="dshPpmMeta">无 id</span>
				)}
			</div>
			{mark === undefined ? null : (
				<div className="dshPpmMark">
					<Tag tone={VERDICT_TONE[mark.verdict]}>{VERDICT_LABEL[mark.verdict]}</Tag>
					<button
						type="button"
						className={mark.reason.trim() === "" ? "dshPpmReason dshPpmReasonEmpty" : "dshPpmReason"}
						title={mark.reason.trim() === "" ? "写一句理由" : mark.reason}
						onClick={() => onOpenReason(entry.id as string)}
					>
						{mark.reason.trim() === "" ? "写一句理由" : mark.reason.trim()}
					</button>
				</div>
			)}
			{editing ? (
				<div className="dshPpmEditor">
					<InlineEditor
						value={draft}
						label={`${entry.label} 的标记理由`}
						onChange={onDraft}
						onSave={() => onSave()}
						onCancel={onCancel}
					/>
				</div>
			) : null}
		</li>
	);
}

/** A skill row: its name, whether autolearn owns it, and its own description. */
function SkillRow({ row }: { row: SkillRowData }): JSX.Element {
	return (
		<li className="dshPpmItem">
			<div className="dshPpmItemHead">
				<span className="dshPpmName" title={row.name}>
					{row.name}
				</span>
				{row.missing ? (
					<Tag tone="danger">缺 SKILL.md</Tag>
				) : (
					<Tag tone={row.managed ? "neutral" : "outline"}>{row.managed ? "自动学习" : "手写"}</Tag>
				)}
			</div>
			{row.description === "" ? null : <div className="dshPpmDesc">{row.description}</div>}
		</li>
	);
}

/** A task row: its slug, its derived status and the title it carries. */
function TaskRow({ row }: { row: TaskRowData }): JSX.Element {
	const meta: string[] = [];
	if (row.lastSeen !== undefined) meta.push(`lastSeen ${row.lastSeen}`);
	if (row.openTasks > 0) meta.push(`${row.openTasks} 条未完成`);
	return (
		<li className="dshPpmItem">
			<div className="dshPpmItemHead">
				<span className="dshPpmName" title={row.slug}>
					{row.slug}
				</span>
				{row.missing ? (
					<Tag tone="danger">读取失败</Tag>
				) : (
					<Tag tone="neutral">{row.status ?? "无状态行"}</Tag>
				)}
			</div>
			<div className="dshPpmDesc">{row.title}</div>
			{meta.length === 0 ? null : <div className="dshPpmMeta">{meta.join(" · ")}</div>}
		</li>
	);
}

/** One statement plus its optional code, used by every non-ready state. */
function StateBlock({
	line,
	code,
	action,
}: {
	line: string;
	code?: string;
	action?: JSX.Element;
}): JSX.Element {
	return (
		<div className="dshPpmState">
			<p className="dshPpmStateLine">{line}</p>
			{code === undefined ? null : <p className="dshPpmStateCode">{code}</p>}
			{action === undefined ? null : action}
		</div>
	);
}

/**
 * Turns a render failure inside the page into a stated error.
 *
 * The tab seat abdicates an entry that throws and then paints an empty cell, so without this a
 * broken page is an indistinguishable blank pane; here the message the reader needs stays visible.
 */
export class PanelBoundary extends Component<{ readonly children: JSX.Element }, { readonly error?: Error }> {
	override state: { readonly error?: Error } = {};

	static getDerivedStateFromError(error: Error): { error: Error } {
		return { error };
	}

	override render(): JSX.Element {
		const error = this.state.error;
		if (error !== undefined) {
			return <StateBlock line="项目面板渲染失败。" code={error.stack ?? error.message} />;
		}
		return this.props.children;
	}
}

/** Props the tab seat hands one body: the Session scope plus the tab-information hook. */
export interface ProjectPanelProps {	sessionId: string;
	useTabInfo: UseSidebarRightTabInfo;
	/** Resolves the workspace-file namespace; the registration owns the one lazy read. */
	files: WorkspaceFilesReader;
}

/** The whole page body. Reads once per open (and per 刷新), then renders one of three views. */
export function ProjectPanel({ sessionId, useTabInfo, files }: ProjectPanelProps): JSX.Element {
	const tab = useTabInfo();
	const signal = tab.tab.signal;
	const [token, setToken] = useState(0);
	const [state, setState] = useState<PanelState>({ phase: "loading" });
	const [view, setView] = useState("memory");
	const [query, setQuery] = useState("");
	const [marks, setMarks] = useState<Marks>({});
	const [storageKey, setStorageKey] = useState<string | undefined>(undefined);
	const [editing, setEditing] = useState<string | undefined>(undefined);
	const [draft, setDraft] = useState("");
	const [exporting, setExporting] = useState(false);
	const [copied, setCopied] = useState<boolean | undefined>(undefined);
	const textarea = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		let live = true;
		const controller = new AbortController();
		const abort = (): void => controller.abort();
		signal.addEventListener("abort", abort);
		const reader = files();
		if (reader === undefined) {
			setState({ phase: "unavailable" });
			return () => {
				signal.removeEventListener("abort", abort);
			};
		}
		setState({ phase: "loading" });
		loadProject(reader, sessionId, controller.signal).then(
			(next) => {
				if (!live) return;
				setState(next);
				const key = marksKeyFor(next.phase === "ready" ? next.root : undefined, sessionId);
				setStorageKey(key);
				setMarks(readMarks(key));
			},
			(error: unknown) => {
				if (!live) return;
				setState({ phase: "failed", detail: error instanceof Error ? error.message : String(error) });
			},
		);
		return () => {
			live = false;
			signal.removeEventListener("abort", abort);
			controller.abort();
		};
	}, [sessionId, signal, files, token]);

	const entries = state.phase === "ready" ? state.entries : [];

	const filtered = useMemo((): readonly { name: string; entries: readonly MemoryEntry[] }[] => {
		if (state.phase !== "ready") return [];
		const needle = query.trim().toLowerCase();
		if (needle === "") return state.sections;
		return state.sections
			.map((section) => ({
				name: section.name,
				entries: section.entries.filter((entry) =>
					`${entry.id ?? ""} ${entry.label} ${entry.section} ${entry.text}`.toLowerCase().includes(needle),
				),
			}))
			.filter((section) => section.entries.length > 0);
	}, [state, query]);

	const markedCount = entries.filter((entry) => entry.id !== undefined && marks[entry.id] !== undefined).length;

	const mark = useCallback(
		(entryId: string, verdict: Verdict) => {
			const existing = marks[entryId];
			const next: Record<string, Mark> = { ...marks };
			let opened = false;
			if (existing !== undefined && existing.verdict === verdict) {
				delete next[entryId];
			} else {
				next[entryId] = {
					verdict,
					reason: existing === undefined ? "" : existing.reason,
					at: new Date().toISOString(),
				};
				opened = true;
			}
			setMarks(next);
			writeMarks(storageKey, next);
			setEditing(opened ? entryId : undefined);
			setDraft(opened ? next[entryId].reason : "");
		},
		[marks, storageKey],
	);

	// The reason is saved as it is typed: closing the editor, switching rows,
	// switching views or reloading can never drop a half-written sentence.
	const changeDraft = useCallback(
		(value: string) => {
			setDraft(value);
			if (editing === undefined || marks[editing] === undefined) return;
			const next: Record<string, Mark> = { ...marks, [editing]: { ...marks[editing], reason: value } };
			setMarks(next);
			writeMarks(storageKey, next);
		},
		[editing, marks, storageKey],
	);

	const closeEditor = useCallback(() => {
		setEditing(undefined);
		setDraft("");
	}, []);

	const openReason = useCallback(
		(entryId: string) => {
			setEditing(entryId);
			setDraft(marks[entryId]?.reason ?? "");
		},
		[marks],
	);

	const exportText = useMemo(() => {
		if (state.phase !== "ready") return "";
		return buildExport({ root: state.root, entries: state.entries, marks, now: new Date() });
	}, [state, marks]);

	const copy = useCallback(() => {
		writeClipboard(exportText).then(
			(ok) => {
				setCopied(ok);
			},
			() => {
				setCopied(false);
			},
		);
	}, [exportText]);

	const startExport = useCallback(() => {
		setCopied(undefined);
		setExporting(true);
	}, []);

	useEffect(() => {
		if (!exporting) return;
		const node = textarea.current;
		if (node === null) return;
		node.focus();
		node.setSelectionRange(0, node.value.length);
	}, [exporting]);

	// The same page may be open in two panes; the pane id keeps the
	// switcher's tab and panel ids unique inside the document.
	const viewsId = `${VIEWS_ID_PREFIX}-${tab.panel.id}`;
	const views = [
		{ value: "memory", label: `记忆 ${entries.length}` },
		{ value: "skills", label: `技能 ${state.phase === "ready" ? state.skills.rows.length : 0}` },
		{ value: "tasks", label: `任务 ${state.phase === "ready" ? state.tasks.rows.length : 0}` },
	];

	const header = (
		<div className="dshPpmHeader">
			<div className="dshPpmHeading">
				<span className="dshPpmTitle">项目面板</span>
				<span className="dshPpmSub" title={state.phase === "ready" ? state.root : undefined}>
					{state.phase === "ready" ? (state.root ?? sessionId) : "记忆 · 技能 · 任务"}
				</span>
			</div>
			<Button
				size="sm"
				variant="ghost"
				disabled={state.phase === "loading"}
				onClick={() => {
					setExporting(false);
					setToken((value) => value + 1);
				}}
			>
				刷新
			</Button>
		</div>
	);

	if (exporting) {
		return (
			<div className="dshPpmPage">
				{header}
				<div className="dshPpmExport">
					<p className="dshPpmExportNote">
						把下面这段整段发给智能体：它写明每条决定和这个项目里对应的处理方式。标记仍只留在这台机器上。
					</p>
					<textarea
						ref={textarea}
						className="dshPpmExportText"
						readOnly
						spellCheck={false}
						value={exportText}
						aria-label="决策清单文本"
						onFocus={(event) => event.target.select()}
					/>
					<div className="dshPpmExportActions">
						<Button size="sm" variant="primary" onClick={copy}>
							复制
						</Button>
						<Button
							size="sm"
							variant="ghost"
							onClick={() => {
								setExporting(false);
							}}
						>
							返回
						</Button>
						{copied === undefined ? null : (
							<span className="dshPpmCopied" role="status">
								{copied ? "已复制" : "复制失败，请手动选中"}
							</span>
						)}
					</div>
				</div>
			</div>
		);
	}

	const tools = (
		<div className="dshPpmTools">
			<SegmentedControl
				id={viewsId}
				value={view}
				options={views}
				onChange={setView}
				label="项目面板视图"
			/>
			{view === "memory" && state.phase === "ready" ? (
				<Input
					className="dshPpmFilter"
					type="search"
					value={query}
					placeholder="筛选 id、标签或正文"
					aria-label="筛选记忆条目"
					onChange={(event) => setQuery(event.target.value)}
				/>
			) : null}
		</div>
	);

	let body: JSX.Element;
	if (state.phase === "loading") {
		body = <StateBlock line="读取中…" />;
	} else if (state.phase === "unavailable") {
		body = <StateBlock line="工作区文件服务不可用，读不到项目文件。" code="remote.workspaceFiles 未挂载" />;
	} else if (state.phase === "absent") {
		body = (
			<StateBlock
				line="这个项目没有 .agents/memory/MEMORY.md，没有可列出的记忆条目。"
				code={state.code}
				action={
					<Button size="sm" variant="outline" onClick={() => setToken((value) => value + 1)}>
						重试
					</Button>
				}
			/>
		);
	} else if (state.phase === "failed") {
		body = (
			<StateBlock
				line="读取项目文件失败。"
				code={state.detail}
				action={
					<Button size="sm" variant="outline" onClick={() => setToken((value) => value + 1)}>
						重试
					</Button>
				}
			/>
		);
	} else if (view === "memory") {
		body =
			filtered.length === 0 ? (
				<StateBlock line={entries.length === 0 ? "文档里没有解析出条目。" : "没有匹配的条目。"} />
			) : (
				<div>
					{filtered.map((section) => (
						<section key={section.name}>
							<div className="dshPpmGroup">
								<span className="dshPpmGroupName">{section.name}</span>
								<span>{String(section.entries.length)}</span>
							</div>
							<ul className="dshPpmEntries">
								{section.entries.map((entry, index) => (
									<MemoryEntryRow
										key={entry.id ?? `${entry.section}:${index}`}
										entry={entry}
										mark={entry.id === undefined ? undefined : marks[entry.id]}
										editing={entry.id !== undefined && editing === entry.id}
										draft={draft}
										onVerdict={mark}
										onOpenReason={openReason}
										onDraft={changeDraft}
										onSave={closeEditor}
										onCancel={closeEditor}
									/>
								))}
							</ul>
						</section>
					))}
				</div>
			);
	} else if (view === "skills") {
		body =
			state.skills.ok === false ? (
				<StateBlock line="这个项目没有可读的 .agents/skills 目录。" code={state.skills.code} />
			) : state.skills.rows.length === 0 ? (
				<StateBlock line="skills 目录是空的。" />
			) : (
				<ul className="dshPpmEntries">
					{state.skills.rows.map((row) => (
						<SkillRow key={row.name} row={row} />
					))}
				</ul>
			);
	} else {
		body =
			state.tasks.ok === false ? (
				<StateBlock line="读不到任务目录。" code={state.tasks.code} />
			) : state.tasks.rows.length === 0 ? (
				<StateBlock line="没有任务文档（.agents/memory/tasks/ 是空的）。" />
			) : (
				<ul className="dshPpmEntries">
					{state.tasks.rows.map((row) => (
						<TaskRow key={row.slug} row={row} />
					))}
				</ul>
			);
	}

	const foot = (
		<div className="dshPpmFoot">
			<span className="dshPpmFootNote">
				{state.phase === "ready"
					? `已标 ${markedCount} / ${entries.length}${state.truncated ? "（只读到第一页）" : ""} · 只读，标记只存本机`
					: "只读，标记只存本机"}
			</span>
			<Button size="sm" variant="outline" disabled={state.phase !== "ready"} onClick={startExport}>
				导出清单
			</Button>
		</div>
	);

	return (
		<div className="dshPpmPage">
			{header}
			{tools}
			<div className="dshPpmBody">{body}</div>
			{foot}
		</div>
	);
}
