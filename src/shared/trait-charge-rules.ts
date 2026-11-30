import { tr } from './i18n';
import type { BoardState, RunState, Tile, TileTraitKind } from './contracts';
import { takePairOffBoard } from './board-power-actions';
import { createMulberry32, hashStringToSeed, pickRngIndex } from './rng';
import { runFilteredStringArray } from './run-array-guards';
import { decrementRunCounter, runNonNegativeInteger } from './run-number-guards';
import { isSingletonUtilityPairKey } from './tile-identity';
import { sightedTileIds, traitCharges } from './trait-sighting';

/**
 * **The trait charges** (rules 115, ST-5 of `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`, sections 2 "Thinning"
 * and 4 "Traits become the build's suits"). Two supplies the stop sells beside the miss, the peek and the bomb, at an
 * escalating price, each spent on the board:
 *
 * - **Sweep.** The player names one of the four traits in a picker (a face-down card shows no trait, `player-visible-board.ts`,
 *   so there is no card to aim at); one face-down pair of that trait leaves the board at once,
 *   the way a bomb takes a pair: no turn, no miss, no score, counted toward the clear (`takePairOffBoard`). Slay the
 *   Spire's card removal translated: in a memory game a cleaner board is less to remember. Like the bomb it never takes
 *   the floor's last pair, and it is greyed, with the reason, when no face-down pair of that trait is on the board.
 * - **Inscription.** The player marks a face-down pair they have already seen (both cards turned this floor, by a flip
 *   or a peek) with a trait they pick. It costs no relic slot and pays for remembering where the pair is: the trait's own
 *   board rule then applies to the pair, and so does any relic that reads the trait (the Conduit Coil, the Stasis Anchor).
 *
 * Neither changes what a floor deals: dealing more or fewer of a trait is a generation swap the owner rejected. Every
 * switch reads `traitCharges` (`trait-sighting.ts`), so rules-114 runs play and shelve exactly as before (no sightings are kept, the shelf
 * sells neither).
 */
/** The four traits a Sweep may name, in the order the picker shows them. */
export const SWEEP_TRAITS: readonly TileTraitKind[] = ['echo', 'heavy', 'conduit', 'stasis'];

/**
 * The traits an Inscription may write, probed before they were offered (an inscribed pair, matched and missed, with
 * and without its relic, alone and beside a traited card; `D:\agent-work\memory-dungeon\2026-11-30-st5\probe-inscribe.mts`):
 *
 * - **Echo**: its clean match grants a peek charge; its miss costs what any miss costs. Never worse than the plain pair.
 *   No Echo relic ships at rules 114, so the peek is the whole of it.
 * - **Conduit**: alone it does nothing; beside a traited card its match scores that card (+24 in the probe), and an Echo
 *   beside it adds a peek. With the Conduit Coil its match lights two face-down cards beside it. Never worse.
 * - **Stasis**: alone it does nothing; beside a traited card its match scores +10 and locks that card from being turned
 *   first next turn (the lock never strands the floor: `selectStasisBlockIndex` and `releaseStrandedStasisBlock` read
 *   the board as it stands). With the Stasis Anchor the locked card shows its face until the next flip - the only way
 *   the Anchor ever fires.
 * - **Heavy is left out.** Its match pays +35 score, and a miss turning one of its cards costs a second life. Score does
 *   not touch what ends a run (the redesign's first finding), so in what decides a run Heavy only adds a life's risk;
 *   the Lead Apron, the one Heavy relic that ships, refunds once a floor exactly the life Heavy itself added and nothing
 *   more. Marking Heavy therefore never pays its own relic's holder, and only hurts everyone else.
 */
export const INSCRIBE_TRAITS: readonly TileTraitKind[] = ['echo', 'conduit', 'stasis'];

/** The two charges as the stop sells them: listed like the bomb, a little dearer, the price climbing with each one bought. */
export const TRAIT_CHARGE_STORE_ITEMS = [
    {
        id: 'sweep' as const,
        title: tr.s('A sweep'),
        body: tr.s('Pick a trait: one face-down pair carrying it leaves the board. No flip, no miss, no turn.'),
        basePrice: 5,
        priceStep: 2,
        kind: 'consumable' as const
    },
    {
        id: 'inscribe' as const,
        title: tr.s('An inscription'),
        body: tr.s('Write a trait onto a face-down pair whose two cards you have turned this floor. It plays by that trait from then on.'),
        basePrice: 4,
        priceStep: 2,
        kind: 'consumable' as const
    }
];

type ChargeRun = Pick<RunState, 'status' | 'board'> &
    Partial<Pick<RunState, 'runRulesVersion' | 'runSeed' | 'sweepCharges' | 'inscribeCharges' | 'sightedTileIds' | 'sweepsThisFloor' | 'inscriptionsThisFloor'>>;

/** Cards of each pair still on the board that is not a singleton (a joker, a key). */
const pairsOnBoard = (board: BoardState): Map<string, Tile[]> => {
    const pairs = new Map<string, Tile[]>();
    for (const tile of board.tiles) {
        if (isSingletonUtilityPairKey(tile.pairKey)) continue;
        pairs.set(tile.pairKey, [...(pairs.get(tile.pairKey) ?? []), tile]);
    }
    return pairs;
};

/** Pairs still to be cleared on the floor: any card of theirs face down or face up (the bomb's count). */
const pairsLeft = (board: BoardState): number =>
    new Set(board.tiles.filter((tile) => !isSingletonUtilityPairKey(tile.pairKey) && (tile.state === 'hidden' || tile.state === 'flipped')).map((tile) => tile.pairKey)).size;

/** A pair both of whose two cards lie face down (a three, a lone card or a sealed cell is no pair to take or mark). */
const faceDownPair = (cards: readonly Tile[]): boolean => cards.length === 2 && cards.every((tile) => tile.state === 'hidden' && !tile.sealed);

/** Why a charge cannot be spent right now, shared by both: no charge, the floor not in play, or a card already face up. */
type ChargeBlock = 'charges' | 'status' | 'flipped';
const chargeBlock = (run: ChargeRun, charges: number | undefined): ChargeBlock | null => {
    if (!traitCharges(run) || runNonNegativeInteger(charges) < 1) return 'charges';
    if (run.status !== 'playing' || !run.board) return 'status';
    return run.board.flippedTileIds.length > 0 ? 'flipped' : null;
};

// ---- Sweep ----

export type SweepBlock = ChargeBlock | 'last_pair' | 'no_pair';

/**
 * The face-down pairs of `trait` a Sweep could take, by pair key in board order. Both cards must carry it: on an Element pairs floor
 * a cross match rekeys two plain cards of one element into a pair (`match-rule-rules.ts`), and only one of them may carry a trait.
 */
export const sweepablePairs = (run: ChargeRun, trait: TileTraitKind): string[] => {
    if (!run.board) return [];
    return [...pairsOnBoard(run.board).entries()].filter(([, cards]) => faceDownPair(cards) && cards.every((card) => card.tileTraitKind === trait)).map(([key]) => key);
};

/** Why a Sweep of `trait` cannot be spent now, or `null` when it can. */
export const sweepBlocked = (run: ChargeRun, trait: TileTraitKind): SweepBlock | null => {
    const block = chargeBlock(run, run.sweepCharges);
    if (block) return block;
    // Never the floor's last pair: that pair is the clear, and the clear is a match (the bomb's guard).
    if (pairsLeft(run.board!) <= 1) return 'last_pair';
    return sweepablePairs(run, trait).length > 0 ? null : 'no_pair';
};

/** The traits a Sweep can name now (empty when none, or when it cannot be spent at all). */
export const sweepableTraits = (run: ChargeRun): TileTraitKind[] => SWEEP_TRAITS.filter((trait) => sweepBlocked(run, trait) === null);

/**
 * Which pair a Sweep of `trait` takes: drawn from the seed, the floor and the sweeps already spent on it, among the pairs
 * of that trait the player has **not** turned a card of this floor - or among all of them when every one has been seen.
 * The player names a trait, not a card (a face-down card shows only its mark), and the Sweep thins what is left to find:
 * a pair whose card the player has turned is half known, and its match still pays its score and its link of the combo,
 * so the Sweep leaves it to them. A seeded draw over pair keys in board order, so a replay sweeps the same pair.
 */
export const sweepTargetPair = (run: ChargeRun, trait: TileTraitKind): string | null => {
    if (sweepBlocked(run, trait) !== null) return null;
    const pairs = sweepablePairs(run, trait);
    const seen = new Set(sightedTileIds(run));
    const unseen = pairs.filter((key) => !run.board!.tiles.some((tile) => tile.pairKey === key && seen.has(tile.id)));
    const from = unseen.length > 0 ? unseen : pairs;
    const rng = createMulberry32(hashStringToSeed(`sweep:${Math.floor(run.runSeed ?? 0)}:${run.board!.level}:${runNonNegativeInteger(run.sweepsThisFloor)}:${trait}`));
    return from[pickRngIndex(rng, from.length)] ?? null;
};

/** The run with a Sweep of `trait` spent, or the run it was given when the Sweep cannot be. */
export const applySweep = (run: RunState, trait: TileTraitKind): RunState => {
    const pairKey = sweepTargetPair(run, trait);
    if (!pairKey || !run.board) return run;
    const cells = run.board.tiles.flatMap((tile, index) => (tile.pairKey === pairKey ? [index] : []));
    const ids = run.board.tiles.filter((tile) => tile.pairKey === pairKey).map((tile) => tile.id);
    const gone = (list: string[] | undefined): string[] => runFilteredStringArray(list).filter((id) => !ids.includes(id));
    const taken = takePairOffBoard(
        {
            ...run,
            sweepCharges: decrementRunCounter(run.sweepCharges),
            sweepsThisFloor: runNonNegativeInteger(run.sweepsThisFloor) + 1,
            // A lock or a light on a card that has left points at nothing: it goes with the pair.
            stickyBlockIndex: run.stickyBlockIndex != null && cells.includes(run.stickyBlockIndex) ? null : run.stickyBlockIndex,
            lanternLitTileIds: gone(run.lanternLitTileIds),
            peekRevealedTileIds: gone(run.peekRevealedTileIds)
        },
        pairKey
    );
    return taken;
};

// ---- Inscription ----

export type InscribeBlock = ChargeBlock | 'unseen' | 'traited' | 'not_pair' | 'trait';

/**
 * Why `tileId`'s pair cannot be inscribed with `trait` now, or `null` when it can. The pair must be one a deal could have
 * given a trait (`tileCanReceiveTrait`: two face-down cards, no trait yet, not a singleton) - so an Inscription never
 * overwrites a trait, which would make it a way to scrub a Heavy card's second life - and both its cards must have been
 * turned this floor.
 */
export const inscribeBlocked = (run: ChargeRun, tileId: string, trait: TileTraitKind = INSCRIBE_TRAITS[0]!): InscribeBlock | null => {
    const block = chargeBlock(run, run.inscribeCharges);
    if (block) return block;
    if (!INSCRIBE_TRAITS.includes(trait)) return 'trait';
    const tile = run.board!.tiles.find((candidate) => candidate.id === tileId);
    if (!tile || isSingletonUtilityPairKey(tile.pairKey)) return 'not_pair';
    const cards = pairsOnBoard(run.board!).get(tile.pairKey) ?? [];
    if (!faceDownPair(cards)) return 'not_pair';
    if (cards.some((card) => card.tileTraitKind != null)) return 'traited';
    const seen = new Set(sightedTileIds(run));
    return cards.every((card) => seen.has(card.id)) ? null : 'unseen';
};

/** The cards the board offers to an armed Inscription: both cards of every pair it could mark. */
export const inscribableTileIds = (run: ChargeRun): string[] =>
    run.board ? run.board.tiles.filter((tile) => inscribeBlocked(run, tile.id) === null).map((tile) => tile.id) : [];

/** The run with `tileId`'s pair inscribed with `trait`, or the run it was given when it cannot be. */
export const applyInscribe = (run: RunState, tileId: string, trait: TileTraitKind): RunState => {
    if (inscribeBlocked(run, tileId, trait) !== null || !run.board) return run;
    const pairKey = run.board.tiles.find((tile) => tile.id === tileId)!.pairKey;
    return {
        ...run,
        inscribeCharges: decrementRunCounter(run.inscribeCharges),
        inscriptionsThisFloor: runNonNegativeInteger(run.inscriptionsThisFloor) + 1,
        powersUsedThisRun: true,
        board: { ...run.board, tiles: run.board.tiles.map((tile) => (tile.pairKey === pairKey ? { ...tile, tileTraitKind: trait, inscribed: true } : tile)) }
    };
};

/** What a new floor starts with, from rules 115: no sightings, no charge spent on it. */
export const traitChargeFloorReset = (run: Partial<Pick<RunState, 'runRulesVersion'>>): Partial<RunState> =>
    traitCharges(run) ? { sightedTileIds: [], sweepsThisFloor: 0, inscriptionsThisFloor: 0 } : {};
