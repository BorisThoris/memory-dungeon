import { describe, expect, it } from 'vitest';
import { createNewRun, createWildRun } from './game-core';
import { MAX_DEPTH } from './depth-rules';
import { missesLeft } from './miss-bank';
import { createRunFromShareKey } from './run-from-share-key';
import { describeRunShareKey, encodeRunShareKey, parseRunShareKey } from './run-share-key';
import { buildClassicRunOptions, classicRunSetupFromRun, DEFAULT_CLASSIC_RUN_SETUP, isDefaultClassicRunSetup } from './classic-run-setup';
import { soakRun, SOAK_PLAYERS, soakStartingKit } from './run-soak';
import {
    applyStartingKit,
    decodeStartingKit,
    encodeStartingKit,
    legalStartingKit,
    STARTING_KIT_ORDER,
    STARTING_KITS,
    STARTING_KITS_FROM,
    type StartingKitId
} from './starting-kit-rules';
import type { RunState } from './contracts';

const holdings = (run: RunState) => ({ peeks: run.peekCharges, bombs: run.bombCharges, misses: missesLeft(run) ?? 0, gold: run.gold ?? 0, relics: (run.relics ?? []).length });

const negative = (n: number): boolean => Math.sign(n) === -1;
const positive = (n: number): boolean => Math.sign(n) === 1;

describe('starting kits', () => {
    it('every kit gives something up and gets something back: none is strictly better or worse than No kit', () => {
        for (const kit of STARTING_KITS) {
            const shape = kit.shape;
            const gives = [shape.peeks, shape.bombs, shape.misses];
            expect(gives.some(negative), kit.id).toBe(true);
            expect(gives.some(positive) || positive(shape.gold) || shape.relic !== null, kit.id).toBe(true);
        }
    });

    it('a plain start is untouched: no kit, a null kit and an unknown kit all start the same run with no kit field', () => {
        for (const seed of [1, 99, 31_337]) {
            const plain = createNewRun(0, { runSeed: seed });
            const nulled = createNewRun(0, { runSeed: seed, startingKit: null });
            const unknown = createNewRun(0, { runSeed: seed, startingKit: 'nonsense' as StartingKitId });
            expect('startingKit' in plain).toBe(false);
            expect(nulled).toEqual(plain);
            expect(unknown).toEqual(plain);
        }
    });

    it('a kit run starts as its shape says, at every Depth and on a Wild run, or starts plain where the start cannot pay', () => {
        for (const kit of STARTING_KITS) {
            for (let depth = 0; depth <= MAX_DEPTH; depth += 1) {
                for (const make of [createNewRun, createWildRun]) {
                    const plain = make(0, { runSeed: 4_242, depth });
                    const kitted = make(0, { runSeed: 4_242, depth, startingKit: kit.id });
                    const before = holdings(plain);
                    const after = holdings(kitted);
                    if (kitted.startingKit === undefined) {
                        // Refused: the run is the plain one.
                        expect(after).toEqual(before);
                        continue;
                    }
                    expect(after).toEqual({
                        peeks: before.peeks + kit.shape.peeks,
                        bombs: before.bombs + kit.shape.bombs,
                        misses: before.misses + kit.shape.misses,
                        gold: before.gold + kit.shape.gold,
                        relics: before.relics + (kit.shape.relic ? 1 : 0)
                    });
                    // Never left without a life, and every tool count real.
                    expect(after.misses).toBeGreaterThanOrEqual(1);
                    expect(after.peeks).toBeGreaterThanOrEqual(0);
                    expect(after.bombs).toBeGreaterThanOrEqual(0);
                    // A kit relic is held at rank 1 with nothing paid, so selling it pays nothing.
                    if (kit.shape.relic) expect(kitted.relicPaid?.[kit.shape.relic] ?? 0).toBe(0);
                }
            }
        }
    });

    it('a start that cannot pay for a kit refuses it', () => {
        const run = createNewRun(0, { runSeed: 7 });
        expect(applyStartingKit({ ...run, peekCharges: 0 }, 'sapper')).toBeNull();
        expect(applyStartingKit({ ...run, bombCharges: 0 }, 'seer')).toBeNull();
        // A dropped kit (the Lamplighter's Pack) is no kit at all: refused, and its share-key code refused too.
        expect(applyStartingKit(run, 'lamplighter')).toBeNull();
        expect(legalStartingKit('lamplighter', STARTING_KITS_FROM)).toBeNull();
        expect(decodeStartingKit('3')).toBeNull();
        expect(applyStartingKit({ ...run, missBank: [{ floor: 1, misses: 99 }] }, 'spare')).toBeNull();
    });

    it('kits are a rules-123 input: older rules start plain, and a shared table plays the game as it is', () => {
        expect(legalStartingKit('seer', STARTING_KITS_FROM - 1)).toBeNull();
        expect(legalStartingKit('seer', STARTING_KITS_FROM)).toBe('seer');
        expect(createNewRun(0, { runSeed: 5, runRulesVersionOverride: STARTING_KITS_FROM - 1, startingKit: 'seer' }).startingKit).toBeUndefined();
        expect(createNewRun(0, { runSeed: 5, passAndPlaySeats: 2, startingKit: 'seer' }).startingKit).toBeUndefined();
    });

    it('codes are append-only indexes, and every shipped kit has one', () => {
        for (const kit of STARTING_KITS) expect(decodeStartingKit(encodeStartingKit(kit.id))).toBe(kit.id);
        expect(encodeStartingKit('seer')).toBe('0');
        expect(STARTING_KIT_ORDER.slice(0, 6)).toEqual(['seer', 'sapper', 'purse', 'lamplighter', 'gilded', 'spare']);
        expect(decodeStartingKit('99')).toBeNull();
    });
});

describe('a kit in the share key', () => {
    it('carries the kit before the seed, and replays the same run', () => {
        for (const kit of STARTING_KITS) {
            const run = createNewRun(0, { runSeed: 12_345, startingKit: kit.id });
            const described = describeRunShareKey(run);
            if (!('key' in described)) throw new Error('refused');
            const text = encodeRunShareKey(described.key);
            expect(text).toContain(':k' + encodeStartingKit(kit.id) + ':12345');
            const parsed = parseRunShareKey(text)!;
            expect(parsed.startingKit).toBe(kit.id);
            const replay = createRunFromShareKey(parsed, 0);
            expect(holdings(replay)).toEqual(holdings(run));
            expect(replay.startingKit).toBe(kit.id);
        }
    });

    it('a plain run writes no kit segment, so its key is what it always was', () => {
        const described = describeRunShareKey(createNewRun(0, { runSeed: 12_345 }));
        if (!('key' in described)) throw new Error('refused');
        expect(encodeRunShareKey(described.key)).not.toMatch(/:k\d+:/u);
    });

    it('sits after a ban segment, and is refused on older rules or for a code this build does not ship', () => {
        expect(parseRunShareKey('md1:classic:' + STARTING_KITS_FROM + ':b1:k2:777')?.startingKit).toBe('purse');
        expect(parseRunShareKey('md1:classic:' + (STARTING_KITS_FROM - 1) + ':k2:777')).toBeNull();
        expect(parseRunShareKey('md1:classic:' + STARTING_KITS_FROM + ':k99:777')).toBeNull();
    });

    it('a shared seed never takes the receiver’s kit: a plain key replays plain', () => {
        const key = parseRunShareKey('md1:classic:' + STARTING_KITS_FROM + ':777')!;
        expect(createRunFromShareKey(key, 0, { startingKit: 'seer' }).startingKit).toBeUndefined();
    });
});

describe('the setup sheet and a retry', () => {
    it('a kit on the sheet reaches the run and comes back for a retry', () => {
        const setup = { ...DEFAULT_CLASSIC_RUN_SETUP, kit: 'spare' as const };
        expect(isDefaultClassicRunSetup(setup)).toBe(false);
        const run = createNewRun(0, { runSeed: 3, ...buildClassicRunOptions(setup) });
        expect(run.startingKit).toBe('spare');
        expect(classicRunSetupFromRun(run)?.kit).toBe('spare');
    });
});

describe('the kitted soak player', () => {
    it('draws its kit on its own die, and its runs start as the kit says', () => {
        for (const seed of [31_337, 39_256, 47_175]) {
            const report = soakRun({ seed, player: SOAK_PLAYERS.kitted, playerName: 'kitted', maxFloors: 6 });
            expect(report.startingKit).toBe(soakStartingKit(seed));
            expect(report.violations).toEqual([]);
        }
    });
});
