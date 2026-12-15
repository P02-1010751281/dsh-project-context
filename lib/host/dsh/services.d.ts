import type { SessionProjectionRegistry, AgentsLike, HostServices, LiveSessionsLike, PermissionPresetsLike, SeedTargetLike, ServiceRegistry, SessionControllerLike, SessionTitleLike, SettingsLike, SubagentsLike, TokenMeterLike, WatchConversationLike, WatchSessionsLike, WorkspaceRegistryLike } from "../contract.js";
export type { AgentsLike, HostServices, LiveSessionsLike, PermissionPresetsLike, SeedTargetLike, ServiceRegistry, SessionControllerLike, SessionTitleLike, SettingsLike, SnapshotFace, SubagentsLike, TokenMeterLike, WatchConversationLike, WatchSessionsLike, WorkspaceRegistryLike } from "../contract.js";
/** The permission-preset service's reserved "no table entry matches" value; never a switch target. */
export declare const CUSTOM_PERMISSION_PRESET = "custom";
export declare function workspaceRegistryOf(ctx: ServiceRegistry): WorkspaceRegistryLike | undefined;
export declare function permissionPresetsOf(ctx: ServiceRegistry): PermissionPresetsLike | undefined;
export declare function sessionsOf(ctx: ServiceRegistry): LiveSessionsLike | undefined;
export declare function seedAgentsOf(ctx: ServiceRegistry): {
    get?(id: string): SeedTargetLike | undefined;
} | undefined;
export declare function settingsServiceOf(ctx: ServiceRegistry): SettingsLike | undefined;
export declare function tokenMeterOf(ctx: ServiceRegistry): TokenMeterLike | undefined;
export declare function sessionControllerOf(ctx: ServiceRegistry): SessionControllerLike | undefined;
export declare function subagentsOf(ctx: ServiceRegistry): SubagentsLike | undefined;
export declare function agentsOf(ctx: ServiceRegistry): AgentsLike | undefined;
export declare function sessionTitleOf(ctx: ServiceRegistry): SessionTitleLike | undefined;
export declare function watchSessionsOf(ctx: ServiceRegistry): WatchSessionsLike | undefined;
export declare function watchConversationOf(ctx: ServiceRegistry): WatchConversationLike | undefined;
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
export declare function hostServicesOf(ctx: ServiceRegistry): HostServices;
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
export declare function projectionsOf(ctx: ServiceRegistry): SessionProjectionRegistry | undefined;
