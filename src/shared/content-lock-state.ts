import type { MutatorId, RelicId } from './contracts';

/**
 * The active content lock: what this build flavour ships. This module carries no game imports
 * so rules modules (floor schedule, mode catalog) can read the lock without a cycle;
 * `content-lock.ts` builds the demo and full locks from the catalogs.
 */

export type BuildFlavour = 'demo' | 'full';

/**
 * One line of the demo's "the full game adds" list, by id. The lock holds ids, not words: this
 * module stays a leaf, and the renderer turns each id into a translated line at render time
 * (`src/renderer/copy/fullGameLedgerCopy.ts`). A full-game mode's line is `mode.<catalog id>`.
 */
export type FullGameLedgerId =
    | 'mode.pass_and_play'
    | 'mutator_cycle'
    | 'starting_kits'
    | 'relic_pool'
    | 'relic_bans'
    | 'daily_seed'
    | 'steam_achievements';

export interface ContentLock {
    flavour: BuildFlavour;
    /** Mode ids the player can start. `null` means every catalog mode. */
    availableModeIds: ReadonlySet<string> | null;
    /** Mutator ids floors may roll. `null` means the full catalog. */
    mutatorPool: readonly MutatorId[] | null;
    steamAchievementsEnabled: boolean;
    /** Starting kit ids the setup sheet offers (`starting-kit-rules.ts`). `null` means every kit. */
    startingKitIds: readonly string[] | null;
    /**
     * Relics the stops never shelve in this build, applied as the run's ban list (`relic-ban-rules.ts`): the demo's thinner
     * pool rides the ban mechanism the shelf already has, so it needs no second filter. Empty in the full game.
     */
    heldBackRelicIds: readonly RelicId[];
    /** Whether the Collection's ban list can be edited. Off in the demo: its list is `heldBackRelicIds`. */
    relicBanListOpen: boolean;
    /** Whether Today's descent (`daily-seed.ts`) can be started. Off in the demo: its board is the full game's. */
    dailySeedOpen: boolean;
    /** Shown on the run-end screen in the demo, as ids the renderer translates. */
    fullGameLedger: readonly FullGameLedgerId[];
}

export const FULL_CONTENT_LOCK: ContentLock = {
    flavour: 'full',
    availableModeIds: null,
    mutatorPool: null,
    steamAchievementsEnabled: true,
    startingKitIds: null,
    heldBackRelicIds: [],
    relicBanListOpen: true,
    dailySeedOpen: true,
    fullGameLedger: []
};

export const resolveBuildFlavour = (raw: string | undefined | null): BuildFlavour =>
    raw?.trim().toLowerCase() === 'demo' ? 'demo' : 'full';

let activeLock: ContentLock = FULL_CONTENT_LOCK;

/** Set once at startup by the renderer (from `VITE_BUILD_FLAVOUR`) or the main process. */
export const setActiveContentLock = (lock: ContentLock): void => {
    activeLock = lock;
};

export const getActiveContentLock = (): ContentLock => activeLock;

export const isDemoBuild = (): boolean => activeLock.flavour === 'demo';

export const isModeAvailableInBuild = (modeId: string, lock: ContentLock = activeLock): boolean =>
    lock.availableModeIds === null || lock.availableModeIds.has(modeId);


export const filterMutatorsByContentLock = (ids: readonly MutatorId[], lock: ContentLock = activeLock): MutatorId[] =>
    lock.mutatorPool ? ids.filter((id) => lock.mutatorPool!.includes(id)) : [...ids];

export const isStartingKitInBuild = (kitId: string, lock: ContentLock = activeLock): boolean =>
    lock.startingKitIds === null || lock.startingKitIds.includes(kitId);

/** The kit a start may take in this build: a kit the build does not offer (a full game's share key in the demo) is dropped. */
export const startingKitForBuild = <K extends string>(kitId: K | null | undefined, lock: ContentLock = activeLock): K | null | undefined =>
    kitId && !isStartingKitInBuild(kitId, lock) ? null : kitId;

/**
 * The ban list a start takes in this build. The full game passes the player's (or a share key's) list through; the demo
 * replaces it with the relics it holds back, so every demo run draws from the same thinner shelf.
 */
export const relicBansForBuild = (requested: readonly RelicId[] | undefined, lock: ContentLock = activeLock): readonly RelicId[] | undefined =>
    lock.relicBanListOpen ? requested : [...lock.heldBackRelicIds];
