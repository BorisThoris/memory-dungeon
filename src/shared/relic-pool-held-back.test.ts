import { describe, expect, it, vi } from 'vitest';
import type { RelicId, RunState, Tile, TileTraitKind } from './contracts';
import { createNewRun, finishMemorizePhase, flipTile, resolveBoardTurn } from './game';
import { missesLeft } from './miss-bank';
import type { RelicPoolHook } from './relic-pool-hooks';
import { poolFloorLimits, RELIC_POOL_FROM, RELIC_POOL_READY } from './relic-pool-rules';
import { CONDUIT_LENS_LINKS, ECHO_BELL_CARDS, ECHO_DRUM_PER_FLOOR, HEAVY_MALLET_GOLD, STASIS_SEAL_GOLD } from './relic-pool-trait';

/**
 * The trait relics rules 114 holds back (Heavy Mallet, Conduit Lens, Stasis Seal, Echo Bell, Echo Drum: built, not
 * offered; see `TRAIT_POOL_READY`). Their code stays, so it stays tested through the real turn seams: this file readies
 * every trait relic, which the shipped game does not.
 */
vi.mock('./relic-pool-trait', async (importOriginal) => {
    const actual = await importOriginal<{ TRAIT_POOL_HOOKS: readonly RelicPoolHook[] }>();
    return { ...actual, TRAIT_POOL_READY: actual.TRAIT_POOL_HOOKS.map((hook) => hook.id) };
});

const HELD_BACK: readonly RelicId[] = ['heavy_mallet', 'conduit_lens', 'stasis_seal', 'echo_bell', 'echo_drum'];

/** A checkerboard of two elements (no match pops a neighbour), pair `a` carrying `kind`, the run on rules 114. */
const traitRun = (relics: RelicId[], kind: TileTraitKind, { misses = 4, runSeed = 114_114 } = {}): RunState => {
    const base = finishMemorizePhase(createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless', runSeed, realm: null }));
    const rows = ['a:e b:t c:e d:t', 'e:t f:e g:t h:e', 'a:e b:t c:e d:t', 'e:t f:e g:t h:e'];
    const seen = new Map<string, number>();
    const tiles: Tile[] = rows.flatMap((row) =>
        row.split(' ').map((cell) => {
            const [pairKey, suit] = cell.split(':') as [string, string];
            const half = (seen.get(pairKey) ?? 0) + 1;
            seen.set(pairKey, half);
            return { id: `${pairKey}-${half}`, pairKey, symbol: pairKey, label: pairKey, state: 'hidden', suit: suit === 'e' ? 'ember' : 'tide', ...(pairKey === 'a' ? { tileTraitKind: kind } : {}) } as Tile;
        })
    );
    return {
        ...base,
        runRulesVersion: RELIC_POOL_FROM,
        runSeed,
        status: 'playing',
        activeMutators: [],
        relics,
        gold: 0,
        missBank: [{ floor: 4, misses }],
        turnsThisFloor: 0,
        chunkPairsThisChain: 0,
        skipMomentumThisChain: 0,
        board: { ...base.board!, level: 4, columns: 4, rows: 4, pairCount: 8, matchedPairs: 0, flippedTileIds: [], cursedPairKey: null, wardPairKey: null, bountyPairKey: null, featuredObjectiveId: null, tiles },
        stats: { ...base.stats, currentStreak: 0, highestLevel: 4 }
    };
};
const turn = (run: RunState, a: string, b: string): RunState => resolveBoardTurn(flipTile(flipTile(run, a), b));
const match = (run: RunState, pairKey: string): RunState => turn(run, `${pairKey}-1`, `${pairKey}-2`);
const triggersOf = (run: RunState, id: RelicId) => (run.relicTriggers ?? []).filter((t) => t.id === id);

describe('the held-back trait relics, readied here only (rules 114)', () => {
    it('are ready in this file', () => {
        for (const id of HELD_BACK) expect(RELIC_POOL_READY.has(id), id).toBe(true);
    });

    it('Heavy Mallet and Stasis Seal pay on their trait only', () => {
        for (const [id, kind, gold] of [['heavy_mallet', 'heavy', HEAVY_MALLET_GOLD], ['stasis_seal', 'stasis', STASIS_SEAL_GOLD]] as const) {
            const plain = match(traitRun([id], kind), 'b');
            expect(triggersOf(plain, id)).toEqual([]);
            const paid = match(plain, 'a');
            const without = match({ ...plain, relics: [] }, 'a');
            expect((paid.gold ?? 0) - (without.gold ?? 0), id).toBe(gold);
            expect(triggersOf(paid, id).map((t) => [t.effect, t.amount])).toEqual([['gold', gold]]);
        }
    });

    it('Conduit Lens counts a Conduit match as two links', () => {
        const run = match(traitRun(['conduit_lens'], 'conduit'), 'a');
        expect(run.stats.currentStreak).toBe(CONDUIT_LENS_LINKS);
        expect(triggersOf(run, 'conduit_lens').map((t) => [t.effect, t.amount])).toEqual([['links', CONDUIT_LENS_LINKS - 1]]);
        expect(match(run, 'b').stats.currentStreak).toBe(CONDUIT_LENS_LINKS + 1);
    });

    it('Echo Bell lights a face-down card beside the match, at every seed', () => {
        for (const runSeed of [1, 7_331, 424_242]) {
            const run = match(traitRun(['echo_bell'], 'echo', { runSeed }), 'a');
            // a-1 (0,0) and a-2 (2,0) touch b-1, e-1, b-2 and e-2.
            expect(run.lanternLitTileIds, `${runSeed}`).toHaveLength(ECHO_BELL_CARDS);
            for (const lit of run.lanternLitTileIds) expect(['b-1', 'e-1', 'b-2', 'e-2']).toContain(lit);
            expect(triggersOf(run, 'echo_bell').map((t) => [t.effect, t.amount])).toEqual([['light', ECHO_BELL_CARDS]]);
            expect(flipTile(run, 'c-1').lanternLitTileIds).toEqual([]);
        }
    });

    it('Echo Drum keeps the combo through one miss after an Echo match, once a floor', () => {
        let run = match(traitRun(['echo_drum'], 'echo'), 'h');
        run = match(run, 'a');
        expect(run.stats.currentStreak).toBe(2);
        expect(run.relicPoolFloorState?.echo_drum?.armed).toBe(true);
        run = turn(run, 'b-1', 'c-1');
        expect(run.stats.currentStreak).toBe(2);
        expect(missesLeft(run)).toBe(3);
        expect(triggersOf(run, 'echo_drum').map((t) => [t.effect, t.amount])).toEqual([['combo', 2]]);
        expect(run.relicUsesThisFloor?.echo_drum).toBe(ECHO_DRUM_PER_FLOOR);
        expect(poolFloorLimits(run)).toMatchObject({ echo_drum: ECHO_DRUM_PER_FLOOR });
        // Spent: the next miss breaks the combo.
        expect(turn(run, 'b-1', 'c-1').stats.currentStreak).toBe(0);
        // Unarmed (no Echo match yet), a miss breaks the combo as ever.
        const unarmed = turn(match(traitRun(['echo_drum'], 'echo'), 'h'), 'b-1', 'c-1');
        expect(unarmed.stats.currentStreak).toBe(0);
        expect(triggersOf(unarmed, 'echo_drum')).toEqual([]);
    });
});
