import { describe, expect, it } from 'vitest';
import type { RelicId, RunState, Tile, TileTraitKind } from './contracts';
import { createNewRun, finishMemorizePhase, flipTile, resolveBoardTurn } from './game';
import { missesLeft } from './miss-bank';
import { POOL_RELICS, poolFloorLimits, RELIC_POOL_FROM, RELIC_POOL_READY } from './relic-pool-rules';
import {
    CONDUIT_COIL_CARDS,
    CONDUIT_LENS_LINKS,
    ECHO_BELL_CARDS,
    ECHO_DRUM_PER_FLOOR,
    HEAVY_MALLET_GOLD,
    LEAD_APRON_PER_FLOOR,
    STASIS_SEAL_GOLD,
    TRAIT_POOL_HOOKS,
    TRAIT_POOL_READY,
    traitLightBeside
} from './relic-pool-trait';

const TRAIT_RELICS: readonly RelicId[] = ['heavy_mallet', 'lead_apron', 'conduit_lens', 'conduit_coil', 'stasis_anchor', 'stasis_seal', 'echo_bell', 'echo_drum'];

/** A checkerboard of two elements (no match pops a neighbour), pair `a` carrying `kind`, the run on `rulesVersion`. */
const traitRun = (relics: RelicId[], kind: TileTraitKind, { misses = 4, rulesVersion = RELIC_POOL_FROM, runSeed = 114_114 } = {}): RunState => {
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
        runRulesVersion: rulesVersion,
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

describe('the trait relics (rules 114)', () => {
    it('ships all eight, each with its hooks, in the pool', () => {
        expect([...TRAIT_POOL_READY].sort()).toEqual([...TRAIT_RELICS].sort());
        expect(TRAIT_POOL_HOOKS.map((hook) => hook.id).sort()).toEqual([...TRAIT_RELICS].sort());
        for (const id of TRAIT_RELICS) expect(RELIC_POOL_READY.has(id), id).toBe(true);
    });

    it('says the numbers it plays by', () => {
        const body = (id: RelicId) => POOL_RELICS.find((relic) => relic.id === id)!.body;
        expect(body('heavy_mallet')).toContain(`${HEAVY_MALLET_GOLD} gold`);
        expect(body('stasis_seal')).toContain(`${STASIS_SEAL_GOLD} gold`);
        expect(body('conduit_lens')).toContain(`${CONDUIT_LENS_LINKS} links`);
        expect(body('conduit_coil')).toContain(`up to ${CONDUIT_COIL_CARDS}`);
    });

    it('does nothing on rules 113, every trait relic held', () => {
        for (const kind of ['heavy', 'conduit', 'stasis', 'echo'] as const) {
            const run = match(traitRun([...TRAIT_RELICS], kind, { rulesVersion: RELIC_POOL_FROM - 1 }), 'a');
            expect(run.relicTriggers ?? [], kind).toEqual([]);
            expect(run.gold, kind).toBe(0);
        }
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

    it('Lead Apron spares one life on the first Heavy miss of a floor, and says so', () => {
        const first = turn(traitRun(['lead_apron'], 'heavy'), 'a-1', 'b-1');
        expect(missesLeft(first)).toBe(3);
        expect(triggersOf(first, 'lead_apron').map((t) => [t.effect, t.amount, t.tileIds])).toEqual([['life', 1, ['a-1']]]);
        expect(first.relicUsesThisFloor?.lead_apron).toBe(LEAD_APRON_PER_FLOOR);
        expect(poolFloorLimits(first)).toMatchObject({ lead_apron: LEAD_APRON_PER_FLOOR });
        const second = turn(first, 'a-1', 'c-1');
        expect(missesLeft(second)).toBe(1);
        expect(triggersOf(second, 'lead_apron')).toHaveLength(1);
        // A plain miss is not its business.
        const plain = turn(traitRun(['lead_apron'], 'heavy'), 'b-1', 'c-1');
        expect(missesLeft(plain)).toBe(3);
        expect(plain.relicUsesThisFloor?.lead_apron ?? 0).toBe(0);
    });

    it('Lead Apron keeps its use when the life it spares would never have been paid', () => {
        // Second Wind forgives the miss whole: the Apron waits for the next Heavy miss.
        const forgiven = turn(traitRun(['lead_apron', 'second_wind'], 'heavy'), 'a-1', 'b-1');
        expect(missesLeft(forgiven)).toBe(4);
        expect(forgiven.relicUsesThisFloor?.lead_apron ?? 0).toBe(0);
        expect(triggersOf(forgiven, 'lead_apron')).toEqual([]);
        const next = turn(forgiven, 'a-1', 'c-1');
        expect(missesLeft(next)).toBe(3);
        expect(triggersOf(next, 'lead_apron')).toHaveLength(1);
        // One life left: the bank waives the Heavy card's extra itself.
        const lastLife = turn(traitRun(['lead_apron'], 'heavy', { misses: 1 }), 'a-1', 'b-1');
        expect(missesLeft(lastLife)).toBe(0);
        expect(lastLife.status).toBe('playing');
        expect(lastLife.relicUsesThisFloor?.lead_apron ?? 0).toBe(0);
        // Two lives at Sharp with the Gambler's Purse: its wager takes the life the Apron would spare, so the Apron waits.
        const sharp = traitRun(['lead_apron', 'gamblers_purse'], 'heavy', { misses: 2 });
        const wagered = turn({ ...sharp, stats: { ...sharp.stats, currentStreak: 5 } }, 'a-1', 'b-1');
        expect(missesLeft(wagered)).toBe(0);
        expect(wagered.relicUsesThisFloor?.lead_apron ?? 0).toBe(0);
        expect(triggersOf(wagered, 'lead_apron')).toEqual([]);
    });

    it('Conduit Lens counts a Conduit match as two links', () => {
        const run = match(traitRun(['conduit_lens'], 'conduit'), 'a');
        expect(run.stats.currentStreak).toBe(CONDUIT_LENS_LINKS);
        expect(triggersOf(run, 'conduit_lens').map((t) => [t.effect, t.amount])).toEqual([['links', CONDUIT_LENS_LINKS - 1]]);
        expect(match(run, 'b').stats.currentStreak).toBe(CONDUIT_LENS_LINKS + 1);
    });

    it('Conduit Coil and Echo Bell light face-down cards beside the match, at every seed', () => {
        for (const runSeed of [1, 7_331, 424_242]) {
            for (const [id, kind, cards] of [['conduit_coil', 'conduit', CONDUIT_COIL_CARDS], ['echo_bell', 'echo', ECHO_BELL_CARDS]] as const) {
                const run = match(traitRun([id], kind, { runSeed }), 'a');
                // a-1 (0,0) and a-2 (2,0) touch b-1, e-1, b-2 and e-2.
                expect(run.lanternLitTileIds, `${id} ${runSeed}`).toHaveLength(cards);
                for (const lit of run.lanternLitTileIds) expect(['b-1', 'e-1', 'b-2', 'e-2']).toContain(lit);
                expect(triggersOf(run, id).map((t) => [t.effect, t.amount])).toEqual([['light', cards]]);
                expect(flipTile(run, 'c-1').lanternLitTileIds).toEqual([]);
            }
        }
    });

    it('lights only cards not lit already, drawn from the seed when there are more than it may light', () => {
        const run = traitRun([], 'conduit');
        expect(traitLightBeside(run, ['a-1', 'a-2'], 9, 'x').sort()).toEqual(['b-1', 'b-2', 'e-1', 'e-2']);
        expect(traitLightBeside({ ...run, lanternLitTileIds: ['b-1', 'e-1', 'b-2'] }, ['a-1', 'a-2'], 2, 'x')).toEqual(['e-2']);
        expect(traitLightBeside(run, ['a-1', 'a-2'], 2, 'x')).toEqual(traitLightBeside(run, ['a-1', 'a-2'], 2, 'x'));
        expect(traitLightBeside(run, ['a-1'], 0, 'x')).toEqual([]);
    });

    it('Stasis Anchor shows the card a Stasis lock holds, until the next flip', () => {
        // Pair a (Stasis) at (0,0) and (2,0); the lock falls on a face-down trait card beside it: make b Heavy.
        const base = traitRun(['stasis_anchor'], 'stasis');
        const withHeavy = { ...base, board: { ...base.board!, tiles: base.board!.tiles.map((t) => (t.pairKey === 'b' ? { ...t, tileTraitKind: 'heavy' as const } : t)) } };
        const run = match(withHeavy, 'a');
        const locked = run.board!.tiles[run.stickyBlockIndex!]!;
        expect(locked.pairKey).toBe('b');
        expect(run.lanternLitTileIds).toEqual([locked.id]);
        expect(triggersOf(run, 'stasis_anchor').map((t) => [t.effect, t.amount, t.tileIds])).toEqual([['reveal', 1, [locked.id]]]);
        // No trait beside it, no lock, nothing shown.
        expect(triggersOf(match(base, 'a'), 'stasis_anchor')).toEqual([]);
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
        // Spent: another Echo match this floor arms nothing, and the next miss breaks the combo.
        const next = turn(run, 'b-1', 'c-1');
        expect(next.stats.currentStreak).toBe(0);
        // Unarmed (no Echo match yet), a miss breaks the combo as ever.
        const unarmed = turn(match(traitRun(['echo_drum'], 'echo'), 'h'), 'b-1', 'c-1');
        expect(unarmed.stats.currentStreak).toBe(0);
        expect(triggersOf(unarmed, 'echo_drum')).toEqual([]);
    });
});
