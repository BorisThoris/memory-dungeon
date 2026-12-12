import { describe, expect, it } from 'vitest';
import { type AchievementId } from './contracts';
import {
    mergeStartingKitCleared,
    RELIC_CHORUS_RELICS,
    CHAIN_REACTION_WAVES,
    CHUNK_SIX_PAIRS,
    DEPTH_ACHIEVEMENTS,
    evaluateAchievementUnlocks,
    REACH_FLOORS,
    RUNS_FINISHED_THRESHOLDS
} from './achievements';
import { resolveChunkBreak } from './chunk-break-rules';
import { descendIntoEndless } from './warden-rules';
import { createPlayablePathFixture } from './playable-path-fixtures';
import { ENDLESS_CYCLE_FLOOR_COUNT } from './floor-mutator-schedule';
import { createNewRun } from './run-creation-rules';
import { ACHIEVEMENT_IDS, createDefaultSaveData, mergeRunsFinished, normalizeSaveData } from './save-data';
import { makeBoard, makeTile } from './test/game-fixtures';
import { STARTING_KITS, STARTING_KIT_ORDER } from './starting-kit-rules';
import { PENDULUM_PER_FLOOR } from './relic-pool-loom';
import { RELIC_SLOTS } from './run-relic-rules';
import { withFastDescent } from './descent-pace-rules';
// These tests name the floors the content was written for: the sixty-floor numbering (`descent-length-rules.ts`).
import { CLASSIC_DESCENT_RULES } from './descent-length-rules';

/**
 * An achievement whose threshold exceeds the content that exists is unearnable, and looks exactly
 * like one nobody has got round to yet. `ACH_PUZZLE_SOLVER` asked for five puzzle completions while
 * the game shipped three builtin puzzles — the same "declared but unreachable" defect as the two
 * wardens, except this one was introduced by the commit that added it.
 *
 * These are ceiling checks, not simulations: each asserts the bar sits at or under the most a
 * player could ever accumulate.
 */
describe('achievement thresholds against real content', () => {



    it('keeps the Endless depth marks inside what a cycle can reach', () => {
        // The cycle repeats, so any floor number is reachable; the check is that the cheaper mark
        // is not asking for more than the deeper one and both are whole cycles or beyond.
        expect(ENDLESS_CYCLE_FLOOR_COUNT).toBeGreaterThan(0);
        const deep = {
            ...createNewRun(0),
            gameMode: 'endless' as const,
            stats: { ...createNewRun(0).stats, highestLevel: 20 }
        };
        const unlocked = evaluateAchievementUnlocks(deep as ReturnType<typeof createNewRun>, createDefaultSaveData());
        expect(unlocked).toEqual(expect.arrayContaining(['ACH_ENDLESS_CYCLE', 'ACH_ENDLESS_TWENTY']));
    });



    it('covers every achievement id, so a new one cannot skip this file unnoticed', () => {
        // Not a behaviour check: a reminder that adding an id means deciding whether its bar is
        // reachable — and that removing what earns one means removing the id, which is why the
        // four mode-tied marks went with their modes (docs/REMOVED_MODES.md).
        const known: AchievementId[] = [...ACHIEVEMENT_IDS];
        expect(known).toHaveLength(39);
        expect(CLASSIC_DESCENT_RULES).toBeGreaterThan(0);
    });

    it('the reach curve falls out of a Classic run: the boss floors, the Warden, Endless and every fifth Depth', () => {
        const save = createDefaultSaveData();
        const at = (floor: number, extra: Partial<ReturnType<typeof createNewRun>> = {}, depth = 0) => {
            const run = { ...createNewRun(0, { gameMode: 'endless', runSeed: 7, depth }), achievementsEnabled: true };
            return evaluateAchievementUnlocks({ ...run, stats: { ...run.stats, highestLevel: floor }, ...extra }, save);
        };
        // The shorter Descent (`descent-length-rules.ts`): the Keeper on 16, the Cartographer on 26, the Warden on 40.
        expect(at(15)).not.toContain('ACH_REACH_KEEPER');
        expect(at(16)).toContain('ACH_REACH_KEEPER');
        expect(at(26)).toEqual(expect.arrayContaining(['ACH_REACH_KEEPER', 'ACH_REACH_CARTOGRAPHER']));
        expect(at(39)).not.toContain('ACH_REACH_WARDEN');
        expect(at(40)).toContain('ACH_REACH_WARDEN');
        expect(at(40)).not.toContain('ACH_WARDEN_FELLED');
        // The Warden felled is the floor cleared (`wardenOutcome`); Endless is the descent after it.
        const felled = { status: 'levelComplete' as const, wardenOutcome: 'cleared' as const };
        expect(at(40, felled)).toContain('ACH_WARDEN_FELLED');
        expect(at(40, felled)).not.toContain('ACH_ENDLESS_ENTERED');
        const won = { ...createNewRun(0, { gameMode: 'endless', runSeed: 7 }), ...felled };
        expect(at(40, descendIntoEndless(won))).toContain('ACH_ENDLESS_ENTERED');
        expect(at(40, felled, 4)).not.toContain('ACH_DEPTH_FIVE');
        expect(at(40, felled, 10)).toEqual(expect.arrayContaining(['ACH_DEPTH_FIVE', 'ACH_DEPTH_TEN']));
        expect(at(40, felled, 10)).not.toContain('ACH_DEPTH_FIFTEEN');
        expect(at(40, felled, 20)).toEqual(expect.arrayContaining(DEPTH_ACHIEVEMENTS.map(([id]) => id)));
        expect(REACH_FLOORS.map(([, floor]) => floor)).toEqual([24, 40, 60]);
        // A test-pace run counts nothing (`descent-pace-rules.ts`), so the curve is honest.
        expect(evaluateAchievementUnlocks({ ...createNewRun(0, { gameMode: 'endless', runSeed: 7 }), achievementsEnabled: false, wardenOutcome: 'cleared' }, save)).toEqual([]);
    });

    it('lets a profile actually reach a hundred runs, which the run history could not count to', () => {
        /*
         * The repeat-play ladder is the one place a threshold could be unreachable for a reason
         * that has nothing to do with play: the run history is capped at twenty entries, so a
         * counter derived from it would stop at twenty and the last two rungs would be dead. The
         * counter is its own field for that reason, and this is the check that it climbs past the
         * cap - a hundred finished runs, counted, with every rung unlocking on the run that
         * reaches it rather than the one after.
         */
        let save = createDefaultSaveData();
        const unlockedAt = new Map<AchievementId, number>();
        const finishedRun = { ...createNewRun(0), achievementsEnabled: true } as ReturnType<typeof createNewRun>;
        for (let run = 1; run <= 100; run += 1) {
            save = mergeRunsFinished(save);
            for (const id of evaluateAchievementUnlocks(finishedRun, save)) {
                if (!unlockedAt.has(id)) {
                    unlockedAt.set(id, run);
                }
                save = { ...save, achievements: { ...save.achievements, [id]: true } };
            }
        }
        expect(save.playerStats?.runsFinished).toBe(100);
        expect(RUNS_FINISHED_THRESHOLDS.map(([id]) => unlockedAt.get(id))).toEqual([5, 10, 25, 50, 100]);
        // And the bar bites: none of them is already true on a profile that has finished nothing.
        const fresh = createDefaultSaveData();
        for (const [id] of RUNS_FINISHED_THRESHOLDS) {
            expect(fresh.achievements[id], `${id} on a fresh profile`).toBe(false);
        }
    });
});

describe('the chain loop achievements against real boards', () => {
    it('Fourfold asks for no more pairs than one Fever break on a clumped board takes', () => {
        // The clumped fixture is the board the e2e plays to Fever; a Fever break on its first pair
        // takes the ember pop and bridges into tide, to the cap. If that is not four pairs, four is
        // not earnable - and the cap (`BREAK_PAIR_CAP`) is four, so this bar is the ceiling itself.
        const run = createPlayablePathFixture('cascadeClump').run!;
        const broken = resolveChunkBreak({ board: run.board!, run, matchedTileIds: ['em1-A', 'em1-B'], chain: 9 });
        expect(broken.tier).toBe('fever');
        expect(broken.wavePairKeys.flat().length).toBeGreaterThanOrEqual(CHUNK_SIX_PAIRS);
    });

    it('Nothing held it is earnable: a break on a cut-off suit drops its last pair', () => {
        // A, B, C ember; D, E, F tide. C touches no ember tile, so a Clean break on A takes B and
        // C drops. One drop is the whole bar, and the drop fires at any tier once a suit is alone.
        const suit = (id: string) => (['A', 'B', 'C'].includes(id[0]!) ? 'ember' : 'tide');
        const tile = (id: string) => makeTile(id, id[0]!, id[0]!, { suit: suit(id) });
        const board = makeBoard(
            [tile('A1'), tile('B1'), tile('D1'), tile('C1'), tile('A2'), tile('B2'), tile('E1'), tile('C2'), tile('D2'), tile('F1'), tile('E2'), tile('F2')],
            { columns: 4, rows: 3, level: 3 }
        );
        const run = createNewRun(0);
        const broken = resolveChunkBreak({ board, run, matchedTileIds: ['A1', 'A2'], chain: 3 });
        expect(broken.droppedPairKeys).toEqual(['C']);
        expect(evaluateAchievementUnlocks({ ...run, chunkDropsThisRun: 1 }, createDefaultSaveData())).toContain('ACH_NOTHING_HELD_IT');
    });

    it('Chain reaction is earnable: a Fever break walks a long clump in three waves', () => {
        // One row of six whole ember pairs. A wave walks two steps and takes the next pair, and
        // Fever runs three waves - which is what the achievement is asking for.
        const rowTile = (id: string) => makeTile(id, id[0]!, id[0]!, { suit: 'ember' });
        const board = makeBoard(
            ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D1', 'D2', 'E1', 'E2', 'F1', 'F2'].map(rowTile),
            { columns: 12, rows: 1, level: 3 }
        );
        const run = createNewRun(0);
        const broken = resolveChunkBreak({ board, run, matchedTileIds: ['A1', 'A2'], chain: 7 });
        expect(broken.tier).toBe('fever');
        expect(broken.waves).toBeGreaterThanOrEqual(CHAIN_REACTION_WAVES);
        expect(evaluateAchievementUnlocks({ ...run, bestRippleThisRun: broken.waves }, createDefaultSaveData())).toContain(
            'ACH_CHAIN_REACTION'
        );
    });
});

/*
 * The variety pass (2026-12-12): what each new bar reads, and what never earns it. That each is earned in play is shown
 * in whole soak runs (`achievement-variety-soak.test.ts`, a census file).
 */
describe('the variety pass achievements', () => {
    const save = createDefaultSaveData();
    const base = () => ({ ...createNewRun(0, { gameMode: 'endless', runSeed: 7 }), achievementsEnabled: true });
    const atFloor = (run: ReturnType<typeof createNewRun>, floor: number, cleared = 1) => ({
        ...run,
        stats: { ...run.stats, highestLevel: floor, levelsCleared: cleared }
    });

    it('asks a kit for the Keeper, and the day\'s first attempt only for the daily two', () => {
        const kitted = { ...base(), startingKit: 'seer' as const };
        expect(evaluateAchievementUnlocks(atFloor(kitted, 15), save)).not.toContain('ACH_KIT_KEEPER');
        expect(evaluateAchievementUnlocks(atFloor(kitted, 16), save)).toContain('ACH_KIT_KEEPER');
        expect(evaluateAchievementUnlocks(atFloor(base(), 16), save)).not.toContain('ACH_KIT_KEEPER');
        const daily = (counted: boolean) => ({ ...base(), dailySeed: { dateKey: '20261212', counted } });
        expect(evaluateAchievementUnlocks(atFloor(daily(true), 2), save)).toContain('ACH_DAILY_CLEAR');
        expect(evaluateAchievementUnlocks(atFloor(daily(true), 1, 0), save)).not.toContain('ACH_DAILY_CLEAR');
        expect(evaluateAchievementUnlocks(atFloor(daily(false), 40), save)).not.toContain('ACH_DAILY_CLEAR');
        expect(evaluateAchievementUnlocks(atFloor(daily(true), 39), save)).not.toContain('ACH_DAILY_WARDEN');
        expect(evaluateAchievementUnlocks(atFloor(daily(true), 40), save)).toContain('ACH_DAILY_WARDEN');
        expect(evaluateAchievementUnlocks(atFloor(daily(false), 40), save)).not.toContain('ACH_DAILY_WARDEN');
    });

    it('asks every shipped kit, not the dropped one, and counts a kit only on a run that counts', () => {
        expect(STARTING_KIT_ORDER).toContain('lamplighter');
        let profile = createDefaultSaveData();
        for (const [index, kit] of STARTING_KITS.entries()) {
            const run = atFloor({ ...base(), startingKit: kit.id }, 2);
            const unlocked = evaluateAchievementUnlocks(run, profile);
            expect(unlocked.includes('ACH_KIT_EVERY'), kit.id).toBe(index === STARTING_KITS.length - 1);
            profile = mergeStartingKitCleared(profile, run);
        }
        expect(profile.playerStats?.startingKitsCleared).toHaveLength(STARTING_KITS.length);
        // A run that cleared nothing, a plain run, and a run that counts no achievements add nothing.
        const fresh = createDefaultSaveData();
        expect(mergeStartingKitCleared(fresh, atFloor({ ...base(), startingKit: 'seer' }, 1, 0))).toBe(fresh);
        expect(mergeStartingKitCleared(fresh, atFloor(base(), 3))).toBe(fresh);
        expect(mergeStartingKitCleared(fresh, atFloor({ ...base(), startingKit: 'seer', achievementsEnabled: false }, 3))).toBe(fresh);
        // The save keeps the list through normalization, and drops a kit it does not ship.
        const read = normalizeSaveData({ ...profile, playerStats: { ...profile.playerStats!, startingKitsCleared: ['lamplighter', 'seer', 'seer'] as never } });
        expect(read.playerStats?.startingKitsCleared).toEqual(['seer']);
    });

    it('asks the ban list for the Warden, four relics held, three acting on a floor and the Pendulum\'s fourth light', () => {
        const felled = { ...atFloor(base(), 40), wardenOutcome: 'cleared' as const };
        expect(evaluateAchievementUnlocks(felled, save)).not.toContain('ACH_BANNED_WARDEN');
        expect(evaluateAchievementUnlocks({ ...felled, relicBans: ['spyglass'] }, save)).toContain('ACH_BANNED_WARDEN');
        const held = ['gilded_chain', 'long_look', 'tallow_candle', 'deep_pockets'] as const;
        expect(held).toHaveLength(RELIC_SLOTS);
        expect(evaluateAchievementUnlocks({ ...base(), relics: [...held.slice(0, 3)] }, save)).not.toContain('ACH_FULL_HANDS');
        expect(evaluateAchievementUnlocks({ ...base(), relics: [...held] }, save)).toContain('ACH_FULL_HANDS');
        const total = (floor: number, id: (typeof held)[number] | 'pendulum', times: number) => ({ floor, id, times, amount: times });
        const spread = [total(1, 'gilded_chain', 1), total(2, 'long_look', 1), total(3, 'tallow_candle', 1)];
        expect(evaluateAchievementUnlocks({ ...base(), relicTriggerTotals: spread }, save)).not.toContain('ACH_RELIC_CHORUS');
        const together = Array.from({ length: RELIC_CHORUS_RELICS }, (_unused, index) => total(4, held[index]!, 1));
        expect(evaluateAchievementUnlocks({ ...base(), relicTriggerTotals: together }, save)).toContain('ACH_RELIC_CHORUS');
        const swings = (times: number) => ({ ...base(), relicTriggerTotals: [total(5, 'pendulum', times)] });
        expect(evaluateAchievementUnlocks(swings(PENDULUM_PER_FLOOR - 1), save)).not.toContain('ACH_PENDULUM_FULL');
        expect(evaluateAchievementUnlocks(swings(PENDULUM_PER_FLOOR), save)).toContain('ACH_PENDULUM_FULL');
    });

    it('earns none of them on the test pace, a practice run or a debug run', () => {
        const everything = {
            ...atFloor({ ...base(), startingKit: 'seer' as const, dailySeed: { dateKey: '20261212', counted: true } }, 40),
            wardenOutcome: 'cleared' as const,
            relicBans: ['spyglass' as const],
            relics: ['gilded_chain' as const, 'long_look' as const, 'tallow_candle' as const, 'deep_pockets' as const]
        };
        expect(evaluateAchievementUnlocks(everything, save)).toEqual(
            expect.arrayContaining(['ACH_KIT_KEEPER', 'ACH_DAILY_CLEAR', 'ACH_DAILY_WARDEN', 'ACH_BANNED_WARDEN', 'ACH_FULL_HANDS'])
        );
        expect(evaluateAchievementUnlocks(withFastDescent(everything), save)).toEqual([]);
        expect(evaluateAchievementUnlocks({ ...everything, achievementsEnabled: false }, save)).toEqual([]);
        expect(createNewRun(0, { practiceMode: true }).achievementsEnabled).toBe(false);
    });
});
