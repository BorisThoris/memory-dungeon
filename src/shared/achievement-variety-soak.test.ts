import { describe, expect, it } from 'vitest';
import type { AchievementId, RelicId, RunState, SaveData } from './contracts';
import { evaluateAchievementUnlocks, mergeStartingKitCleared } from './achievements';
import { dailySeedForDateKey } from './daily-seed';
import { soakRelicBans, soakRun, SOAK_PLAYERS, type SoakPlayer } from './run-soak';
import { createDefaultSaveData } from './save-data';
import { STARTING_KITS, type StartingKitId } from './starting-kit-rules';
import { censusTimeout } from '../test/censusTimeout';

/**
 * The variety pass's achievements (2026-12-12, `docs/product/ACHIEVEMENTS_VARIETY_2026-12-12.md`) earned in whole soak runs:
 * the game's own rules played by the soak's players, the unlocks evaluated on every state the run passes through, the way
 * `runResolutionController` evaluates every resolved run. A bar no soak run reaches is a bar no player is promised.
 *
 * No seed is pinned: each check walks seeds until one earns it, within a budget, so a rules change that moves which
 * seed reaches the Warden moves the search, not the verdict. The budgets sit well past the measured rates (2026-12-12,
 * rules 124, 40 seeds a player): the careful player felled the Warden on 7, reached the Keeper on 27, held four relics
 * on 29 and had three relics act on one floor on 22; the kitted player reached the Keeper on 15.
 */

interface Earned {
    readonly seed: number;
    readonly unlocked: ReadonlySet<AchievementId>;
    readonly save: SaveData;
}

/** One soak run, evaluated at every step against a save that keeps what it unlocks (and the kit it cleared with). */
const playEarning = (
    seed: number,
    options: {
        player: SoakPlayer;
        playerName: string;
        maxFloors: number;
        startingKit?: StartingKitId | null;
        relicBans?: readonly RelicId[];
        giftRelic?: RelicId;
        stamp?: (run: RunState) => RunState;
        save?: SaveData;
    }
): Earned => {
    let save = options.save ?? createDefaultSaveData();
    const unlocked = new Set<AchievementId>();
    soakRun({
        seed,
        player: options.player,
        playerName: options.playerName,
        maxFloors: options.maxFloors,
        ...(options.startingKit !== undefined ? { startingKit: options.startingKit } : {}),
        ...(options.relicBans ? { relicBans: options.relicBans } : {}),
        ...(options.giftRelic ? { giftRelic: options.giftRelic } : {}),
        observe: (_before, next) => {
            const run = options.stamp ? options.stamp(next) : next;
            for (const id of evaluateAchievementUnlocks(run, save)) {
                unlocked.add(id);
                save = { ...save, achievements: { ...save.achievements, [id]: true } };
            }
            save = mergeStartingKitCleared(save, run);
        }
    });
    return { seed, unlocked, save };
};

/** The first seed of `budget` whose run earns `id`, or null. */
const firstEarning = (id: AchievementId, budget: number, play: (seed: number) => Earned): Earned | null => {
    for (let index = 0; index < budget; index += 1) {
        const earned = play(9_101 + index * 104_729);
        if (earned.unlocked.has(id)) return earned;
    }
    return null;
};

describe('the variety pass achievements are earned in whole soak runs', () => {
    it('every starting kit clears a floor, and the fifth one earns Every Satchel', () => {
        let save = createDefaultSaveData();
        const earnedOn: StartingKitId[] = [];
        for (const kit of STARTING_KITS) {
            const run = playEarning(4_242, { player: SOAK_PLAYERS.average, playerName: 'average', maxFloors: 2, startingKit: kit.id, save });
            save = run.save;
            if (run.unlocked.has('ACH_KIT_EVERY')) earnedOn.push(kit.id);
        }
        expect(save.playerStats?.startingKitsCleared).toEqual(expect.arrayContaining(STARTING_KITS.map((kit) => kit.id)));
        expect(earnedOn).toEqual([STARTING_KITS.at(-1)!.id]);
    }, censusTimeout(300_000));

    it('the kitted player reaches the Keeper of Halls with a kit', () => {
        const earned = firstEarning('ACH_KIT_KEEPER', 20, (seed) => playEarning(seed, { player: SOAK_PLAYERS.kitted, playerName: 'kitted', maxFloors: 24 }));
        expect(earned, 'no kitted run reached the Keeper').not.toBeNull();
    }, censusTimeout(300_000));

    it('the careful player holds four relics and has three act on one floor', () => {
        const hands = firstEarning('ACH_FULL_HANDS', 12, (seed) => playEarning(seed, { player: SOAK_PLAYERS.careful, playerName: 'careful', maxFloors: 40 }));
        expect(hands, 'no careful run filled its relic slots').not.toBeNull();
        const chorus = hands?.unlocked.has('ACH_RELIC_CHORUS')
            ? hands
            : firstEarning('ACH_RELIC_CHORUS', 12, (seed) => playEarning(seed, { player: SOAK_PLAYERS.careful, playerName: 'careful', maxFloors: 40 }));
        expect(chorus, 'no careful run had three relics act on one floor').not.toBeNull();
    }, censusTimeout(300_000));

    it('the Pendulum, handed over at the first stop, lights its fourth partner on a floor', () => {
        const earned = firstEarning('ACH_PENDULUM_FULL', 12, (seed) =>
            playEarning(seed, { player: SOAK_PLAYERS.careful, playerName: 'careful', maxFloors: 12, giftRelic: 'pendulum' })
        );
        expect(earned, 'the gifted Pendulum never lit four partners on a floor').not.toBeNull();
    }, censusTimeout(300_000));

    it('the careful player fells the Warden with a full ban list', () => {
        const earned = firstEarning('ACH_BANNED_WARDEN', 40, (seed) =>
            playEarning(seed, { player: SOAK_PLAYERS.careful, playerName: 'careful', maxFloors: 60, relicBans: soakRelicBans(seed, 10) })
        );
        expect(earned, 'no careful run with bans felled the Warden').not.toBeNull();
        expect(earned!.unlocked.has('ACH_WARDEN_FELLED')).toBe(true);
    }, censusTimeout(300_000));

    it("a day's counted attempt clears a floor, and some day's reaches the Warden", () => {
        // A counted daily is the day's seed with nothing else on it (`daily-seed.ts`): the soak plays that seed, marked.
        const day = (index: number): string => {
            const date = new Date(Date.UTC(2026, 11, 12 + index));
            return `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(date.getUTCDate()).padStart(2, '0')}`;
        };
        const playDay = (index: number, counted: boolean, maxFloors: number): Earned =>
            playEarning(dailySeedForDateKey(day(index)), {
                player: SOAK_PLAYERS.careful,
                playerName: 'careful',
                maxFloors,
                startingKit: null,
                relicBans: [],
                stamp: (run) => ({ ...run, dailySeed: { dateKey: day(index), counted } })
            });
        expect(playDay(0, true, 2).unlocked.has('ACH_DAILY_CLEAR')).toBe(true);
        // A later start of the same day plays the board and counts nothing.
        expect(playDay(0, false, 2).unlocked.has('ACH_DAILY_CLEAR')).toBe(false);
        let warden: Earned | null = null;
        for (let index = 0; index < 40 && !warden; index += 1) {
            const earned = playDay(index, true, 60);
            if (earned.unlocked.has('ACH_DAILY_WARDEN')) warden = earned;
        }
        expect(warden, "no day's counted attempt reached the Warden").not.toBeNull();
    }, censusTimeout(300_000));
});

/*
 * The mastery pass (2026-12-16, `docs/product/ACHIEVEMENTS_MASTERY_2026-12-16.md`): each of the ten earned by the careful
 * player in a whole soak run. One walk over the seeds, stopping once all ten are seen. Measured 2026-12-16 (40 seeds, 60
 * floors): the Keeper clean on 14, the Cartographer clean on 2, the Warden clean on 4, a chain of thirty on 6, three
 * mutators clean on 7, fifteen under par on 8, a whole Zone of four on 1 (seed index 2), a confluence clean on 9, a
 * realm ten deep on 4 and a hundred gold from one clear on 6. All ten were seen by seed index 17.
 */
describe('the mastery pass achievements are earned in whole soak runs', () => {
    const MASTERY: readonly AchievementId[] = [
        'ACH_KEEPER_NO_MISS',
        'ACH_CARTOGRAPHER_NO_MISS',
        'ACH_WARDEN_NO_MISS',
        'ACH_CHAIN_THIRTY',
        'ACH_THREE_MUTATORS_NO_MISS',
        'ACH_PAR_FIFTEEN_UNDER',
        'ACH_ZONE_FOUR_PERFECT',
        'ACH_CONFLUENCE_NO_MISS',
        'ACH_REALM_DEPTH_TEN',
        'ACH_FLOOR_GOLD_HUNDRED'
    ];

    it('the careful player earns every one of the ten within the budget', () => {
        const seen = new Map<AchievementId, number>();
        for (let index = 0; index < 60 && seen.size < MASTERY.length; index += 1) {
            const seed = 9_101 + index * 104_729;
            const earned = playEarning(seed, { player: SOAK_PLAYERS.careful, playerName: 'careful', maxFloors: 60 });
            for (const id of MASTERY) if (earned.unlocked.has(id) && !seen.has(id)) seen.set(id, seed);
        }
        expect(MASTERY.filter((id) => !seen.has(id)), 'mastery achievements no careful run earned').toEqual([]);
    }, censusTimeout(600_000));
});
