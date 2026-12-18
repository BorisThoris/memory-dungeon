import { tr } from './i18n';
import type { RunState, SaveData } from './contracts';
import { buildClassicRunOptions, DEFAULT_CLASSIC_RUN_SETUP, describeClassicRunSetup, type ClassicRunSetup } from './classic-run-setup';
import { runFelledWarden } from './descent-record';
import type { CreateRunOptions } from './run-creation-rules';

/**
 * Authored challenges (Balatro's challenge list; `docs/product/SEEDED_TRIALS_2026-12-18.md`): hand-made runs, each a
 * fixed setup built from pieces the setup sheet already offers - vows, Wild, a starting kit, a Depth - on a fresh
 * seed every attempt. The win is the game's own: fell the Warden. Completing one is kept in the profile
 * (`playerStats.challengesCompleted`) and at most names a title (`cosmetics.ts`, `earnedByChallenge`); never power.
 *
 * A challenge is a Classic run with a setup, not a mode: it records like any run, ranks nowhere of its own, and a
 * retry restarts the same challenge. Every one was measured winnable (`yarn sim:trials`): a player who misses one
 * flip in ten fells the Warden in it.
 *
 * Ids are kept in saves: **append only**, never renamed.
 */
export interface AuthoredChallenge {
    readonly id: string;
    readonly name: string;
    /** One line: the premise, as the list says it. */
    readonly premise: string;
    readonly setup: ClassicRunSetup;
}

const setup = (parts: Partial<ClassicRunSetup>): ClassicRunSetup => ({ ...DEFAULT_CLASSIC_RUN_SETUP, ...parts });

export const AUTHORED_CHALLENGES: readonly AuthoredChallenge[] = [
    {
        id: 'scholars_road',
        name: tr.s('The Scholar’s Road'),
        premise: tr.s('No shuffle all run, and two peeks to read the board with.'),
        setup: setup({ vows: ['scholar'], kit: 'seer' })
    },
    {
        id: 'sappers_oath',
        name: tr.s('Sapper’s Oath'),
        premise: tr.s('Two bombs to open the way, and ten pins for the whole descent.'),
        setup: setup({ vows: ['pin_vow'], kit: 'sapper' })
    },
    {
        id: 'fools_gold',
        name: tr.s('Fool’s Gold'),
        premise: tr.s('Wild from the first floor, with a purse of gold and nothing else in hand.'),
        setup: setup({ chaos: true, kit: 'purse' })
    },
    {
        id: 'gilded_chaos',
        name: tr.s('Gilded Chaos'),
        premise: tr.s('Wild, holding the Gilded Chain from the start: every chain is worth keeping.'),
        setup: setup({ chaos: true, kit: 'gilded' })
    },
    {
        id: 'twin_vows',
        name: tr.s('Twin Vows'),
        premise: tr.s('Both vows at once: no shuffle, and ten pins for the whole descent.'),
        setup: setup({ vows: ['scholar', 'pin_vow'] })
    },
    {
        id: 'last_reserve',
        name: tr.s('Last Reserve'),
        premise: tr.s('Depth 3 with one life more: every rung to Two to open, and a spare miss to meet them.'),
        setup: setup({ depth: 3, kit: 'spare' })
    },
    {
        id: 'hard_lessons',
        name: tr.s('Hard Lessons'),
        premise: tr.s('Depth 2 under the Scholar vow: a short study, no misses sold, no shuffle.'),
        setup: setup({ depth: 2, vows: ['scholar'] })
    },
    {
        id: 'thin_purse',
        name: tr.s('A Thin Purse'),
        premise: tr.s('Thirty gold and Depth 2: the store sells no misses, so spend it on something else.'),
        setup: setup({ depth: 2, kit: 'purse' })
    },
    {
        id: 'every_vow',
        name: tr.s('Every Vow'),
        premise: tr.s('Wild, the Scholar vow and the Pin vow together, all the way to the Warden.'),
        setup: setup({ chaos: true, vows: ['scholar', 'pin_vow'] })
    },
    {
        id: 'the_long_dark',
        name: tr.s('The Long Dark'),
        premise: tr.s('Depth 4 from the first floor: a short study, no misses sold, two to open, no calm door.'),
        setup: setup({ depth: 4 })
    }
];

const BY_ID: ReadonlyMap<string, AuthoredChallenge> = new Map(AUTHORED_CHALLENGES.map((challenge) => [challenge.id, challenge]));

export const authoredChallenge = (id: unknown): AuthoredChallenge | null => (typeof id === 'string' ? BY_ID.get(id) ?? null : null);

export const isAuthoredChallengeId = (value: unknown): value is string => authoredChallenge(value) !== null;

/** What a challenge contributes to a run: its setup, in the terms `createNewRun` speaks. Never the profile's ban list. */
export const challengeRunOptions = (challenge: AuthoredChallenge): CreateRunOptions => buildClassicRunOptions(challenge.setup);

/** The challenge's setup in words ("Scholar vow · Seer’s Satchel"). */
export const challengeSetupLine = (challenge: AuthoredChallenge): string => describeClassicRunSetup(challenge.setup).join(' · ');

/** The challenge a run completed: its own, when it felled the Warden and counted (no test pace, no shared table, recorded). */
export const challengeCompletedBy = (
    run: Pick<RunState, 'challengeId' | 'runEndReason' | 'endless' | 'wardenOutcome' | 'descentPace' | 'passAndPlay' | 'practiceMode'>
): AuthoredChallenge | null => {
    const challenge = authoredChallenge(run.challengeId);
    if (!challenge || run.descentPace === 'fast' || run.passAndPlay || run.practiceMode) return null;
    return runFelledWarden(run) ? challenge : null;
};

/** The ids a save holds completed, in list order, an unknown or repeated id dropped. */
export const normalizeChallengesCompleted = (input: unknown): string[] => {
    const held = new Set(Array.isArray(input) ? input.filter(isAuthoredChallengeId) : []);
    return AUTHORED_CHALLENGES.filter((challenge) => held.has(challenge.id)).map((challenge) => challenge.id);
};

export const challengesCompleted = (save: Pick<SaveData, 'playerStats'>): string[] => normalizeChallengesCompleted(save.playerStats?.challengesCompleted);

export const isChallengeCompleted = (save: Pick<SaveData, 'playerStats'>, id: string): boolean => challengesCompleted(save).includes(id);

/** Every challenge completed: the list's own title (`cosmetics.ts`) reads this. */
export const allChallengesCompleted = (save: Pick<SaveData, 'playerStats'>): boolean => challengesCompleted(save).length === AUTHORED_CHALLENGES.length;

/** The run folded into the profile: its challenge marked completed once the Warden fell. A mark is never taken back. */
export const recordChallengeCompleted = (save: SaveData, run: RunState): SaveData => {
    const challenge = challengeCompletedBy(run);
    if (!challenge || isChallengeCompleted(save, challenge.id)) return save;
    return {
        ...save,
        playerStats: {
            ...(save.playerStats ?? { bestFloorNoPowers: 0, encorePairKeysLastRun: [] }),
            challengesCompleted: normalizeChallengesCompleted([...challengesCompleted(save), challenge.id])
        }
    };
};
