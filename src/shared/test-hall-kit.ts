/**
 * The test hall's room builders, shared by `test-hall-rooms.ts` and the rooms a mechanic block
 * writes in its own `src/mechanics/<name>/hall.ts` (`docs/internal-wiki/MECHANIC_BLOCKS.md`).
 *
 * They live apart from the rooms so a block's hall file can import them without importing
 * `test-hall-rooms.ts`, which imports the blocks' rooms.
 */
import type { BoardState, MutatorId, RunState, Tile, TileSuit } from './contracts';
import { DESCENT_STRIDE_FROM } from './descent-length-rules';
import { createNewRun, finishMemorizePhase } from './game';
import { WILD_PAIR_KEY } from './tile-identity';

export const tile = (id: string, pairKey: string, suit: TileSuit, extra: Partial<Tile> = {}): Tile => ({
    id,
    pairKey,
    symbol: pairKey.toUpperCase(),
    label: pairKey.toUpperCase(),
    state: 'hidden',
    suit,
    ...extra
});

/** A row-major layout: each string is a row, each cell `pairKey:suit` (suit e/t/m/b). */
export const layout = (rows: readonly string[]): { tiles: Tile[]; columns: number } => {
    const suits: Record<string, TileSuit> = { e: 'ember', t: 'tide', m: 'moss', b: 'bone' };
    const seen = new Map<string, number>();
    const tiles: Tile[] = [];
    for (const row of rows) {
        for (const cell of row.trim().split(/\s+/)) {
            const [pairKey, suitCode] = cell.split(':') as [string, string];
            const half = (seen.get(pairKey) ?? 0) + 1;
            seen.set(pairKey, half);
            tiles.push(tile(`${pairKey}-${half}`, pairKey, suits[suitCode] ?? 'ember'));
        }
    }
    return { tiles, columns: rows[0]!.trim().split(/\s+/).length };
};

export const room = (
    rows: readonly string[],
    {
        level = 4,
        misses = 3,
        streak = 0,
        mutators = [] as MutatorId[],
        run: extra = {} as Partial<RunState>,
        board: boardExtra = {} as Partial<BoardState>,
        tiles: editTiles = (tiles: Tile[]) => tiles
    } = {}
): RunState => {
    const base = finishMemorizePhase(createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless', runSeed: 90_210, realm: null }));
    const { tiles, columns } = layout(rows);
    const laid = editTiles(tiles);
    const board: BoardState = {
        ...base.board!,
        level,
        columns,
        rows: rows.length,
        // The joker is a single card, not a pair: counting it made every Wild room's board fail the
        // fairness inspector's tile count.
        pairCount: new Set(laid.filter((t) => t.pairKey !== WILD_PAIR_KEY).map((t) => t.pairKey)).size,
        matchedPairs: 0,
        flippedTileIds: [],
        cursedPairKey: null,
        wardPairKey: null,
        bountyPairKey: null,
        featuredObjectiveId: null,
        tiles: laid,
        ...boardExtra
    };
    return {
        ...base,
        // A room names the floor its content was written for (`descent-length-rules.ts`): it plays on the sixty-floor
        // numbering, the last rules before the Descent was forty floors. The shorter Descent has its own room.
        runRulesVersion: DESCENT_STRIDE_FROM - 1,
        board,
        status: 'playing',
        activeMutators: mutators,
        missBank: [{ floor: level, misses }],
        turnsThisFloor: 0,
        findablesClaimedThisFloor: 0,
        findablesTotalThisFloor: laid.filter((t) => t.findableKind).length / 2,
        chunkPairsThisChain: 0,
        skipMomentumThisChain: 0,
        stats: { ...base.stats, currentStreak: streak, highestLevel: level },
        ...extra
    };
};
