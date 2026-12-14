import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * The Flurry: past the gate the study is a grab two cards of a pair tapped while the faces are up are claimed at once and two that are not end the study.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.flurry',
    node: {
        label: 'The Flurry',
        kind: 'board',
        role: 'past_the_gate_the_study_is_a_grab_two_cards_of_a_pair_tapped_while_the_faces_are_up_are_claimed_at_once_and_two_that_are_not_end_the_study',
        evidence: [
            'src/shared/flurry-rules.ts',
            'src/renderer/store/useAppStore.ts',
            'src/renderer/components/GameScreen.tsx'
        ],
        reads: ['tileStates'],
        writes: ['tileStates'],
        enables: [],
        blocks: [],
        softlockGuards: ['a-wrong-tap-never-costs-a-miss', 'half-the-floor-is-left-to-memory'],
        tests: [
            'src/shared/flurry-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'board.flurry',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the crown tells the Flurry through the study and counts the pairs grabbed'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 293,
        present: ['flurryPress', 'canFlurryGrab', 'isFlurryFloor', 'returnFlurryHeld', 'FLURRY_KEEPS_SHARE', 'studyWithFlurry'],
        counter: 'deep.flurryGrabs',
        note: 'Rules 126 census (2026-12-14): 0.371 x 0.37 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 117 census (2026-12-08): 0.359 x 0.36 with the wayfinding relics. Rules 116 census (2026-11-30): 0.379 x 0.38 with one upgrade path. Rules 115 census (2026-11-30): 0.366 x 0.37 with the trait charges. Rules 114 census (2026-11-29): 0.375 x 0.38 with the relic pool seam. Rules 112 census (2026-11-29): 0.368 x 0.37 with the streak relics. Rules 110 census (2026-11-28): 0.373 x 0.37 with the relic rework. Rules 107 census (2026-10-30): 0.370 with the Colossus that reads the combo. Rules 103 census (2026-10-28): 0.375 with relics that awaken. Rules 101 census (2026-10-28): 0.377 with the build that pays. Rules 100 census (2026-10-28): 0.382 with the stop and relics that grow. Rules 99 census (2026-10-27): 0.380 with the Flurry. Rules 99 (2026-10-27): the Flurry - past the Gate the study is a grab: two cards of a pair tapped while the faces are up are claimed at once through the floor’s turn, two that are not end the study with no miss, and it stops when half the floor’s pairs are gone. The first rule since 90 that changes what the hands do rather than what is dealt; the owner said rules 98 was still samey. Warden reach at 15% misses 72/100 (69 before), at 10% 98.'
    },
    census: { deepCounters: ['deep.flurryGrabs'] },
    hall: { rooms: ['flurry-study', 'frenzy-dial-lives', 'frenzy-dial-every-grab'] },
    codex: {
        topic: {
            list: 'scoring',
            entry: {
                id: 'sys_flurry',
                title: tr.s('The Flurry'),
                description:
                    tr.s('Past the Gate the study is a **Flurry**. While the faces are up and the clock runs, tap both cards of a pair and they are yours at once - matched, scored, the chain climbing - and the study goes on. Tap two that are not a pair and the study ends there: the faces go down, no miss is charged, and the floor is memory again. Every pair you grab is one you need not remember, and a wrong tap throws away the study you were using to remember the rest. A Flurry stops when half the floor’s pairs are gone; a three, a boss floor and the Spiral keep their quiet study.')
            }
        }
    }
});
