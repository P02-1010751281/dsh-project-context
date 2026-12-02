/**
 * Register the project panel as one right-sidebar tab type: its static face and guide entry, its
 * body and chip title under its own key, and the teardown that removes exactly what it added.
 *
 * The workspace-file namespace is resolved lazily on first use: a product build without it keeps
 * the page mounted and states that the service is unavailable, instead of failing the registration
 * (which would take the sidebar's own chrome down with it).
 */

import type { Context as ClientContext } from "@deepseek-ai/cordis";
import type {} from "@deepseek-ai/dsh-client-ui-renderer/client";
// Type-only: pulls the sidebar's Context merge (ctx.sidebarRight, ctx.sidebarRightTabs).
import type { UseSidebarRightTabInfo } from "@deepseek-ai/dsh-client-ui-sidebar-right/client";
import type { JSX } from "react";
import type { WorkspaceFiles } from "./remote.ts";
import { installStyles, removeStyles } from "./styles.ts";
import { PanelBoundary, PanelGlyph, PanelTabTitle, ProjectPanel } from "./ui.tsx";

/** Package name; also the tab type's registration identity and the key both seats dispatch. */
const PACKAGE = "dsh-project-context";

/** Page kind: unique, and what opening the page names. */
const TAB_KIND = "dsh-project-context-panel";

/** The part of the client context this registration reads; the Remote namespace is looked up lazily. */
interface RemoteCarrier {
	readonly remote?: { readonly workspaceFiles?: WorkspaceFiles };
}

/** Extra props the registration injects into the body: the Session the tab is scoped to. */
interface PanelInject {
	readonly sessionId: string;
}

/** What the tab seat hands the body beyond the framework's own shares. */
type PanelSeatProps = PanelInject & { readonly useTabInfo: UseSidebarRightTabInfo };

/** The one live Remote namespace; resolved by the optional injection below and cleared on teardown. */
let filesApi: WorkspaceFiles | undefined;

/**
 * The workspace file Remote, read lazily so a missing namespace degrades into a stated error
 * instead of keeping the whole page from mounting.
 *
 * It is never read off the context directly: cordis' context proxy throws
 * `cannot get property "remote" without inject` for a fiber that did not declare the service, and
 * that throw took the whole page down to a blank cell (the seat abdicates a body that throws, so a
 * broken read looked exactly like a page that never rendered). The namespace arrives through the
 * optional injection in {@link applyProjectPanel} instead.
 * @returns the Remote namespace, or undefined when the product does not serve it.
 */
function workspaceFiles(): WorkspaceFiles | undefined {
	return filesApi;
}

/** The body under the page's own key: the page plus the lazy Remote resolver. */
function PanelBody({ sessionId, useTabInfo }: PanelSeatProps): JSX.Element {
	return (
		<PanelBoundary>
			<ProjectPanel sessionId={sessionId} useTabInfo={useTabInfo} files={workspaceFiles} />
		</PanelBoundary>
	);
}

/**
 * Register the page type, its body and its title, and take them back out on unload — closing only
 * the tabs of this page's own kind.
 * @param ctx - client root context carrying the sidebar seats and the slot registry.
 */
export function applyProjectPanel(ctx: ClientContext): void {
	installStyles();

	// The Remote carrier and its workspace-file namespace. Both are optional in the same sense as
	// the sidebar seats: a client without them keeps the page and reports the absence. Declaring
	// them here, rather than reading `ctx.remote` on first use, is also the only legal access — the
	// context proxy throws for a service the fiber did not inject.
	ctx.inject(["remote", "remote.workspaceFiles"], (remoteCtx) => {
		filesApi = (remoteCtx as unknown as RemoteCarrier).remote?.workspaceFiles;
		remoteCtx.effect(
			() => () => {
				filesApi = undefined;
			},
			"project-context: project panel workspace files",
		);
	});

	ctx.effect(
		() =>
			ctx.sidebarRightTabs.register({
				id: PACKAGE,
				kind: TAB_KIND,
				title: () => "项目面板",
				guide: [
					{
						id: "project-panel",
						order: 45,
						title: () => "项目面板",
						description: () => "记忆条目、技能状态与任务文件",
						icon: PanelGlyph,
					},
				],
			}),
		"project-context: project panel type",
	);
	ctx.slots.inject("sidebar.right.pane.tab", () =>
		ctx.slots.register<"sidebar.right.pane.tab", PanelInject>(
			{
				name: "sidebar.right.pane.tab",
				key: PACKAGE,
				inject: (sessionId: string) => ({ sessionId }),
			},
			PanelBody,
		),
	);
	ctx.slots.inject("sidebar.right.pane.tab.title", () =>
		ctx.slots.register({ name: "sidebar.right.pane.tab.title", key: PACKAGE }, PanelTabTitle),
	);
	ctx.effect(
		() => () => {
			for (const open of ctx.sidebarRight.openTabs.getSnapshot()) {
				if (open.kind !== TAB_KIND) continue;
				try {
					ctx.sidebarRight.closeIn(open.sessionId, open.tabId);
				} catch {
					// A Session this window never adopted has no live store to close into. Its saved layout
					// is the sidebar package's to reconcile; this plugin does not rewrite another
					// package's layout state.
				}
			}
			removeStyles();
		},
		"project-context: project panel teardown",
	);
}
