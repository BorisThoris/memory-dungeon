import type { RelicId, RunState } from './contracts';
import { getChainTier, runChainTier, type ChainTier } from './chain-tier-rules';
import type { PoolMatchContext, RelicPoolHook } from './relic-pool-hooks';
import { countRelicUse, poolFloorScratch, recordRelicTrigger, withPoolFloorScratch } from './relic-pool-hooks';
import { relicUsesThisFloor } from './relic-trigger-log';
import { reapTarget } from './relic-pool-harvest';
import { runNonNegativeInteger } from './run-number-guards';

/**
 * **The relic pool, forge family** (rules 127; `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`, "Rules 127"). The
 * competitor gap (`docs/product/COMPETITOR_GAPS_2026-12-08.md`, the relic pool row) asks for more rule-bending relics, the
 * shelf's growth rules ask for them uncommon or rare, and the pick-share bar's buyer ranks lives first, so each of these
 * acts on lives: on its beat it takes a pair off the board as a bomb does (no turn, no score, never the floor's last pair).
 * What sets the family apart is where the beat comes from and which pair goes:
 *
 * - **The beat is the chain and its pop** (`chain-tier-rules.ts`, `chunk-break-rules.ts`), the ladder the HUD shows: a
 *   match the pop left alone, a link of an unbroken chain, a rung climbed. The harvest relics count matches or read the
 *   cards; these read the combo.
 * - **The pair is the widest one** of those whose two cards no one has turned on the floor since its study: the pair whose
 *   cards lie farthest apart, the one a memory of the study holds worst (`reapTarget`'s 'widest'). Still on a Fold floor only
 *   in the match's own room, and only cards that lay face down as the turn began.
 *
 * - **Flint** (lives, uncommon): a match whose pop takes no other pair strikes one, `FLINT_PER_FLOOR` times a floor. The fire
 *   catches where the pop did not: it pays on the cold matches of a floor's opening and of a broken chain.
 * - **Anvil** (lives, uncommon): every `ANVIL_EVERY`th link of an unbroken chain (a chain carried over the stairs counts)
 *   strikes one, `ANVIL_PER_FLOOR` times a floor. A miss starts the count again: it asks the player to hold the chain.
 * - **Quench Tongs** (lives, uncommon): a match that lifts the chain onto a higher rung (Clean, Sharp, Fever) strikes
 *   `QUENCH_TONGS_EXTRA` pair more than the rung's place on the ladder (two at Clean, three at Sharp or Fever),
 *   `QUENCH_TONGS_PER_FLOOR` pairs a floor. (Probe 1 struck one per rung, one at Clean: under the lives bar; the one retune.)
 *
 * Taking a pair without a turn acts on lives within a floor, as the Spade, the Scythe and the pops do
 * (`relic-design-rules.ts`). Each is gated twice: on `FORGE_POOL_FROM` (read by `relic-pool-rules.ts` through
 * `RELIC_POOL_FROM_BY_ID`) and on readiness (`FORGE_POOL_READY`). Rules 126 and older never shelve, gift or fire any of them.
 * The pair is taken by the turn seam's `takePair` (`PoolMatchContext`), and the pop's size comes from the seam's `popPairs`.
 */
export const FORGE_POOL_FROM = 127;

/** Pairs a floor the Flint strikes. */
export const FLINT_PER_FLOOR = 3;

/** The Anvil's beat: every this many links of an unbroken chain. */
export const ANVIL_EVERY = 2;

/** Pairs a floor the Anvil strikes. */
export const ANVIL_PER_FLOOR = 3;

/** Pairs a climb strikes above the rung's place on the ladder (Clean 1, Sharp 2, Fever 3). */
export const QUENCH_TONGS_EXTRA = 1;

/** Pairs a floor the Quench Tongs strike. */
export const QUENCH_TONGS_PER_FLOOR = 3;

/** The forge relics, in their family's order. */
export const FORGE_RELIC_IDS = ['flint', 'anvil', 'quench_tongs'] as const satisfies readonly RelicId[];
export type ForgeRelicId = (typeof FORGE_RELIC_IDS)[number];

/** Pairs a floor the relic strikes. */
export const forgePerFloor = (id: ForgeRelicId): number => (id === 'flint' ? FLINT_PER_FLOOR : id === 'anvil' ? ANVIL_PER_FLOOR : QUENCH_TONGS_PER_FLOOR);

/** Whether the relic still strikes on this run's floor. */
export const forgeOpen = (run: Partial<Pick<RunState, 'relicUsesThisFloor'>>, id: ForgeRelicId): boolean => relicUsesThisFloor(run, id) < forgePerFloor(id);

/** The cards turned on this floor since its study, as the relic counts them (its own floor scratch). */
export const forgeTurned = (run: Partial<Pick<RunState, 'relicPoolFloorState'>>, id: ForgeRelicId): readonly string[] => poolFloorScratch(run, id).tileIds ?? [];

/** A card turned or a pair matched while the study's clock runs: a Flurry grab (`flurry-rules.ts`). */
const inStudy = (before: Partial<Pick<RunState, 'timerState'>>): boolean => before.timerState?.memorizeRemainingMs != null;

/** A card the player turned on this floor (not refused, not in the study). */
const playerFlip = (run: RunState, before: RunState): boolean => run !== before && run.board != null && !inStudy(before);

/** Every card turned after the study joins the relic's list. */
const noteTurned = (run: RunState, id: ForgeRelicId, tileId: string): RunState => {
    const scratch = poolFloorScratch(run, id);
    const turned = scratch.tileIds ?? [];
    return turned.includes(tileId) ? run : withPoolFloorScratch(run, id, { ...scratch, tileIds: [...turned, tileId] });
};

/** Whether a match is one the player made on this floor's board: not a Flurry grab, a Zone's replayed turn, a held match, or the clearing one. */
const playerMatch = (run: RunState, { before, clears }: PoolMatchContext): boolean =>
    !clears && !inStudy(before) && run.zoneReplaying !== true && !before.holding && run.board != null && before.board != null;

/**
 * Takes up to `pairs` of the widest pairs not turned since the study off the board after the match at `ctx.tiles`, one at a
 * time, each counted against the floor's limit and told as its own trigger; the run unchanged when there is none.
 */
const strike = (run: RunState, id: ForgeRelicId, { before, tiles, takePair }: PoolMatchContext, pairs = 1): RunState => {
    if (!takePair || !run.board || !before.board) return run;
    const cells = tiles.map((tile) => before.board!.tiles.findIndex((candidate) => candidate.id === tile.id)).filter((index) => index >= 0);
    let next = run;
    for (let struck = 0; struck < pairs && forgeOpen(next, id) && next.board; struck += 1) {
        const key = reapTarget(next.board, cells, forgeTurned(next, id), before.board, 'widest');
        if (!key) break;
        const ids = next.board.tiles.filter((tile) => tile.pairKey === key).map((tile) => tile.id);
        const taken = takePair(next, key);
        // Taken as a bomb takes a pair, but it is the relic's doing, not a power the player spent, and a light the match
        // itself cast on the pair goes with it.
        const struckRun = {
            ...taken,
            powersUsedThisRun: next.powersUsedThisRun,
            ...(next.lanternLitTileIds ? { lanternLitTileIds: next.lanternLitTileIds.filter((tileId) => !ids.includes(tileId)) } : {})
        };
        next = countRelicUse(recordRelicTrigger(struckRun, { id, effect: 'pop', amount: 1, tileIds: ids }), id);
    }
    return next;
};

const noteFlip = (id: ForgeRelicId): RelicPoolHook['onFlip'] => (run, { before, tileId }) => (playerFlip(run, before) ? noteTurned(run, id, tileId) : run);

// ---- Flint ----

/** Whether a match's pop left the board alone (no pair besides the matched one), so the Flint strikes. */
export const flintStrikes = (ctx: Pick<PoolMatchContext, 'popPairs'>): boolean => runNonNegativeInteger(ctx.popPairs) === 0;

const flint: RelicPoolHook = {
    id: 'flint',
    maxUsesPerFloor: () => FLINT_PER_FLOOR,
    onFlip: noteFlip('flint'),
    onMatch: (run, ctx) => (playerMatch(run, ctx) && flintStrikes(ctx) ? strike(run, 'flint', ctx) : run)
};

// ---- Anvil ----

/** Whether the chain the player carries after a match of `streakAfter` links falls on the Anvil's beat. */
export const anvilOnBeat = (streakAfter: number): boolean => {
    const links = runNonNegativeInteger(streakAfter);
    return links > 0 && links % ANVIL_EVERY === 0;
};

const anvil: RelicPoolHook = {
    id: 'anvil',
    maxUsesPerFloor: () => ANVIL_PER_FLOOR,
    onFlip: noteFlip('anvil'),
    onMatch: (run, ctx) => (playerMatch(run, ctx) && anvilOnBeat(run.stats.currentStreak) ? strike(run, 'anvil', ctx) : run)
};

// ---- Quench Tongs ----

const RUNG_ORDER: readonly ChainTier[] = ['none', 'clean', 'sharp', 'fever'];

/** The rung a run's chain stands on, by its index on the ladder (none 0, Clean 1, Sharp 2, Fever 3). */
export const chainRungIndex = (tier: ChainTier): number => Math.max(0, RUNG_ORDER.indexOf(tier));

/** Pairs the Tongs strike for a match that moved the chain from `before` to `after`: one more than the rung's index when it climbed (at most the floor's cap), else 0. */
export const quenchTongsPairs = (before: ChainTier, after: ChainTier): number => {
    const from = chainRungIndex(before);
    const to = chainRungIndex(after);
    return to > from ? Math.min(QUENCH_TONGS_PER_FLOOR, to + QUENCH_TONGS_EXTRA) : 0;
};

/** The rung the run's chain stands on, read against the board the turn began with (a strike does not move it). */
const tierOn = (run: RunState, board: RunState['board']): ChainTier => (board ? runChainTier({ ...run, board }) : getChainTier(0, null));

const quenchTongs: RelicPoolHook = {
    id: 'quench_tongs',
    maxUsesPerFloor: () => QUENCH_TONGS_PER_FLOOR,
    onFlip: noteFlip('quench_tongs'),
    onMatch: (run, ctx) => {
        if (!playerMatch(run, ctx)) return run;
        const pairs = quenchTongsPairs(tierOn(ctx.before, ctx.before.board), tierOn(run, ctx.before.board));
        return pairs > 0 ? strike(run, 'quench_tongs', ctx, pairs) : run;
    }
};

/**
 * The relics of this family that ship from rules 127 (`FORGE_POOL_FROM`), from the redesign doc's "Rules 127" measurement: a
 * relic is readied only once it passes R7, R9, the lives bar, the store's gain and the pick-share bar. The Flint passed all
 * five; the Anvil (+1.57 floors) and the Quench Tongs (+1.54) fell under Mend Thread's +1.59 and are held back.
 */
export const FORGE_POOL_READY: readonly RelicId[] = ['flint'];

/** One entry per relic of this family, keyed by its id. */
export const FORGE_POOL_HOOKS: readonly RelicPoolHook[] = [flint, anvil, quenchTongs];
