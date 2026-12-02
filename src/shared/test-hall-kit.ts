/**
 * The test hall's room builders, shared by `test-hall-rooms.ts` and the rooms a mechanic block
 * writes in its own `src/mechanics/<name>/hall.ts` (`docs/internal-wiki/MECHANIC_BLOCKS.md`).
 *
 * They live apart from the rooms so a block's hall file can import them without importing
 * `test-hall-rooms.ts`, which imports the blocks' rooms.
 */
import type { BoardState, ColossusState, MutatorId, RelicId, RunState, Tile, TileSuit, TileTraitKind } from './contracts';
import { DESCENT_STRIDE_FROM } from './descent-length-rules';
import { createNewRun, finishMemorizePhase } from './game';
import { WILD_PAIR_KEY } from './tile-identity';
import type { BoardFold } from './board-fold-rules';
import { inspectRunFairness } from './board-inspection';
import { layerKeyOf } from './board-layers-rules';
import { runChainTier } from './chain-tier-rules';
import { colossusElement, raiseColossus } from './colossus-rules';
import { runComboPot, type ComboPot } from './combo-cash-in-rules';
import { tileCharge } from './element-alchemy-rules';
import { pickFloorScheduleEntry } from './floor-mutator-schedule';
import { missesLeft } from './miss-bank';
import { HOT_STREAK_MATCH_GOLD, MEND_THREAD_LIVES } from './relic-pool-risk';
import { RELIC_POOL_FROM } from './relic-pool-rules';
import { lastRelicTriggerSeq } from './relic-trigger-log';
import { runGold } from './run-store-rules';
import { orthogonalNeighbourIndices } from './skittish-cards-rules';
import { wandererFootprintCells } from './wanderer-rules';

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

// ---- Checks and boards the rooms share (moved here from test-hall-rooms.ts so a block's hall.ts can use them) ----

// ---- Building rooms ------------------------------------------------------------------------

// `tile`, `layout` and `room` live in `test-hall-kit.ts`, so a mechanic block's own `hall.ts` builds rooms the same way.

/** A boss floor of two elements in a checkerboard (nothing pops), four pairs each, with its Colossus raised: fire first, then water. */
export const COLOSSUS_FLOOR = ['a:e b:t c:e d:t', 'b:t a:e d:t c:e', 'e:e f:t g:e h:t', 'f:t e:e h:t g:e'] as const;
/** The relics on a streak's floor (rules 112): twenty-four pairs, no two cards of an element touching, so a match seldom pops. */
export const STREAK_RELIC_FLOOR = ['a:e g:t m:m s:b b:e h:t', 'n:m t:b c:e i:t o:m u:b', 'd:e j:t p:m v:b e:e k:t', 'q:m w:b f:e l:t r:m x:b', 'a:e g:t m:m s:b b:e h:t', 'n:m t:b c:e i:t o:m u:b', 'd:e j:t p:m v:b e:e k:t', 'q:m w:b f:e l:t r:m x:b'] as const;
/** Cash in's floor: twelve pairs over four elements, so a pop leaves enough on the board to play on. */
export const CASH_IN_FLOOR = ['a:e b:t c:m d:b', 'b:t a:e d:b c:m', 'e:e f:t g:m h:b', 'f:t e:e h:b g:m', 'i:e j:t k:m l:b', 'j:t i:e l:b k:m'] as const;
export const colossusRoom = (edit: (colossus: ColossusState) => ColossusState = (c) => c): RunState => {
    const base = room(COLOSSUS_FLOOR, { level: 7, board: { floorTag: 'boss' } });
    const raised = raiseColossus(base.board!, { runSeed: base.runSeed, rulesVersion: base.runRulesVersion });
    return { ...base, board: { ...raised, colossus: raised.colossus ? edit(raised.colossus) : undefined } };
};
export const colossusIs =
    (want: Partial<Pick<ColossusState, 'hits' | 'chips' | 'turnsLeft' | 'status'>> & { showing?: TileSuit }) =>
    (run: RunState): string | null => {
        const colossus = run.board?.colossus;
        if (!colossus) return 'no Colossus stands over the floor';
        if (want.showing && colossusElement(colossus) !== want.showing) return `it shows ${colossusElement(colossus)}, expected ${want.showing}`;
        for (const key of ['hits', 'chips', 'turnsLeft', 'status'] as const) {
            if (want[key] !== undefined && colossus[key] !== want[key]) return `its ${key} is ${colossus[key]}, expected ${want[key]}`;
        }
        return null;
    };
export const colossusEventIs = (kind: NonNullable<RunState['lastColossusEvent']>['kind']) => (run: RunState) =>
    run.lastColossusEvent?.kind === kind ? null : `the Colossus beat was ${run.lastColossusEvent?.kind ?? 'nothing'}, expected ${kind}`;

/** The Colossus's checkerboard without the boss, and one pair marked odd (`odd-card-rules.ts`). */
export const oddRoom = (mark: (tile: Tile) => Tile, pairKey = 'a'): RunState =>
    room(COLOSSUS_FLOOR, { level: 6, tiles: (tiles) => tiles.map((t) => (t.pairKey === pairKey ? mark(t) : t)) });
export const suitIs = (pairKey: string, suit: TileSuit, next?: TileSuit) => (run: RunState) => {
    const halves = (run.board?.tiles ?? []).filter((t) => t.pairKey === pairKey);
    if (halves.some((t) => t.suit !== suit)) return `pair ${pairKey} is ${halves.map((t) => t.suit).join('/')}, expected ${suit}`;
    return next === undefined || halves.every((t) => t.turncoat === next) ? null : `pair ${pairKey} promises ${halves.map((t) => t.turncoat).join('/')}, expected ${next}`;
};
export const sandIs = (pairKey: string, sand: number | undefined) => (run: RunState) => {
    const halves = (run.board?.tiles ?? []).filter((t) => t.pairKey === pairKey);
    return halves.every((t) => t.hourglass === sand) ? null : `pair ${pairKey} holds ${halves.map((t) => t.hourglass).join('/')} turns of sand, expected ${sand}`;
};

/** Where a card sits on the board, by id. */
export const cellOfTile = (run: RunState, id: string): number => (run.board?.tiles ?? []).findIndex((t) => t.id === id);
/** The Wanderers' step (`wanderer-rules.ts`): each one moved a single orthogonal cell and left a footprint there. */
export const wanderersStepped = (ids: readonly string[]) => (run: RunState, before: RunState) => {
    const columns = run.board!.columns;
    for (const id of ids) {
        const from = cellOfTile(before, id);
        const to = cellOfTile(run, id);
        if (from === to) return `${id} did not move from cell ${from}`;
        const orthogonal = Math.abs(from - to) === columns || (Math.abs(from - to) === 1 && Math.floor(from / columns) === Math.floor(to / columns));
        if (!orthogonal) return `${id} jumped from cell ${from} to ${to}`;
        if (!wandererFootprintCells(run.board).includes(from)) return `no footprint on cell ${from}, which ${id} left`;
    }
    return null;
};
export const wanderersStill = (ids: readonly string[]) => (run: RunState, before: RunState) =>
    ids.find((id) => cellOfTile(run, id) !== cellOfTile(before, id)) ? 'a Wanderer moved before its turn' : null;
/** The Fold's two rooms (`board-fold-rules.ts`): what a turn took, by room. */
export const takenFrom = (pairKeys: readonly string[]) => (run: RunState, before: RunState) => {
    const was = new Set((before.board?.tiles ?? []).filter((t) => t.state === 'hidden').map((t) => t.id));
    const taken = new Set((run.board?.tiles ?? []).filter((t) => was.has(t.id) && t.state !== 'hidden').map((t) => t.pairKey));
    const missing = pairKeys.filter((pairKey) => !taken.has(pairKey));
    return missing.length === 0 ? null : `the pop did not take ${missing.join(', ')} (took ${[...taken].join(', ') || 'nothing'})`;
};
export const leftStanding = (pairKeys: readonly string[]) => (run: RunState) => {
    const gone = pairKeys.filter((pairKey) => (run.board?.tiles ?? []).some((t) => t.pairKey === pairKey && t.state !== 'hidden'));
    return gone.length === 0 ? null : `the pop reached through the wall to ${gone.join(', ')}`;
};
export const FOLD_HALL: BoardFold = { afterColumn: 2, doorRows: [1] };
/** The relic pool's position floor (rules 114): four by four in a checkerboard of two elements, so nothing pops; pairs m and n lie in the middle, a has a corner card, b lies on two edges. */
export const POOL_POSITION_FLOOR = ['a:t b:e c:t d:e', 'b:e m:t n:e a:t', 'c:t n:e m:t d:e', 'e:e f:t e:e f:t'] as const;
/** The trigger the relic recorded on this step, if it recorded one. */
export const newPoolTrigger = (run: RunState, before: RunState, id: RelicId) => (run.relicTriggers ?? []).find((entry) => entry.seq > lastRelicTriggerSeq(before) && entry.id === id);
/** The relic lit exactly `want` cards on this step: face down, in the light, and said so. */
export const poolLitCheck = (run: RunState, before: RunState, id: RelicId, ok: (ids: readonly string[]) => boolean): string | null => {
    const trigger = newPoolTrigger(run, before, id);
    const ids = trigger?.tileIds ?? [];
    const lit = new Set(run.lanternLitTileIds);
    return trigger?.effect === 'light' && trigger.amount === ids.length && ids.every((tileId) => lit.has(tileId) && run.board!.tiles.find((t) => t.id === tileId)?.state === 'hidden') && ok(ids)
        ? null
        : `lit ${run.lanternLitTileIds.join(',')}, trigger ${JSON.stringify(trigger)}`;
};
export const poolLitExactly = (run: RunState, before: RunState, id: RelicId, want: readonly string[]) => poolLitCheck(run, before, id, (ids) => ids.join() === want.join());
/** `count` cards lit, each beside one of the matched cards where they lay as the turn began. */
export const poolLitBeside = (run: RunState, before: RunState, id: RelicId, matched: readonly string[], count: number) =>
    poolLitCheck(run, before, id, (ids) => {
        const board = before.board!;
        const beside = new Set(matched.flatMap((tileId) => orthogonalNeighbourIndices(cellOfTile(before, tileId), board.columns, board.tiles.length, board.fold)).map((cell) => board.tiles[cell]!.id));
        return ids.length === count && ids.every((tileId) => beside.has(tileId));
    });

/**
 * A two-deck room (`board-layers-rules.ts`): `under` has the top rows' shape, `.` for a cell with nothing
 * beneath. The pairs of both decks count, and the room keys on every id both decks were dealt.
 */
export const layeredRoom = (rows: readonly string[], under: readonly string[], options: Parameters<typeof room>[1] = {}): RunState => {
    const seen = new Map<string, number>();
    const beneath: (Tile | null)[] = under.flatMap((row) =>
        row.trim().split(/\s+/).map((cell) => {
            if (cell === '.') return null;
            const [pairKey, suitCode] = cell.split(':') as [string, string];
            const half = (seen.get(pairKey) ?? 0) + 1;
            seen.set(pairKey, half);
            return tile(`${pairKey}-${half}`, pairKey, ({ e: 'ember', t: 'tide', m: 'moss', b: 'bone' } as const)[suitCode as 'e' | 't' | 'm' | 'b'] ?? 'ember');
        })
    );
    const built = room(rows, options);
    return { ...built, board: { ...built.board!, beneath, pairCount: built.board!.pairCount + seen.size, layerKey: layerKeyOf(built.board!.tiles, beneath) } };
};
export const risenAt = (cell: number, id: string) => (run: RunState) => {
    const there = run.board?.tiles[cell];
    return there?.id === id && there.state === 'hidden' ? null : `cell ${cell} holds ${there?.id ?? 'nothing'} (${there?.state ?? '-'}), not ${id} face down`;
};

export const noFootprints = (run: RunState): string | null => (wandererFootprintCells(run.board).length === 0 ? null : `footprints left on ${wandererFootprintCells(run.board).join(', ')}`);

// ---- Expectations ----------------------------------------------------------------------------

export const gone = (run: RunState, pairKey: string): boolean =>
    (run.board?.tiles ?? []).filter((t) => t.pairKey === pairKey).every((t) => t.state === 'matched' || t.state === 'removed');
export const standing = (run: RunState, pairKey: string): boolean =>
    (run.board?.tiles ?? []).filter((t) => t.pairKey === pairKey).every((t) => t.state === 'hidden');
export const expectAll =
    (...checks: Array<(run: RunState, before: RunState) => string | null>) =>
    (run: RunState, before: RunState): string | null => {
        for (const check of checks) {
            const problem = check(run, before);
            if (problem) return problem;
        }
        return null;
    };
export const isGone = (pairKey: string) => (run: RunState) => (gone(run, pairKey) ? null : `pair ${pairKey} is still on the board`);
export const isStanding = (pairKey: string) => (run: RunState) => (standing(run, pairKey) ? null : `pair ${pairKey} left the board`);
export const missesAre = (n: number) => (run: RunState) => (missesLeft(run) === n ? null : `misses left ${missesLeft(run)}, expected ${n}`);
/** Cash in's pot (`combo-cash-in-rules.ts`), read as the HUD reads it. */
export const potIs = (holds: (pot: ComboPot) => boolean) => (run: RunState) => (holds(runComboPot(run)) ? null : `pot ${JSON.stringify(runComboPot(run))}`);
export const comboIs = (combo: number) => (run: RunState) => (run.stats.currentStreak === combo ? null : `combo ${run.stats.currentStreak}, expected ${combo}`);
export const statusIs = (status: RunState['status']) => (run: RunState) => (run.status === status ? null : `status ${run.status}, expected ${status}`);
/** The relic triggers a step recorded (rules 114's risk rooms). */
export const newTriggers = (run: RunState, before: RunState) => (run.relicTriggers ?? []).filter((entry) => entry.seq > (before.relicTriggers?.at(-1)?.seq ?? 0));
/** Hot Streak paid its gold on a match made at Fever: the trigger says so, and the purse holds at least that much more. */
export const hotStreakPaid = (run: RunState, before: RunState): string | null => {
    const paid = newTriggers(run, before).find((entry) => entry.id === 'hot_streak');
    return runChainTier(before) === 'fever' && paid?.effect === 'gold' && paid.amount === HOT_STREAK_MATCH_GOLD && runGold(run) >= runGold(before) + HOT_STREAK_MATCH_GOLD ? null : `tier ${runChainTier(before)}, gold ${runGold(before)} -> ${runGold(run)}, trigger ${JSON.stringify(paid)}`;
};
/** The Mend Thread gave a life back on this match: one more life, its use counted, the board told. */
export const mendThreadMended = (run: RunState, before: RunState): string | null => {
    const mended = newTriggers(run, before).find((entry) => entry.id === 'mend_thread');
    return missesLeft(run) === (missesLeft(before) ?? 0) + MEND_THREAD_LIVES && mended?.effect === 'life' && (run.relicUsesThisFloor?.mend_thread ?? 0) === MEND_THREAD_LIVES ? null : `misses ${missesLeft(before)} -> ${missesLeft(run)}, trigger ${JSON.stringify(mended)}`;
};
export const order = (run: RunState): string => (run.board?.tiles ?? []).map((t) => t.id).join(',');
export const positionOf = (run: RunState, tileId: string): number => (run.board?.tiles ?? []).findIndex((t) => t.id === tileId);
/** A power that is not a turn: no turn counted, no miss spent. */
export const costsNothing = (run: RunState, before: RunState): string | null =>
    run.turnsThisFloor !== before.turnsThisFloor ? 'it counted a turn' : missesLeft(run) !== missesLeft(before) ? 'it cost a miss' : null;
export const withTrait = (pairKey: string, kind: TileTraitKind) => (tiles: Tile[]) =>
    tiles.map((t) => (t.pairKey === pairKey ? { ...t, tileTraitKind: kind } : t));
/** The trait relics (rules 114, `relic-pool-trait.ts`): triggers the step recorded for `id`, newer than the run before it. */
export const freshTriggers = (run: RunState, before: RunState, id: RelicId) => {
    const seq = (before.relicTriggers ?? []).at(-1)?.seq ?? 0;
    return (run.relicTriggers ?? []).filter((t) => t.seq > seq && t.id === id);
};
/** The step recorded exactly one trigger for `id`, with this effect and amount: the board was told. */
export const poolTold = (id: RelicId, effect: string, amount: number) => (run: RunState, before: RunState): string | null => {
    const fresh = freshTriggers(run, before, id);
    return fresh.length === 1 && fresh[0]!.effect === effect && fresh[0]!.amount === amount ? null : `${id} told ${JSON.stringify(fresh)}, expected one ${effect} of ${amount}`;
};
/** The step recorded nothing for `id`. */
export const poolQuiet = (id: RelicId) => (run: RunState, before: RunState): string | null => {
    const fresh = freshTriggers(run, before, id);
    return fresh.length === 0 ? null : `${id} told ${JSON.stringify(fresh)}, expected nothing`;
};
/** Exactly `count` cards lit, each face down and beside a card of the matched pair. */
export const litBeside = (pairKey: string, count: number) => (run: RunState): string | null => {
    const board = run.board!;
    const beside = new Set(
        board.tiles.flatMap((t, index) => (t.pairKey === pairKey ? orthogonalNeighbourIndices(index, board.columns, board.tiles.length, board.fold).map((cell) => board.tiles[cell]!.id) : []))
    );
    const lit = run.lanternLitTileIds;
    const fits = lit.every((id) => beside.has(id) && board.tiles.find((t) => t.id === id)?.state === 'hidden');
    return lit.length === count && fits ? null : `lit ${lit.join(',')}, expected ${count} face-down card(s) beside ${pairKey}`;
};
/** The trait relics' floor: eight pairs over two elements in a checkerboard, so no match pops a neighbour. */
export const TRAIT_RELIC_FLOOR = ['a:e b:t c:e d:t', 'e:t f:e g:t h:e', 'a:e b:t c:e d:t', 'e:t f:e g:t h:e'] as const;
export const traitRelicRoom = (relics: RelicId[], pairKey: string, kind: TileTraitKind, misses = 3): RunState =>
    room(TRAIT_RELIC_FLOOR, { misses, run: { relics, gold: 0, runRulesVersion: RELIC_POOL_FROM }, tiles: withTrait(pairKey, kind) });
export const turnsAre = (n: number) => (run: RunState) => (run.turnsThisFloor === n ? null : `turns ${run.turnsThisFloor}, expected ${n}`);
export const paid = (run: RunState, before: RunState): number => run.stats.totalScore - before.stats.totalScore;
export const withoutMutators = (run: RunState): RunState => ({ ...run, activeMutators: [] });
/** The board inspector's "a way left to finish": no issue, and a route to the clear. */
export const finishable = (run: RunState): string | null => {
    const report = inspectRunFairness(run);
    return report.issues.length === 0 && report.hasCompletionRoute ? null : `fairness: ${report.issues.map((i) => i.code).join(',') || 'no completion route'}`;
};
export const journaledOneTurn = (run: RunState, before: RunState): string | null => {
    const added = (run.gameplayCommandJournal ?? []).slice((before.gameplayCommandJournal ?? []).length);
    return added.length === 1 && added[0]?.type === 'board.turn_resolve' ? null : `journaled ${added.map((c) => c.type).join(',') || 'nothing'}`;
};
export const scheduled = (run: RunState) => pickFloorScheduleEntry(run.runSeed, run.runRulesVersion, run.board?.level ?? 0, run.gameMode);

// ---- The rooms --------------------------------------------------------------------------------

// ---- Realms -----------------------------------------------------------------------------------

/** Whether a pair is off the board (matched or popped). */
export const carvedGone = (r: RunState, key: string) => (r.board?.tiles ?? []).filter((t) => t.pairKey === key).every((t) => t.state !== 'hidden');

export const tileById = (run: RunState, id: string): Tile | undefined => (run.board?.tiles ?? []).find((t) => t.id === id);
export const realmRun = (realmId: NonNullable<RunState['realmId']>, realmSeverity: NonNullable<RunState['realmSeverity']>, extra: Partial<RunState> = {}): Partial<RunState> => ({
    realmId,
    realmSeverity,
    realmWeatherThisFloor: 0,
    realmReactionsThisFloor: 0,
    realmDousedThisFloor: 0,
    realmBurnoutsThisFloor: 0,
    realmVinesCutThisFloor: 0,
    realmFrozenThisFloor: 0,
    realmLitTileIds: [],
    realmPeaksThisFloor: 0,
    realmSecondaryId: null,
    lastRealmEvent: null,
    ...extra
});
export const realmEventIs = (kind: NonNullable<RunState['lastRealmEvent']>['kind']) => (run: RunState) =>
    run.lastRealmEvent?.kind === kind ? null : `the realm's last event was ${run.lastRealmEvent?.kind ?? 'nothing'}, expected ${kind}`;
export const goldIs = (n: number) => (run: RunState) => (runGold(run) === n ? null : `gold ${runGold(run)}, expected ${n}`);
export const frostIs = (id: string, n: number | undefined) => (run: RunState) =>
    tileById(run, id)?.frost === n ? null : `${id} frost ${tileById(run, id)?.frost}, expected ${n}`;
// A checkerboard of two suits: no card touches one of its own suit, so a match takes its own pair
// and nothing else, and a room can count turns without a pop clearing pairs it means to play.
export const EIGHT_PAIRS = ['a:e b:t c:e d:t', 'f:t e:e h:t g:e', 'c:e d:t a:e b:t', 'h:t g:e f:t e:e'];
/**
 * The same board in other elements (`element-alchemy-rules.ts`): a card is untouched by its own
 * element and by the one it puts out, so a room about fire is dealt grove and frost cards, and a
 * room about frost grove and water cards.
 */
export const EIGHT_PAIRS_GROWN = EIGHT_PAIRS.map((row) => row.replace(/:e/g, ':m').replace(/:t/g, ':b'));
export const EIGHT_PAIRS_THAWED = EIGHT_PAIRS.map((row) => row.replace(/:e/g, ':m'));
/**
 * The resonance rooms' floor (`element-resonance-rules.ts`): fire and water along the top and the
 * bottom, grove and frost between them. On a realm floor a plain match takes its own pair and
 * nothing else; only a reaction bursts more (`elementPopSpec`).
 */
export const SIX_ELEMENTS = ['a:e b:t a:e b:t', 'e:m f:b e:m f:b', 'c:e d:t c:e d:t'];
export const resonanceIs = (suit: TileSuit, stacks: number) => (run: RunState) =>
    (run.elementResonance?.[suit] ?? 0) === stacks ? null : `${suit} resonance ${run.elementResonance?.[suit] ?? 0}, expected ${stacks}`;
export const streakIs = (suit: TileSuit | null, links = 0) => (run: RunState) =>
    (suit === null ? run.elementStreak == null : run.elementStreak?.suit === suit && run.elementStreak.links === links)
        ? null
        : `streak ${JSON.stringify(run.elementStreak ?? null)}, expected ${suit ? `${suit} x${links}` : 'none'}`;
export const chargeIs = (id: string, charge: number) => (run: RunState) =>
    tileCharge(tileById(run, id)) === charge ? null : `${id} charge ${tileCharge(tileById(run, id))}, expected ${charge}`;
export const reactedOnce = (kind: NonNullable<RunState['lastRealmEvent']>['kind'], potency: number) =>
    expectAll(
        realmEventIs(kind),
        (r) => (r.lastRealmEvent?.potency === potency ? null : `potency ${r.lastRealmEvent?.potency}, expected ${potency}`),
        (r) => ((r.elementReactionsThisFloor ?? 0) === 1 ? null : `reactions ${r.elementReactionsThisFloor}`)
    );
