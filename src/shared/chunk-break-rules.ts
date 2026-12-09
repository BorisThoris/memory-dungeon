import type { CarveDirection } from './contracts';
import { CARVE_BURST_EXTRA_PAIRS, carveStep, liveCarve, onCarvedSide } from './carve-rules';
import { foldCutsEdge, foldDoorOpenFor, foldRoomOf, type BoardFold } from './board-fold-rules';
import type { BoardState, FindableKind, RunState, Tile } from './contracts';
import { getSafeBoardColumns } from './board-grid-dimensions';
import { getChainTier, type ChainTier } from './chain-tier-rules';
import { runComboHeatPerks } from './combo-heat-perks';
import { FUSE_CORD_REACTION_PAIRS, fuseCordFirstMatch, fuseCordTier, POWDER_KEG_PAIRS } from './relic-pool-kindling';
import { poolRelicLive } from './relic-pool-rules';
import { runNonNegativeInteger } from './run-number-guards';
import { calculateMatchScore } from './scoring-rules';
import { isSingletonUtilityPairKey } from './tile-identity';

/**
 * The chunk break: what a match does to the board around it.
 *
 * A correct match does not just clear its own pair. It pops the same-suit cards it is touching -
 * touching, through unbroken cards of that suit, never across the gap a cleared card leaves - and
 * every card that pops seeds the next wave, so the pops ripple outward along the clump.
 * Bubble games are built on contact - a bubble touching its colour goes with it, and what it was
 * holding falls - and Tetris Attack and Puyo on the chain reaction that follows. Here the contact
 * rule runs on every match, live, and the chain decides only how far along the clump each pop
 * walks: a lone match two steps, a Clean chain four, Sharp the whole connected region and the
 * reaction after it, Fever that region walked around corners as well. One small, skilled input, a
 * large visible consequence, bigger the better you have been playing. That is the whole loop.
 *
 * What the chain never buys is a card that is not touching. Until Gen 197 it did, twice: Clean and
 * above took a pair when one half was in the clump and the other was anywhere on the board, and
 * Fever took a halo of neighbours whatever their suit. Measured over 2367 breaks on real floors,
 * that was 10% of a Clean break's cards, 17% of a Sharp one and 55% of a Fever one arriving from
 * somewhere the player could not see the pop coming from. Both are gone; see
 * `docs/BREAK_TOUCHES_ONLY.md`.
 *
 * What it is not: a way to skip the memory game. Cascaded pairs score less than a matched pair,
 * carry no streak, recall or rating credit, and only ever take plain pair tiles - never a
 * singleton such as the wild. Memory still pays best; the pop makes it faster and louder. See
 * `docs/CHAIN_CHUNK_FEVER_DESIGN.md` 2.3 and 8.
 */
/**
 * The pop and the ripple, by tier.
 *
 * Every match pops the same-suit tiles around it, chain or no chain: that is the contact rule,
 * and it runs live on every match. At every tier a pair goes only when the wave holds both of its
 * halves, so a pop never orphans a partner and never takes a card the player cannot trace back to
 * the match by eye. What the chain buys is how far the wave walks: two steps at chain zero, four
 * at Clean, the whole connected region at Sharp, and at Fever that region taken around corners
 * too, with the reaction running from every popped card until a wave takes nothing - Puyo's
 * chain.
 */
export const POP_WAVES = 1;
/**
 * The ripple is what Sharp buys, and it used to be Clean's.
 *
 * Measured by `yarn sim:pop` at the rung each tier actually sits on, the old ladder paid 1.67
 * pairs at chain one, 1.91 at Clean, 1.92 at Sharp and 3.34 at Fever. Sharp was worth one
 * hundredth of a pair over Clean - a whole rung of the chain, for nothing a player could see -
 * because Clean had already been given everything: two waves swept every breakable pair a suit
 * had, so Sharp's unbounded reaction arrived at a clump that was already gone.
 *
 * One wave at Clean hands the reaction back to Sharp, which is where
 * `docs/CHAIN_CHUNK_FEVER_DESIGN.md` 2.3 always put it. Since Gen 197 what Clean buys instead is
 * depth: the wave walks four steps along the clump rather than two, which is a bigger pop of the
 * same shape, in the same place, from the same match - and Sharp still buys that the reaction
 * runs.
 */
export const CLEAN_WAVES = 1;

/**
 * How far into the clump one wave walks. This is the depth half of the ladder, and it was missing
 * entirely: every wave walked the whole connected same-suit region whatever the chain behind it,
 * so a chain-one match covered the same area as a Sharp one and the tier decided only how many
 * times that happened.
 *
 * A bounded wave stops two steps from its seeds. Reach one was measured and is too small on this
 * board: a pop needs both halves of another pair inside the region, and a one-step region holds
 * too few tiles for that - a chain-one match fell to 0.26 pairs, which is the pop going invisible
 * again and the regression Gen 148 exists to prevent.
 *
 * Bounding the wave does cost the chain-one pop, and that cost is the point rather than a side
 * effect: it took 1.67 pairs and now takes 1.18, and the floors a player meets first pop on 0.63
 * to 1.00 of matches where they used to pop on 0.94 to 1.00. A match with no chain behind it was
 * taking most of what a Fever break takes, which is what left the ladder nothing to sell.
 */
export const BOUNDED_BREAK_REACH = 1;

/**
 * What Clean buys, since Gen 197 took away the partner reach: the wave walks twice as far along
 * the clump. It is the same shape of pop in the same place, only bigger - which is the whole point
 * of a rung a player is meant to be able to aim at.
 */
export const CLEAN_BREAK_REACH = BOUNDED_BREAK_REACH * 2;

/**
 * How deep into the same-suit clump a wave walks, per tier. Infinity is the whole region.
 *
 * A record rather than a branch because this is the ladder's depth half and it is tuned: Gen 189
 * measured the rungs against it after the pips (Gen 186) showed Sharp paying 0.32 pairs over Clean,
 * a middle rung as thin as the one Gen 168 existed to repair.
 *
 * No tier walks the whole region in one wave any more (Gen 197). It used to, at Sharp and above,
 * and that is what made the ripple decorative up there: an unbounded first wave leaves the
 * reaction nothing to run into. Bounded at every tier, the reaction is the thing that covers
 * distance - Sharp's twelve waves walk the same clump Sharp used to swallow whole, but outward,
 * a step at a time, which is what a chain reaction looks like and what the shatter animation has
 * always been drawing.
 */
export const BREAK_CLUMP_REACH: Readonly<Record<ChainTier, number>> = {
    none: BOUNDED_BREAK_REACH,
    clean: CLEAN_BREAK_REACH,
    sharp: CLEAN_BREAK_REACH,
    fever: CLEAN_BREAK_REACH
};

/**
 * The most pairs one break may take, by rung - the pop's own size, before the drop.
 *
 * 2026-09-23: the pop was taking the board. Measured on the scheduled floors with a player who
 * never misses (`tmp/sim-popshare`, eight seeds, floors 1-24): the player matched 35% of a floor's
 * pairs and the pops took 65%, the biggest break on a floor averaged two thirds of the board, and
 * on 172 floors of 192 a single break removed at least half of what was still standing. Every
 * lever added since Gen 197 - reach, corners at every tier, the bridge, the twelve-wave reaction -
 * had made the pop bigger to keep the ladder legible, and together they made the memory game the
 * smaller half of its own floors. A player who has just found a pair and watched eight more leave
 * did not play a memory game; they watched one.
 *
 * So a break is capped, and the cap is what the chain buys: one pair beside a lone match, two at
 * Clean, three at Sharp, five at Fever. The wave still walks by contact and still takes the nearest
 * pairs first, so the cap cuts the far end of a break, never the card the player was looking at.
 */
export const BREAK_PAIR_CAP: Readonly<Record<ChainTier, number>> = {
    none: 0,
    clean: 1,
    sharp: 2,
    fever: 4
};

/**
 * The breather's relief. Its rest used to be a two-suit deal - one suit over half the board, so
 * every match touched its own kind and the pop reached far. With the break capped the palette no
 * longer buys anything (measured, a two-suit board is no faster), so the floor whose hint promises
 * "a calmer floor to steady the board and rebuild the chain" gets its calm from the cap instead:
 * one more pair at every rung, so the fire catches sooner and spreads further on that floor only.
 */
export const BREATHER_BREAK_PAIR_BONUS = 1;

export const breakPairCap = (tier: ChainTier, floorArchetypeId: BoardState['floorArchetypeId'] | undefined = null): number =>
    BREAK_PAIR_CAP[tier] + (floorArchetypeId === 'breather' ? BREATHER_BREAK_PAIR_BONUS : 0);

export const breakClumpReach = (tier: ChainTier): number => BREAK_CLUMP_REACH[tier];

/**
 * Every tier walks corners.
 *
 * This was Fever's privilege until Gen 204 mixed the deal. On a board of grown regions, orthogonal
 * contact was plenty - a card of your suit was beside you 0.569 of the time - so reserving the
 * corner step for the top rung was a real prize. On a shuffled board a card has four orthogonal
 * neighbours and about a quarter of them share its suit, and the pop measured 0.51 pairs at chain
 * one: a match took its own pair and nothing else, on most floors, most of the time.
 *
 * A corner touch is a touch. Two cards that meet at a corner have no gap between them - which is
 * the whole rule the pop is built on (Gen 197) - so counting corners does not loosen the promise
 * that a pop never crosses a gap. It just stops pretending that a card diagonally adjacent to the
 * match is somewhere else. Eight neighbours instead of four, on a board where a quarter of them
 * match, is what makes a shuffled board poppable at all.
 *
 * The ladder still sells reach, waves and bridges; it stopped selling the definition of "touching",
 * which should never have been a thing a player had to buy.
 */
export const BREAK_DIAGONAL_TIERS: ReadonlySet<ChainTier> = new Set<ChainTier>([
    'none',
    'clean',
    'sharp',
    'fever'
]);

export const breakWalksDiagonals = (tier: ChainTier): boolean => BREAK_DIAGONAL_TIERS.has(tier);

/**
 * The bridge: what Sharp buys, and what makes the reaction a reaction rather than a longer walk.
 *
 * A wave takes one suit's clump. When the tier bridges, the cards it took hand the next wave every
 * card they were *touching* - the neighbour of another suit at the clump's edge - and that card's
 * own clump is the next wave. The fire spreads from clump to clump across contacts, which is what
 * a Puyo chain is and what the shatter animation has always drawn.
 *
 * It is the answer to the question Gen 197 raised and could not dodge. Taking away the partner
 * reach and the halo capped every break at the size of one suit clump, which on these boards is
 * three or four pairs: measured, the ladder fell from a spread of 6.13 pairs to 1.21, with Sharp
 * paying 0.10 over Clean - the thin middle rung, back again. Depth cannot fix that, because the
 * clump runs out. The bridge can, and it never crosses a gap: every card it reaches is in contact
 * with a card that just broke. That is the line Gen 197 draws - **contact, not distance**. A pop
 * may spread anywhere it is touching; it may not reach a card across empty space, whatever the
 * chain behind it.
 *
 * The clumps it catches are counted, because an uncounted bridge is not a rung, it is the board.
 * Unbounded, a Sharp break took 8.26 pairs against Clean's 2.10 - a clump touches several others
 * at once, so the fire caught all of them and simply ran until the floor was gone. Sharp catches
 * one neighbouring clump and Fever three, which keeps it a reaction a player can picture: your
 * clump, and the one it was leaning on. The bridge fires on one wave only; after it the reaction
 * walks the clumps it caught and stops.
 */
export const BREAK_BRIDGE_CLUMPS: Readonly<Record<ChainTier, number>> = {
    none: 0,
    clean: 0,
    sharp: 0,
    fever: 1
};

export const breakBridgeClumps = (tier: ChainTier): number => BREAK_BRIDGE_CLUMPS[tier];

/**
 * The ripple. Every tile a wave takes seeds the next wave with the same reach, until a wave takes
 * nothing. Each wave past the first multiplies the whole break by this step, up to the cap - the
 * chain reaction is the shot worth naming, as it is in Puyo (thesis §40.2).
 */
export const WAVE_MULT_STEP = 0.75;
export const WAVE_MULT_CAP = 6;
/** What the tier a break lands at multiplies it by: the ladder's rungs, in score. */
export const CHAIN_MULT: Record<ChainTier, number> = { none: 1, clean: 2, sharp: 4, fever: 8 };
/** A chain reaction cannot outrun the board, but a bound keeps the rule honest on an authored one. */
export const RIPPLE_MAX_WAVES = 3;
/** Sharp's reaction: the pop and one wave on from it. Fever runs the bounded reaction out. */
export const SHARP_WAVES = 2;
/**
 * The drop. Puzzle Bobble's second ingredient: a cluster falls once nothing holds it. Here what
 * holds a suit up is the pop itself - **a pair drops when its suit can no longer pop** (thesis
 * §37.3). A suit can pop while two whole pairs of it sit within a chain-zero pop's reach of each
 * other; when a match or a break leaves a suit that fails that test, every plain pair of that suit
 * falls, at any tier.
 *
 * That replaces a threshold (Gen 137's `DROP_MAX_PAIRS`: at Sharp or better, a remnant of two
 * plain pairs or fewer) that fired on 0.6% of floors, because a threshold on a remnant fires when
 * a numeric accident occurs and cannot be aimed at. A structure can: a player can look at a suit
 * of three pairs, see that two are adjacent and one is alone, and know that breaking the two
 * orphans the third. It fires at chain zero, so a new player meets it on their first floors, and
 * it takes the last pairs of a suit a player would otherwise grind out by hand (§41.2). Pairs with
 * a job of their own - a findable, the cursed pair - never drop and never hold the suit up.
 */
export const SEVERANCE_DROP_REACH = 2;
/**
 * The cap the thesis asked for (F.7, T2.4). Measured before it: the severance fired on 28% of
 * chain-one matches and took 1.44 pairs a time, but one drop in eight took three or four - a
 * clump that was cut off, not a remnant that was nearly gone. A severed suit down to this many
 * plain pairs falls; with more left it stands, and those pairs are matched from memory like any
 * other. Two is the remnant the last-pair problem (§41.2) is about: the pairs a player would
 * otherwise grind out by hand once nothing on the floor can reach them.
 */
export const SEVERANCE_DROP_MAX_PAIRS = 1;

/** How many waves the ripple may run at this tier: the pop alone, the pop and its partners' clumps, or the whole reaction. */
export const rippleWaves = (tier: ChainTier): number => {
    if (tier === 'fever') return RIPPLE_MAX_WAVES;
    if (tier === 'sharp') return SHARP_WAVES;
    return tier === 'clean' ? CLEAN_WAVES : POP_WAVES;
};

export interface ChunkBreakResult {
    board: BoardState;
    tier: ChainTier;
    /** Pair keys that broke, in region order. Empty when nothing broke. */
    brokenPairKeys: string[];
    /** Every tile id that left the board, both halves of each pair. */
    brokenTileIds: string[];
    score: number;
    /** A findable pair that was inside the chunk and went with it; the turn awards it. */
    claimedFindableKind: FindableKind | null;
    /** Pairs that dropped because the break left their suit with too few to hold them; also in `brokenPairKeys`. */
    droppedPairKeys: string[];
    /** Waves the ripple ran: 1 for a break that stopped at the match's own region, 0 when nothing broke. */
    waves: number;
    /** The pairs each wave took, in order; the drop is not a wave and is not here. */
    wavePairKeys: string[][];
    /** Rules 119: the pairs a kindling relic added to this break (the Fuse Cord's rung, the Powder Keg's cap), when any. */
    relicPop?: { id: 'fuse_cord' | 'powder_keg'; pairs: number };
}

/**
 * A hidden tile with no job the floor depends on: not a singleton such as the wild, which a break
 * that swallowed would leave the floor short of. A findable riding on such a tile is the one
 * extra a break is allowed to claim.
 */
export const tileIsPlainApartFromFindable = (tile: Tile): boolean =>
    tile.state === 'hidden' && !isSingletonUtilityPairKey(tile.pairKey);

/** What a break may take: a pair with no job, and no findable to claim twice. */
export const tileCanBreakInChunk = (tile: Tile): boolean =>
    tileIsPlainApartFromFindable(tile) && tile.findableKind == null;

/** Orthogonal neighbours, left, right, up, down; the Fold's wall cuts them (`board-fold-rules.ts`), its door only when `crossDoors`. */
export const orthogonalNeighbours = (index: number, columns: number, total: number, fold?: BoardFold | null, crossDoors = true): number[] => {
    const row = Math.floor(index / columns);
    const col = index % columns;
    const out: number[] = [];
    if (col > 0) out.push(index - 1);
    if (col < columns - 1 && index + 1 < total) out.push(index + 1);
    if (row > 0) out.push(index - columns);
    if (index + columns < total) out.push(index + columns);
    return fold ? out.filter((cell) => !foldCutsEdge(index, cell, columns, fold, crossDoors)) : out;
};

export const diagonalNeighbours = (index: number, columns: number, total: number, fold?: BoardFold | null): number[] => {
    const row = Math.floor(index / columns);
    const col = index % columns;
    const out: number[] = [];
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
        const r = row + dr;
        const c = col + dc;
        const cell = r * columns + c;
        if (r >= 0 && c >= 0 && c < columns && cell < total && !foldCutsEdge(index, cell, columns, fold)) out.push(cell);
    }
    return out;
};

export interface SuitRegionOptions {
    /** Spilled toffee: the tiles stick, so the region also propagates diagonally. */
    diagonal?: boolean;
    /** Tiles the walk never enters or crosses: the matched pair, once a later wave starts elsewhere. */
    exclude?: readonly string[];
    /** The Fold's doorway (`board-fold-rules.ts`): open to this walk, or shut. Open unless said. */
    crossDoors?: boolean;
    /** Carve (`carve-rules.ts`): the walk reaches one step further along this direction. */
    carve?: CarveDirection | null;
}

/**
 * The connected same-suit region around a set of seed tiles, walking through hidden tiles only.
 * Returns tile indices, seeds excluded. `depth` of 1 is the seeds' neighbours; `Infinity` is the
 * whole region.
 */
export const findSuitRegion = (
    board: Pick<BoardState, 'columns' | 'tiles' | 'fold'>,
    seedTileIds: readonly string[],
    depth: number,
    options: SuitRegionOptions = {}
): number[] => {
    const columns = getSafeBoardColumns(board);
    const total = board.tiles.length;
    const seeds = seedTileIds
        .map((id) => board.tiles.findIndex((tile) => tile.id === id))
        .filter((index) => index >= 0);
    const suits = new Set(seeds.map((index) => board.tiles[index]?.suit).filter(Boolean));
    if (seeds.length === 0 || suits.size === 0) {
        return [];
    }
    const neighboursOf = (cell: number): number[] =>
        options.diagonal
            ? [...orthogonalNeighbours(cell, columns, total, board.fold, options.crossDoors ?? true), ...diagonalNeighbours(cell, columns, total, board.fold)]
            : orthogonalNeighbours(cell, columns, total, board.fold, options.crossDoors ?? true);
    const seen = new Set<number>(seeds);
    for (const id of options.exclude ?? []) {
        const index = board.tiles.findIndex((tile) => tile.id === id);
        if (index >= 0) seen.add(index);
    }
    const region: number[] = [];
    let frontier = [...seeds];
    for (let step = 0; step < depth && frontier.length > 0; step += 1) {
        const next: number[] = [];
        for (const from of frontier) {
            for (const cell of neighboursOf(from)) {
                if (seen.has(cell)) continue;
                const tile = board.tiles[cell];
                if (!tile || tile.state !== 'hidden' || !tile.suit || !suits.has(tile.suit)) continue;
                seen.add(cell);
                region.push(cell);
                next.push(cell);
            }
        }
        frontier = next;
    }
    // A carved walk reaches one further along its axis: every card it reached, the seeds too, reaches
    // the card one step that way, when it is face down and of the suit.
    if (options.carve) {
        for (const from of [...seeds, ...region]) {
            const cell = carveStep(from, columns, total, options.carve);
            if (cell == null || seen.has(cell)) continue;
            const tile = board.tiles[cell];
            if (!tile || tile.state !== 'hidden' || !tile.suit || !suits.has(tile.suit)) continue;
            if (board.fold && !orthogonalNeighbours(from, columns, total, board.fold, options.crossDoors ?? true).includes(cell)) continue;
            seen.add(cell);
            region.push(cell);
        }
    }
    return region;
};

/** What a ripple of `waves` waves multiplies the break by: nothing for one wave, capped. */
export const waveMult = (waves: number): number =>
    Math.min(WAVE_MULT_CAP, 1 + WAVE_MULT_STEP * Math.max(0, runNonNegativeInteger(waves) - 1));

/** What one broken pair is worth on `level` before the multipliers: under a base match, and derived from it. */
export const chunkScorePerPair = (level: number): number => Math.floor(calculateMatchScore(level, 0) * 0.6);

/**
 * Score for a break of `pairs` pairs on `level`: a pair's worth, times the pairs, times the tier,
 * times the ripple. Multiplicative in every term (thesis §40.2), so a Fever reaction of twelve
 * pairs over seven waves is worth five hundred chain-one pops and not twenty-seven: the Puyo and
 * Balatro shape, where concentration beats accumulation by enough to be worth talking about.
 * The small breaks are still the ladder to it, which is what keeps the curve from being
 * "wait for Fever" (§40.3, band N5 in the cascade simulation).
 */
export const chunkBreakScore = (level: number, pairs: number, tier: ChainTier, waves = 1): number => {
    const count = runNonNegativeInteger(pairs);
    if (count === 0) return 0;
    return Math.floor(chunkScorePerPair(level) * count * CHAIN_MULT[tier] * waveMult(waves));
};

/**
 * Pairs a break feeds the ladder.
 *
 * Every match pops, so the pop is free to everyone. Measured three ways: at full credit a player
 * who missed a quarter of their turns reached Fever on 22% of floors against a clean player's
 * 35%, which is not a ladder; at no credit the ladder starved, because the pop clears a floor in
 * six turns and a streak cannot climb that far before the floor ends. Half credit for the pop's
 * own wave and whole credit for every wave the chain bought holds both ends: 20% of floors clean
 * against 6% at the reference miss rate.
 */
export const chunkBreakMomentumPairs = (result: Pick<ChunkBreakResult, 'brokenPairKeys' | 'wavePairKeys'>): number => {
    const pop = result.wavePairKeys[0]?.length ?? 0;
    // Dropped pairs are in `brokenPairKeys` and count in full, like a later wave. The severance
    // is aimable - a player who sees that breaking two adjacent pairs orphans the third has
    // planned the drop - and Puzzle Bobble's whole economy is that what falls pays more than what
    // pops. Measured without the credit, a floor that the drop clears faster leaves too few
    // matches to climb: Fever on the census fell from 0.11 to 0.05 of floors.
    const rest = Math.max(0, result.brokenPairKeys.length - pop);
    return Math.ceil(pop / 2) + rest;
};

/**
 * Whether a suit can still pop on this board: two whole hidden pairs of it within a chain-zero
 * pop's reach of each other, so that matching one takes the other. `ignorePairKeys` are pairs
 * that are leaving with the current break and no longer count.
 */
export const suitCanStillPop = (
    board: Pick<BoardState, 'columns' | 'tiles' | 'cursedPairKey'>,
    suit: Tile['suit'],
    options: { diagonal?: boolean; ignorePairKeys?: ReadonlySet<string> } = {}
): boolean => {
    const ignore = options.ignorePairKeys ?? new Set<string>();
    const byPairKey = new Map<string, Tile[]>();
    for (const tile of board.tiles) {
        if (tile.suit !== suit || tile.state !== 'hidden' || ignore.has(tile.pairKey)) continue;
        byPairKey.set(tile.pairKey, [...(byPairKey.get(tile.pairKey) ?? []), tile]);
    }
    const whole = [...byPairKey.entries()].filter(([, halves]) => halves.length === 2);
    if (whole.length < 2) return false;
    const canBeTaken = ([pairKey, halves]: [string, Tile[]]): boolean =>
        pairKey !== board.cursedPairKey && halves.every(tileIsPlainApartFromFindable);
    for (const [seedKey, seedHalves] of whole) {
        const seedIds = seedHalves.map((half) => half.id);
        const region = new Set(
            findSuitRegion(board, seedIds, SEVERANCE_DROP_REACH, { diagonal: options.diagonal, exclude: seedIds }).map(
                (index) => board.tiles[index]!.id
            )
        );
        for (const entry of whole) {
            if (entry[0] === seedKey || !canBeTaken(entry)) continue;
            if (entry[1].every((half) => region.has(half.id))) return true;
        }
    }
    return false;
};

/**
 * A reaction's burst (2026-10-02): the pairs of the two elements that met, the nearest to the match
 * first, as many of each as the reaction allows. Not the contact rule: a reaction is a named event
 * with its own stamp, and it has to clear cards every time it fires. A pair goes only whole, never
 * the cursed pair, a findable or a singleton, and the result has the pop's shape (one wave), so the
 * score, the momentum and the board's burst read it as they read any break.
 */
const resolveReactionBurst = ({
    board,
    tier,
    matchedTileIds,
    spec,
    bonusPairs,
    carve = null
}: {
    board: BoardState;
    tier: ChainTier;
    matchedTileIds: readonly string[];
    spec: { suits: readonly NonNullable<Tile['suit']>[]; pairsPerSuit: number };
    bonusPairs: number;
    carve?: CarveDirection | null;
}): ChunkBreakResult | null => {
    const columns = getSafeBoardColumns(board);
    const matched = new Set(matchedTileIds);
    const origins = board.tiles.map((tile, index) => (matched.has(tile.id) ? index : -1)).filter((index) => index >= 0);
    const steps = (index: number): number =>
        Math.min(...origins.map((origin) => Math.abs((index % columns) - (origin % columns)) + Math.abs(Math.floor(index / columns) - Math.floor(origin / columns))));
    // On the Fold a burst keeps to the rooms the match stood in, unless it stood in the doorway (`board-fold-rules.ts`).
    const rooms = new Set(origins.map((origin) => foldRoomOf(board, origin)));
    const reachable = (index: number): boolean => !board.fold || foldDoorOpenFor(board, origins) || rooms.has(foldRoomOf(board, index));
    const halves = new Map<string, number[]>();
    board.tiles.forEach((tile, index) => {
        if (!matched.has(tile.id)) halves.set(tile.pairKey, [...(halves.get(tile.pairKey) ?? []), index]);
    });
    const brokenPairKeys: string[] = [];
    for (const suit of spec.suits) {
        // Carve (`carve-rules.ts`): the pairs on the carved side go first, and one more of each element.
        const cap = runNonNegativeInteger(spec.pairsPerSuit) + runNonNegativeInteger(bonusPairs) + (carve ? CARVE_BURST_EXTRA_PAIRS : 0);
        const pairs = [...halves.entries()]
            .filter(([pairKey, indexes]) =>
                indexes.length === 2 &&
                pairKey !== board.cursedPairKey &&
                indexes.every((index) => board.tiles[index]!.suit === suit && tileCanBreakInChunk(board.tiles[index]!) && reachable(index))
            )
            .map(([pairKey, indexes]) => ({
                pairKey,
                near: Math.min(...indexes.map(steps)),
                first: Math.min(...indexes),
                carved: carve != null && indexes.every((index) => onCarvedSide(index, origins, columns, carve)) ? 0 : 1
            }))
            .sort((a, b) => a.carved - b.carved || a.near - b.near || a.first - b.first);
        brokenPairKeys.push(...pairs.slice(0, cap).map((pair) => pair.pairKey));
    }
    if (origins.length === 0 || brokenPairKeys.length === 0) return null;
    const broken = new Set(brokenPairKeys);
    return {
        board: {
            ...board,
            matchedPairs: runNonNegativeInteger(board.matchedPairs) + brokenPairKeys.length,
            tiles: board.tiles.map((tile) =>
                broken.has(tile.pairKey)
                    ? { ...tile, state: 'removed' as const, brokenByChunk: true, brokenAtTier: tier, brokenAtWave: 0, findableKind: undefined }
                    : tile
            )
        },
        tier,
        brokenPairKeys,
        brokenTileIds: board.tiles.filter((tile) => broken.has(tile.pairKey)).map((tile) => tile.id),
        score: chunkBreakScore(board.level, brokenPairKeys.length, tier, 1),
        claimedFindableKind: null,
        droppedPairKeys: [],
        waves: 1,
        wavePairKeys: [brokenPairKeys]
    };
};

/** What a break reads off the run: the curio, the heat, Carve, and (rules 119) the kindling relics it holds. */
type ChunkBreakRun = Pick<RunState, 'floorCurioId'> &
    Partial<Pick<RunState, 'stats' | 'carveDirection' | 'relics' | 'runRulesVersion' | 'matchResolutionsThisFloor' | 'zoneReplaying' | 'holding'>>;

interface ChunkBreakInput {
    board: BoardState;
    run: ChunkBreakRun;
    matchedTileIds: readonly string[];
    chain: number;
    /**
     * On a realm floor the pop is the reaction's (`elementPopSpec` in `element-resonance-rules.ts`):
     * the nearest pairs of the two elements that met when the match reacts, `null` when it does not
     * and nothing pops or drops. Left out, the contact rule and the tier decide, as they always did.
     */
    spec?: { suits: readonly NonNullable<Tile['suit']>[]; pairsPerSuit: number } | null;
}

/**
 * The break, with the kindling relics of rules 119 (`relic-pool-kindling.ts`) when the run holds one live: the Fuse
 * Cord pops the floor's first match one rung higher, and the Powder Keg lets a Fever pop take more pairs. The break
 * without them is played too, so `relicPop` says exactly how many pairs the relic added (its trigger), and every caller
 * (the turn, the Hold's release, the clump read) sees the same break.
 */
export const resolveChunkBreak = (input: ChunkBreakInput): ChunkBreakResult => {
    const realTier = getChainTier(input.chain, input.board.pairCount);
    const fuse = realTier !== 'fever' && poolRelicLive(input.run, 'fuse_cord') && fuseCordFirstMatch(input.run);
    const keg = realTier === 'fever' && input.run.zoneReplaying !== true && poolRelicLive(input.run, 'powder_keg');
    if (!fuse && !keg) return resolveChunkBreakAt(input, realTier, 0);
    // On a realm floor the pop is the reaction's, sized per element, not by the rung: there the Cord adds a pair to it.
    const kindled = resolveChunkBreakAt(input, fuse ? fuseCordTier(realTier) : realTier, (keg ? POWDER_KEG_PAIRS : 0) + (fuse && input.spec ? FUSE_CORD_REACTION_PAIRS : 0));
    const plain = resolveChunkBreakAt(input, realTier, 0);
    const pairs = kindled.brokenPairKeys.length - plain.brokenPairKeys.length;
    return pairs > 0 ? { ...kindled, relicPop: { id: fuse ? 'fuse_cord' : 'powder_keg', pairs } } : kindled;
};

const resolveChunkBreakAt = ({ board, run, matchedTileIds, spec }: ChunkBreakInput, tier: ChainTier, relicPairs: number): ChunkBreakResult => {
    // The heat the run carries into the turn lifts the cap and, from Inferno, the reach (`combo-heat-perks.ts`).
    const perks = runComboHeatPerks(run);
    const nothing: ChunkBreakResult = {
        board,
        tier,
        brokenPairKeys: [],
        brokenTileIds: [],
        score: 0,
        claimedFindableKind: null,
        droppedPairKeys: [],
        waves: 0,
        wavePairKeys: []
    };
    if (spec === null) return nothing;
    const carve = liveCarve(run);
    if (spec) return resolveReactionBurst({ board, tier, matchedTileIds, spec, bonusPairs: perks.breakPairBonus + relicPairs, carve }) ?? nothing;
    const wavesAllowed = rippleWaves(tier);
    const diagonal = run.floorCurioId === 'sticky_toffee' || breakWalksDiagonals(tier);
    const byPairKey = new Map<string, Tile[]>();
    for (const tile of board.tiles) {
        byPairKey.set(tile.pairKey, [...(byPairKey.get(tile.pairKey) ?? []), tile]);
    }
    const brokenPairKeys: string[] = [];
    const wavePairKeys: string[][] = [];
    const regionTileIds = new Set<string>();
    let claimedFindableKind: FindableKind | null = null;

    // The waves. The first is the pop: the same-suit cards the match is touching, as far along the
    // clump as the tier walks. A pair goes only when the wave holds both of its halves, so nothing
    // leaves from off-screen and nothing is orphaned. Every card a wave takes seeds the next one,
    // and the reaction runs on until a wave takes nothing.
    let seeds: string[] = [...matchedTileIds];
    const reach = breakClumpReach(tier) + perks.breakReachBonus;
    const pairCap = breakPairCap(tier, board.floorArchetypeId) + perks.breakPairBonus + relicPairs;
    const bridgeClumps = breakBridgeClumps(tier);
    let bridgesLeft = bridgeClumps > 0 ? 1 : 0;
    const columns = getSafeBoardColumns(board);
    const indexById = new Map(board.tiles.map((tile, index) => [tile.id, index]));
    const matchedSeedSet = new Set(matchedTileIds);
    // The Fold's doorway is open to this break only when the match stood beside it (`board-fold-rules.ts`).
    const doorOpen = foldDoorOpenFor(board, matchedTileIds.map((id) => indexById.get(id) ?? -1));
    const neighboursOfIndex = (index: number): number[] =>
        diagonal
            ? [
                  ...orthogonalNeighbours(index, columns, board.tiles.length, board.fold, doorOpen),
                  ...diagonalNeighbours(index, columns, board.tiles.length, board.fold)
              ]
            : orthogonalNeighbours(index, columns, board.tiles.length, board.fold, doorOpen);
    for (let wave = 0; wave < wavesAllowed && seeds.length > 0; wave += 1) {
        // A bridged seed is a card the last wave was touching: it is the head of the next clump,
        // so it is part of this wave's region, not merely the place it starts from.
        const seedIndexes = seeds
            .filter((id) => !matchedSeedSet.has(id))
            .map((id) => indexById.get(id))
            .filter((index): index is number => index != null && board.tiles[index]!.state === 'hidden');
        const walked = [...new Set([...seedIndexes, ...findSuitRegion(board, seeds, reach, { diagonal, exclude: matchedTileIds, crossDoors: doorOpen, carve: wave === 0 ? carve : null })])];
        // The first wave of a carved pop takes the carved side first (`carve-rules.ts`).
        const origins = matchedTileIds.map((id) => indexById.get(id) ?? -1).filter((index) => index >= 0);
        const region =
            wave === 0 && carve
                ? [...walked.filter((index) => onCarvedSide(index, origins, columns, carve)), ...walked.filter((index) => !onCarvedSide(index, origins, columns, carve))]
                : walked;
        const regionSet = new Set(region.map((index) => board.tiles[index]!.id));
        const taken: string[] = [];
        for (const index of region) {
            const tile = board.tiles[index]!;
            regionTileIds.add(tile.id);
            // The cap: the wave walks on so the region is still known, but takes nothing past it.
            if (brokenPairKeys.length + taken.length >= pairCap) continue;
            if (brokenPairKeys.includes(tile.pairKey) || taken.includes(tile.pairKey)) continue;
            if (board.cursedPairKey && tile.pairKey === board.cursedPairKey) continue;
            const pair = byPairKey.get(tile.pairKey) ?? [];
            // Contact, at every tier: a pair goes only when both halves are in the region.
            if (!pair.every((half) => regionSet.has(half.id))) continue;
            const take = () => {
                taken.push(tile.pairKey);
            };
            // One findable pair per break goes with the chunk: drop the treasure. The turn awards it
            // through the same path a matched findable takes, so nothing is paid twice or never.
            if (
                (claimedFindableKind === null || tile.findableKind === 'meteor_shard') &&
                tile.findableKind &&
                pair.length === 2 &&
                pair.every((half) => tileIsPlainApartFromFindable(half) && half.findableKind)
            ) {
                if (tile.findableKind === 'score_glint') claimedFindableKind = tile.findableKind;
                take();
                continue;
            }
            if (!tileCanBreakInChunk(tile)) continue;
            // Pairs leave together, always. If the partner cannot go, neither does this tile.
            if (pair.length !== 2 || !pair.every(tileCanBreakInChunk)) continue;
            take();
        }
        if (taken.length === 0) {
            break;
        }
        wavePairKeys.push(taken);
        brokenPairKeys.push(...taken);
        // Every card the wave took seeds the next one, so the reaction walks on along the clump
        // from where it stopped. Where the tier bridges, the cards each broken card was touching
        // seed it too, whatever their suit - contact, never distance.
        const takenIds = taken.flatMap((pairKey) => (byPairKey.get(pairKey) ?? []).map((half) => half.id));
        const bridged: string[] = [];
        const bridgedSuits = new Set<NonNullable<Tile['suit']>>();
        if (bridgesLeft > 0) {
            bridgesLeft -= 1;
            for (const id of takenIds) {
                const index = indexById.get(id);
                if (index == null) continue;
                for (const cell of neighboursOfIndex(index)) {
                    const neighbour = board.tiles[cell];
                    if (!neighbour || neighbour.state !== 'hidden' || regionTileIds.has(neighbour.id)) continue;
                    if (matchedSeedSet.has(neighbour.id) || brokenPairKeys.includes(neighbour.pairKey)) continue;
                    if (!neighbour.suit || bridged.includes(neighbour.id)) continue;
                    if (bridgedSuits.size >= bridgeClumps && !bridgedSuits.has(neighbour.suit)) continue;
                    bridgedSuits.add(neighbour.suit);
                    bridged.push(neighbour.id);
                }
            }
        }
        seeds = [...takenIds, ...bridged];
    }
    // The drop: the matched pair and the broken pairs leave, and any suit they left that can no
    // longer pop - no two whole pairs of it within a pop's reach of each other - loses its plain
    // pairs too, at any tier. Pairs with a job of their own stay standing, and do not hold the
    // suit up either: a findable is a pair a break can take, so it still counts toward the pop
    // test, and the cursed pair counts only as the match that might start one.
    const droppedPairKeys: string[] = [];
    const matchedSet = new Set(matchedTileIds);
    const leaving = new Set<string>(brokenPairKeys);
    for (const tile of board.tiles) if (matchedSet.has(tile.id)) leaving.add(tile.pairKey);
    const suitsLeft = new Set<Tile['suit']>();
    for (const tile of board.tiles) if (leaving.has(tile.pairKey) && tile.suit) suitsLeft.add(tile.suit);
    for (const suit of suitsLeft) {
        if (suitCanStillPop(board, suit, { diagonal, ignorePairKeys: leaving })) continue;
        const plain: string[] = [];
        for (const [pairKey, halves] of byPairKey) {
            if (leaving.has(pairKey) || halves.length !== 2) continue;
            if (halves[0]!.suit !== suit || !halves.every((half) => half.state === 'hidden' && tileCanBreakInChunk(half))) continue;
            if (board.cursedPairKey != null && pairKey === board.cursedPairKey) continue;
            plain.push(pairKey);
        }
        if (plain.length === 0 || plain.length > SEVERANCE_DROP_MAX_PAIRS) continue;
        droppedPairKeys.push(...plain);
        brokenPairKeys.push(...plain);
    }

    if (brokenPairKeys.length === 0) {
        return nothing;
    }
    const broken = new Set(brokenPairKeys);
    const waveOfPair = new Map<string, number>();
    wavePairKeys.forEach((keys, wave) => keys.forEach((pairKey) => waveOfPair.set(pairKey, wave)));
    // The drop is not a wave; it leaves after the last one.
    const lastWave = Math.max(0, wavePairKeys.length - 1);
    const brokenTileIds = board.tiles.filter((tile) => broken.has(tile.pairKey)).map((tile) => tile.id);
    const waves = wavePairKeys.length;
    return {
        board: {
            ...board,
            matchedPairs: runNonNegativeInteger(board.matchedPairs) + brokenPairKeys.length,
            tiles: board.tiles.map((tile) =>
                broken.has(tile.pairKey)
                    ? {
                          ...tile,
                          state: 'removed' as const,
                          brokenByChunk: true,
                          brokenAtTier: tier,
                          brokenAtWave: waveOfPair.get(tile.pairKey) ?? lastWave,
                          findableKind: undefined
                      }
                    : tile
            )
        },
        tier,
        brokenPairKeys,
        brokenTileIds,
        score: chunkBreakScore(board.level, brokenPairKeys.length, tier, Math.max(1, waves)),
        claimedFindableKind,
        droppedPairKeys,
        waves,
        wavePairKeys
    };
};
