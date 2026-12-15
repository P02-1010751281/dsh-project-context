/**
 * The host service views.
 *
 * Every service lookup in the repository lives here. The cores ask for a named view and never for a
 * service name, so a second host implements these getters against its own registry and the plugin
 * logic stays unchanged. Each view is a structural subset: undefined means "this profile does not
 * ship that service", which is a state the callers already handle deliberately.
 *
 * The getters accept {@link ServiceRegistry} rather than a full `Context` so the handoff watcher —
 * which is deliberately testable with a fake `{ get }` — uses the same seam.
 */
import type { Session as HostSession } from "@deepseek-ai/dsh-session";
import type { SessionProjectionMap } from "@deepseek-ai/dsh-session-projection";
import type { ProjectionKey, SessionProjectionRegistry,
	AgentsLike, HostServices, LiveSessionsLike, PermissionPresetsLike, SeedTargetLike, ServiceRegistry, SessionControllerLike,
	SessionTitleLike, SettingsLike, SubagentsLike, TokenMeterLike, WatchConversationLike, WatchSessionsLike, WorkspaceRegistryLike,
} from "../contract.js";
export type { AgentsLike, HostServices, LiveSessionsLike, PermissionPresetsLike, SeedTargetLike, ServiceRegistry, SessionControllerLike, SessionTitleLike, SettingsLike, SnapshotFace, SubagentsLike, TokenMeterLike, WatchConversationLike, WatchSessionsLike, WorkspaceRegistryLike } from "../contract.js";

// `ServiceRegistry` is declared in `../contract.js`; re-exported below for the watcher seam.

/** The permission-preset service's reserved "no table entry matches" value; never a switch target. */
export const CUSTOM_PERMISSION_PRESET = "custom";

// The service views are declared in `../contract.js`; re-exported below for the cores that name them.

export function workspaceRegistryOf(ctx: ServiceRegistry): WorkspaceRegistryLike | undefined {
	return ctx.get("workspaceRegistry") as WorkspaceRegistryLike | undefined;
}

export function permissionPresetsOf(ctx: ServiceRegistry): PermissionPresetsLike | undefined {
	return ctx.get("permissionPresets") as PermissionPresetsLike | undefined;
}

export function sessionsOf(ctx: ServiceRegistry): LiveSessionsLike | undefined {
	return ctx.get("sessions") as LiveSessionsLike | undefined;
}

export function seedAgentsOf(ctx: ServiceRegistry): { get?(id: string): SeedTargetLike | undefined } | undefined {
	return ctx.get("agents") as { get?(id: string): SeedTargetLike | undefined } | undefined;
}

export function settingsServiceOf(ctx: ServiceRegistry): SettingsLike | undefined {
	return ctx.get("settings") as SettingsLike | undefined;
}

export function tokenMeterOf(ctx: ServiceRegistry): TokenMeterLike | undefined {
	return ctx.get("tokenMeter") as TokenMeterLike | undefined;
}

export function sessionControllerOf(ctx: ServiceRegistry): SessionControllerLike | undefined {
	return ctx.get("sessionController") as SessionControllerLike | undefined;
}

export function subagentsOf(ctx: ServiceRegistry): SubagentsLike | undefined {
	return ctx.get("subagents") as SubagentsLike | undefined;
}

export function agentsOf(ctx: ServiceRegistry): AgentsLike | undefined {
	return ctx.get("agents") as AgentsLike | undefined;
}

export function sessionTitleOf(ctx: ServiceRegistry): SessionTitleLike | undefined {
	return ctx.get("sessionTitle") as SessionTitleLike | undefined;
}

export function watchSessionsOf(ctx: ServiceRegistry): WatchSessionsLike | undefined {
	return ctx.get("sessions") as WatchSessionsLike | undefined;
}

export function watchConversationOf(ctx: ServiceRegistry): WatchConversationLike | undefined {
	return ctx.get("conversation") as WatchConversationLike | undefined;
}

/**
 * Contract projection key → host projection key.
 *
 * The map is exhaustive over {@link ProjectionKey} (`satisfies`), so adding a contract key is a
 * compile error here, and the half the host's own map declares is checked against that map: rename
 * `contextBreakdown` upstream and this file stops compiling instead of the read silently returning
 * an empty value — the failure the contract's closed key union exists to prevent.
 * `todos` cannot be part of that check: the key is declared by `@deepseek-ai/dsh-tool-todo/types`,
 * which is outside this package's pinned type baseline, so the map in this program does not
 * contain it and it stays the named string the core also uses. `timeline` is the same case for the
 * experimental Timeline plugin (its `SessionProjectionMap` augmentation is not in this type baseline).
 */
/**
 * The dsh implementation of the contract's named views.
 *
 * The getters stay free functions because the watcher reads them through its own `{ get }` fake;
 * this object is what the façade hands a core, so a second harness replaces it and the cores keep
 * asking for a view by name.
 * @param ctx - the service lookup (the cordis context in production).
 * @returns one method per view, each `undefined` when the profile does not ship that service.
 */
export function hostServicesOf(ctx: ServiceRegistry): HostServices {
	return {
		workspaceRegistry: () => workspaceRegistryOf(ctx),
		permissionPresets: () => permissionPresetsOf(ctx),
		liveSessions: () => sessionsOf(ctx),
		seedAgents: () => seedAgentsOf(ctx),
		settings: () => settingsServiceOf(ctx),
		tokenMeter: () => tokenMeterOf(ctx),
		sessionController: () => sessionControllerOf(ctx),
		subagents: () => subagentsOf(ctx),
		agents: () => agentsOf(ctx),
		sessionTitle: () => sessionTitleOf(ctx),
		watchSessions: () => watchSessionsOf(ctx),
		watchConversation: () => watchConversationOf(ctx),
		projections: () => projectionsOf(ctx),
	};
}

const HOST_PROJECTION_KEYS = {
	contextBreakdown: "contextBreakdown" satisfies Extract<keyof SessionProjectionMap, string>,
	todos: "todos",
	timeline: "timeline",
} satisfies Record<ProjectionKey, string>;

/** Every key the host snapshot accepts from this adapter: its own, plus the one this program cannot declare. */
type HostProjectionKey =
	| Extract<keyof SessionProjectionMap, string>
	| typeof HOST_PROJECTION_KEYS.todos
	| typeof HOST_PROJECTION_KEYS.timeline;

/**
 * The host registry's read face: the host's own `Session` and value table, keyed by the host's
 * vocabulary plus the contract's undeclared key. The wrapper below converts that table into the
 * contract's {@link ProjectionValues}, so the conversion is checked where the two shapes meet.
 */
interface HostProjectionRegistry {
	snapshot(session: HostSession, keys?: readonly HostProjectionKey[]): { readonly values: Partial<SessionProjectionMap> };
}

/**
 * The session-projection registry, translated to the contract's key vocabulary.
 *
 * The translation is the point of this wrapper: a core names `contextBreakdown`/`todos`, the host
 * receives its own key, and the value table is converted where both shapes are named. A wrapper is
 * allocated per call (two call sites, once per pass or turn), which is the cost of keeping the key
 * vocabulary closed at the core boundary.
 * @param ctx - the service lookup.
 * @returns the contract face, or `undefined` when this profile ships no projection registry.
 */
export function projectionsOf(ctx: ServiceRegistry): SessionProjectionRegistry | undefined {
	const registry = ctx.get("sessionProjections") as HostProjectionRegistry | undefined;
	if (registry === undefined) return undefined;
	return {
		snapshot(session, keys) {
			const hostKeys: readonly HostProjectionKey[] = keys.map((key) => HOST_PROJECTION_KEYS[key]);
			// The one identity widening this adapter keeps, and it is documented rather than concealed:
			// every `Session` a core holds is a host `Session` instance (the contract's shape is the read
			// subset of it), but the contract types `id` as a plain string, so the host's branded
			// parameter cannot accept it structurally. Branding every session at every boundary would
			// cost a value-level conversion of an object the cores only ever pass through.
			const snapshot = registry.snapshot(session as unknown as HostSession, hostKeys);
			return { values: snapshot.values };
		},
	};
}
