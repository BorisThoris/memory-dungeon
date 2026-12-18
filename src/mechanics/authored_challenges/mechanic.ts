import { defineMechanic } from '../define';

/**
 * Authored challenges: ten hand-made setups on a fresh seed, completed by felling the Warden (`authored-challenges.ts`).
 *
 * Written by `yarn new:mechanic progression.authored_challenges`: this file is the only place its graph node and edges, ledger
 * entry, census answer, hall rooms and Codex copy are written (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'progression.authored_challenges',
    node: {
        label: 'Authored challenges',
        kind: 'progression',
        role: 'a_fixed_list_of_hand_made_setups_completed_by_felling_the_warden_a_title_at_most_never_a_power',
        evidence: [
            'src/shared/authored-challenges.ts',
            'src/shared/cosmetics.ts',
            'src/renderer/store/runStartState.ts',
            'src/renderer/store/runResolutionController.ts',
            'src/renderer/components/ChooseYourPathScreen.tsx'
        ],
        reads: ['challengeId', 'wardenOutcome', 'endless', 'challengesCompleted'],
        writes: ['challengesCompleted'],
        enables: [],
        blocks: [],
        softlockGuards: ['every-challenge-won-by-the-ten-percent-player', 'a-completed-mark-is-never-taken-back'],
        tests: ['src/shared/authored-challenges.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        { source: 'hazard.warden', target: 'progression.authored_challenges', kind: 'triggers', label: 'the Warden felled under a challenge completes it' },
        { source: 'progression.authored_challenges', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the list with each completed mark, the challenge in the run details, and the completion on the results' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 308,
        present: ['AUTHORED_CHALLENGES', 'challengeCompletedBy', 'recordChallengeCompleted', 'normalizeChallengesCompleted', 'earnedByChallenge', 'challengesCompleted'],
        note: 'Balatro\'s challenge list (`docs/product/SEEDED_TRIALS_2026-12-18.md`): ten setups from the vows, Wild, the kits and Depths 2-4, each on a fresh seed, completed by felling the Warden; three name a title (Vowbound, Lightless, Trialmaster for all). Kept as `playerStats.challengesCompleted` (save policy v20). Checked by unit tests, the `authored-challenges` hall room and `yarn sim:trials` (every challenge won by the 10% player).'
    },
    census: {
        exemption: {
            generation: 308,
            reason: 'A challenge is a setup chosen before the first floor and a mark written when the run ends; every rule it plays is an existing one the census already counts. The unit tests, the sim and the hall room hold it.'
        }
    },
    hall: { rooms: ['authored-challenges'] },
    codex: { none: 'The Challenges sheet states every challenge, its setup and its reward where it is chosen, and each setup piece has its own Codex topic already.' }
});
