import type { RelicId, RunState, Tile, TileTraitKind } from './contracts';
import type { RelicPoolHook } from './relic-pool-hooks';
import { countRelicUse, lightPoolCards, payPoolGold, poolFloorScratch, recordRelicTrigger, withPoolFloorScratch } from './relic-pool-hooks';
import { gamblersPurseExtraCost } from './relic-streak-rules';
import { relicUsesThisFloor } from './relic-trigger-log';
import { createMulberry32, hashStringToSeed, pickRngIndex } from './rng';
import { runNonNegativeInteger } from './run-number-guards';
import { orthogonalNeighbourIndices } from './skittish-cards-rules';

/**
 * **The relic pool, trait family** (rules 114, ST-4; owner: agent A of the roster): the eight relics that read a
 * trait mark (Heavy, Conduit, Stasis, Echo), so a mark is worth remembering because the build pays for it
 * (`docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`, section 4).
 *
 * Each is one trigger, one effect and one number (the constants below, which the words in `relic-pool-rules.ts` read),
 * and records a trigger the board shows whenever it acts. None changes what a floor deals, the slots or the bank's rules:
 *
 * - **Heavy Mallet**: a matched Heavy pair pays `HEAVY_MALLET_GOLD`.
 * - **Lead Apron**: once a floor, a miss on a Heavy card costs one life, not two (`LEAD_APRON_PER_FLOOR`). It acts only
 *   when the life it spares would have been paid: not on a miss a relic forgives whole, nor when the bank holds too few
 *   for the Heavy card's extra (the bank waives that extra itself, `miss-bank.ts`).
 * - **Conduit Lens**: a Conduit match counts as `CONDUIT_LENS_LINKS` links of the combo.
 * - **Conduit Coil**: a Conduit match lights up to `CONDUIT_COIL_CARDS` face-down cards beside it until the next flip.
 * - **Stasis Anchor**: a Stasis lock (a Stasis match's, or a Conduit's beside Stasis) also shows the locked card until the
 *   next flip.
 * - **Stasis Seal**: a matched Stasis pair pays `STASIS_SEAL_GOLD`.
 * - **Echo Bell**: an Echo match lights `ECHO_BELL_CARDS` face-down card beside it until the next flip.
 * - **Echo Drum**: once a floor (`ECHO_DRUM_PER_FLOOR`), an Echo match arms it, and the next miss on that floor keeps the
 *   combo standing.
 *
 * Hooks and helpers come from `relic-pool-hooks.ts`; this module never value-imports `relic-pool-rules.ts`, which imports
 * it. A relic acts only once it is in `TRAIT_POOL_READY`, which it joins when its hall room walks.
 */

/** Gold a matched Heavy pair pays under the Heavy Mallet. */
export const HEAVY_MALLET_GOLD = 2;
/** Heavy misses a floor the Lead Apron spares a life on. */
export const LEAD_APRON_PER_FLOOR = 1;
/** Links of the combo a Conduit match counts as under the Conduit Lens (one more than a match). */
export const CONDUIT_LENS_LINKS = 2;
/** The most face-down cards beside a Conduit match the Conduit Coil lights. */
export const CONDUIT_COIL_CARDS = 2;
/** Gold a matched Stasis pair pays under the Stasis Seal. */
export const STASIS_SEAL_GOLD = 2;
/** Face-down cards beside an Echo match the Echo Bell lights. */
export const ECHO_BELL_CARDS = 1;
/** Misses a floor the Echo Drum keeps the combo through. */
export const ECHO_DRUM_PER_FLOOR = 1;

type TraitRun = Pick<RunState, 'board'>;

/** Whether either card of a match (or the cards of a miss) carries the trait. */
const carries = (tiles: readonly Tile[], kind: TileTraitKind): boolean => tiles.some((tile) => tile.tileTraitKind === kind);

/** The cards turned on the turn that began on `before` (the miss's two, or a Gambit's three). */
const turnedTiles = (before: TraitRun): Tile[] => {
    const ids = new Set(before.board?.flippedTileIds ?? []);
    return (before.board?.tiles ?? []).filter((tile) => ids.has(tile.id));
};

/**
 * Up to `max` face-down cards beside the matched cards, on the board the player will look at (after any pop or drift), not
 * lit already, so a light that came before (the Candle, the lantern) does not eat the relic's own. Drawn from the run's
 * seed, the floor and the turn when there are more than `max`.
 */
export const traitLightBeside = (run: Pick<RunState, 'board' | 'lanternLitTileIds' | 'runSeed' | 'runRulesVersion' | 'turnsThisFloor'>, matchedTileIds: readonly string[], max: number, salt: string): string[] => {
    const board = run.board;
    if (!board || max <= 0) return [];
    const lit = new Set(run.lanternLitTileIds ?? []);
    const touching = new Set<number>();
    for (const id of matchedTileIds) {
        const index = board.tiles.findIndex((tile) => tile.id === id);
        if (index < 0) continue;
        for (const neighbour of orthogonalNeighbourIndices(index, board.columns, board.tiles.length, board.fold)) {
            const tile = board.tiles[neighbour];
            if (tile?.state === 'hidden' && !lit.has(tile.id)) touching.add(neighbour);
        }
    }
    const pool = [...touching].sort((a, b) => a - b);
    if (pool.length <= max) return pool.map((index) => board.tiles[index]!.id);
    const rng = createMulberry32(hashStringToSeed(`${salt}:${run.runSeed ?? 0}:${run.runRulesVersion ?? 0}:${board.level}:${runNonNegativeInteger(run.turnsThisFloor)}`));
    const picked: string[] = [];
    while (picked.length < max && pool.length > 0) {
        const [index] = pool.splice(pickRngIndex(rng, pool.length), 1);
        picked.push(board.tiles[index!]!.id);
    }
    return picked;
};

/** Misses the bank holds (`missesLeft` in `miss-bank.ts`, which this module may not import). */
const bankHolds = (run: Pick<RunState, 'missBank'>): number => (run.missBank ?? []).reduce((sum, grant) => sum + runNonNegativeInteger(grant.misses), 0);

/** Whether the Lead Apron spares a life on the miss that began on `before`: a Heavy card turned, its use not spent. */
const apronCovers = (before: RunState): boolean => relicUsesThisFloor(before, 'lead_apron') < LEAD_APRON_PER_FLOOR && carries(turnedTiles(before), 'heavy');

const heavyMallet: RelicPoolHook = {
    id: 'heavy_mallet',
    onMatch: (run, { tiles }) => (carries(tiles, 'heavy') ? payPoolGold(run, 'heavy_mallet', HEAVY_MALLET_GOLD) : run)
};

const leadApron: RelicPoolHook = {
    id: 'lead_apron',
    maxUsesPerFloor: () => LEAD_APRON_PER_FLOOR,
    // One life fewer, never under one: a Heavy card's extra try (and a failed Gambit's on top of it) is what it takes back.
    missCost: (before, _after, charged) => (charged >= 2 && apronCovers(before) ? charged - 1 : charged),
    onMiss: (run, { before, chargedBase, charged, forgiven }) => {
        // The spared life is real only when the bank would have paid it: not forgiven whole, and enough in the bank for both.
        // The Gambler's Purse's wager rides on top of the charge, so the bank must hold that as well.
        if (forgiven || chargedBase < 2 || charged >= chargedBase || !apronCovers(before) || bankHolds(run) < chargedBase + gamblersPurseExtraCost(before)) return run;
        const heavy = turnedTiles(before).filter((tile) => tile.tileTraitKind === 'heavy').map((tile) => tile.id);
        return countRelicUse(recordRelicTrigger(run, { id: 'lead_apron', effect: 'life', amount: 1, tileIds: heavy }), 'lead_apron');
    }
};

const conduitLens: RelicPoolHook = {
    id: 'conduit_lens',
    comboLinks: (_before, { tiles }) => (carries(tiles, 'conduit') ? CONDUIT_LENS_LINKS - 1 : 0),
    onMatch: (run, { tiles }) =>
        carries(tiles, 'conduit') ? recordRelicTrigger(run, { id: 'conduit_lens', effect: 'links', amount: CONDUIT_LENS_LINKS - 1, tileIds: tiles.map((tile) => tile.id) }) : run
};

const conduitCoil: RelicPoolHook = {
    id: 'conduit_coil',
    onMatch: (run, { tiles }) =>
        carries(tiles, 'conduit') ? lightPoolCards(run, 'conduit_coil', traitLightBeside(run, tiles.map((tile) => tile.id), CONDUIT_COIL_CARDS, 'conduit-coil')) : run
};

const stasisAnchor: RelicPoolHook = {
    id: 'stasis_anchor',
    onStasisLock: (run, { lockedIndex }) => {
        // The lock as it stands on the board the player will look at: a lock released as stranded shows nothing.
        if (run.stickyBlockIndex !== lockedIndex) return run;
        const locked = run.board?.tiles[lockedIndex];
        return locked?.state === 'hidden' ? lightPoolCards(run, 'stasis_anchor', [locked.id], 'reveal') : run;
    }
};

const stasisSeal: RelicPoolHook = {
    id: 'stasis_seal',
    onMatch: (run, { tiles }) => (carries(tiles, 'stasis') ? payPoolGold(run, 'stasis_seal', STASIS_SEAL_GOLD) : run)
};

const echoBell: RelicPoolHook = {
    id: 'echo_bell',
    onMatch: (run, { tiles }) => (carries(tiles, 'echo') ? lightPoolCards(run, 'echo_bell', traitLightBeside(run, tiles.map((tile) => tile.id), ECHO_BELL_CARDS, 'echo-bell')) : run)
};

const echoDrum: RelicPoolHook = {
    id: 'echo_drum',
    maxUsesPerFloor: () => ECHO_DRUM_PER_FLOOR,
    // Armed by an Echo match while the floor's use is unspent; a clearing match arms nothing (the floor's scratch goes with it).
    onMatch: (run, { tiles, clears }) =>
        !clears && carries(tiles, 'echo') && relicUsesThisFloor(run, 'echo_drum') < ECHO_DRUM_PER_FLOOR && !poolFloorScratch(run, 'echo_drum').armed
            ? withPoolFloorScratch(run, 'echo_drum', { armed: true })
            : run,
    onComboBreak: (run, { tiles, streak }) => {
        if (!poolFloorScratch(run, 'echo_drum').armed || relicUsesThisFloor(run, 'echo_drum') >= ECHO_DRUM_PER_FLOOR) return null;
        const disarmed = withPoolFloorScratch(run, 'echo_drum', { armed: false });
        return countRelicUse(recordRelicTrigger(disarmed, { id: 'echo_drum', effect: 'combo', amount: streak, tileIds: tiles.map((tile) => tile.id) }), 'echo_drum');
    }
};

/**
 * The relics of this family that ship: shelved from rules 114, their hooks live. Rules 114 ships nine of the pool's twenty.
 * Heavy Mallet, Conduit Lens, Stasis Seal, Echo Bell and Echo Drum are built but held back: the R7 flags measured them
 * useless or negative, or they diluted the store's gain. In 200-seed store ablations (store on minus off, in floors, for
 * the informed-average player, at seed bases 31337 / 1000003), all twenty ready gained +3.04 / +3.36 against +4.63 / +4.55
 * with the price bump alone, and the nine shipped +4.10 / +4.98. `RELIC_POOL_READY` is not version-gated: readying a
 * held-back relic later changes rules-114 shelves, so it needs a rules-version gate of its own.
 */
export const TRAIT_POOL_READY: readonly RelicId[] = ['lead_apron', 'conduit_coil', 'stasis_anchor'];

/** One entry per relic of this family, keyed by its id. */
export const TRAIT_POOL_HOOKS: readonly RelicPoolHook[] = [heavyMallet, leadApron, conduitLens, conduitCoil, stasisAnchor, stasisSeal, echoBell, echoDrum];
