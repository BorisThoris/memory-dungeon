import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * The Sway: pairs matched of an off realm suit carried with the combo tip the floor into that suit realm.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.realm_sway',
    node: {
        label: 'The Sway',
        kind: 'board',
        role: 'pairs_matched_of_an_off_realm_suit_carried_with_the_combo_tip_the_floor_into_that_suit_realm',
        evidence: [
            'src/shared/realm-sway-rules.ts',
            'src/shared/realm-weather-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/renderer/components/TileBoardParticles.tsx'
        ],
        reads: ['tileStates', 'realmId', 'realmSway', 'realmTipsThisFloor'],
        writes: [
            'realmId',
            'realmSway',
            'realmTipsThisFloor',
            'realmReactionsThisFloor',
            'realmReactionsThisRun',
            'lastRealmEvent'
        ],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: ['changes-the-realm-only-never-the-cards', 'once-a-floor'],
        tests: [
            'src/shared/realm-sway-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'core.board_turn_resolution',
            target: 'board.realm_sway',
            kind: 'triggers',
            label: 'every match leans the world toward its suit\'s realm, a miss wipes the lean'
        },
        {
            source: 'board.realm_sway',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the realm chip counts the lean and the leaning suit\'s backs take on the coming realm'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 266,
        present: ['swayAfterTurn', 'swayTip', 'leadingSway', 'REALM_SWAY_TIP', 'SUIT_REALM', 'realmTipsThisFloor'],
        note: 'The sway (2026-10-01): the owner asked for the cards to change the world, not only the world the cards. Each suit belongs to a realm (ember to the Cinder Deep, tide to the Drowned Vault, moss to the Overgrown Crypt, bone to the Frozen Reach). Every pair matched of a suit whose realm the floor is not in, pops included, leans the world toward it; the lean carries between floors with the combo and a miss wipes it. At five pairs of one suit the floor tips into that realm with the omen\u2019s reaction, keeping its severity, at most once a floor; unlike an omen it clears nothing and pays nothing. Measured before it was built: a per-floor count tipped 15% of floors at 82% of the way through, too late to matter; carried with the combo, at five, careful play tipped 21% of realm floors, average 7%, sloppy none, around turn three. The storm has no suit: a floor can be tipped out of it, never into it. The realm chip counts the lean and the leaning suit\u2019s backs take on the coming realm.'
    },
    census: {
        exemption: {
            generation: 266,
            reason: 'The sway lives on realm floors and the census builds realm-free floors to measure the pair curve. The whole-run soak counts tips across its runs and requires one to happen, and the sway room in the test hall walks a tip, a lean from nothing and a miss wiping it.'
        }
    },
    hall: { rooms: ['realm-sway'] },
    codex: {
        topic: {
            list: 'pickup_and_board',
            entry: {
                id: 'realm_sway',
                title: tr.s('The sway'),
                description:
                    tr.s('Your matches lean the world. Every suit belongs to a realm - **ember** to the Cinder Deep, **tide** to the Drowned Vault, **moss** to the Overgrown Crypt, **bone** to the Frozen Reach - and every pair you match of a suit whose realm you are not in, pops included, leans the floor toward it. The lean comes with you down the stairs like your combo, and like your combo a miss wipes it. At **five pairs** of one suit the floor **tips** into that realm: a named reaction (frost meeting ember is a **Thaw**), at the same severity, once a floor. A tip clears nothing and pays nothing - what the old weather left stays. The realm chip counts the lean, and the backs of the leaning suit take on the realm that is coming. The Thunder Spire has no suit: you can lean your way out of a storm, never into one.')
            }
        }
    }
});
