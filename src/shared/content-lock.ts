import type { MutatorId } from './contracts';
import {
    FULL_CONTENT_LOCK,
    resolveBuildFlavour,
    setActiveContentLock,
    type BuildFlavour,
    type ContentLock,
    type FullGameLedgerId
} from './content-lock-state';

/**
 * Demo vs full build content lock. One source of truth for what the demo flavour ships,
 * derived from `docs/STEAM_DEMO_CYCLE.md` §4: cap breadth, never run length.
 *
 * - Run length: uncapped in both flavours. Nothing here limits floors or runs.
 * - Modes: the demo ships the Classic dungeon run only; every other mode stays visible and
 *   is labelled "in the full game" by the Choose Your Path screen.
 * - Mutators: Act I of the endless cycle. Findables are untouched: they carry the depth.
 * - Steam achievements are off in the demo (Valve's recommendation); saves never carry over.
 *
 * The pools are written out rather than derived so this module imports no rules module. The
 * renderer entry activates the lock before the app graph loads, and `src/shared` has import
 * cycles that make evaluation order fragile; a leaf module cannot disturb them.
 * `content-lock.test.ts` asserts these lists still match the catalogs they came from.
 */

export type { BuildFlavour, ContentLock, FullGameLedgerId } from './content-lock-state';
export {
    filterMutatorsByContentLock,
    getActiveContentLock,
    isDemoBuild,
    isModeAvailableInBuild,
    resolveBuildFlavour,
    setActiveContentLock
} from './content-lock-state';

export const DEMO_MODE_IDS = ['classic'] as const;

/** Cycle floors whose mutators the demo may roll: Act I of the endless cycle. */
export const DEMO_MUTATOR_CYCLE_FLOORS = 4;

/** The mutators Act I schedules. */
export const DEMO_MUTATOR_IDS: readonly MutatorId[] = [
    'wide_recall',
    'short_memorize',
    'findables_floor',
    'silhouette_twist'
];

/** What the demo's run-end screen says the full game adds. Only what ships: every full-game mode
    the demo lacks (`mode.<catalog id>`, its line naming the catalog title) and nothing removed
    (`docs/REMOVED_MODES.md`); `content-lock.test.ts` holds it to `run-mode-catalog.ts`. The
    words live in `src/renderer/copy/fullGameLedgerCopy.ts`, so they are translated. */
export const FULL_GAME_LEDGER: readonly FullGameLedgerId[] = ['mode.pass_and_play', 'mutator_cycle', 'steam_achievements'];


export const getDemoMutatorPool = (): MutatorId[] => [...DEMO_MUTATOR_IDS];

export const getFullGameLedger = (): readonly FullGameLedgerId[] => FULL_GAME_LEDGER;

export const createContentLock = (flavour: BuildFlavour): ContentLock =>
    flavour === 'demo'
        ? {
              flavour,
              availableModeIds: new Set<string>(DEMO_MODE_IDS),
              mutatorPool: getDemoMutatorPool(),
              steamAchievementsEnabled: false,
              fullGameLedger: FULL_GAME_LEDGER
          }
        : FULL_CONTENT_LOCK;

/** Resolve the flavour from an environment value and make it the active lock. */
export const activateContentLockFromEnv = (raw: string | undefined | null): ContentLock => {
    const lock = createContentLock(resolveBuildFlavour(raw));
    setActiveContentLock(lock);
    return lock;
};
