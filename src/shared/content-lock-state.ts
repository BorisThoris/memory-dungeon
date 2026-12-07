import type { MutatorId } from './contracts';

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
export type FullGameLedgerId = 'mode.pass_and_play' | 'mutator_cycle' | 'steam_achievements';

export interface ContentLock {
    flavour: BuildFlavour;
    /** Mode ids the player can start. `null` means every catalog mode. */
    availableModeIds: ReadonlySet<string> | null;
    /** Mutator ids floors may roll. `null` means the full catalog. */
    mutatorPool: readonly MutatorId[] | null;
    steamAchievementsEnabled: boolean;
    /** Shown on the run-end screen in the demo, as ids the renderer translates. */
    fullGameLedger: readonly FullGameLedgerId[];
}

export const FULL_CONTENT_LOCK: ContentLock = {
    flavour: 'full',
    availableModeIds: null,
    mutatorPool: null,
    steamAchievementsEnabled: true,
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
