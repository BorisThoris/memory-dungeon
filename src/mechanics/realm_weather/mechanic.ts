import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Realm Weather: the floor s realm changes the board on a clock the player winds and answers their turns.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'board.realm_weather',
    node: {
        label: 'Realm Weather',
        kind: 'board',
        role: 'the_floor_s_realm_changes_the_board_on_a_clock_the_player_winds_and_answers_their_turns',
        evidence: [
            'src/shared/realm-weather-rules.ts',
            'src/shared/board-turn-transition.ts',
            'src/shared/turn-mismatch-rules.ts',
            'src/renderer/components/RealmTileMarks.tsx',
            'src/renderer/components/screenCallouts.ts'
        ],
        reads: ['tileStates', 'realmId', 'realmSeverity', 'turnsThisFloor', 'pinnedTileIds', 'runSeed'],
        writes: [
            'realmWeatherThisFloor',
            'realmDousedThisFloor',
            'realmBurnoutsThisFloor',
            'realmVinesCutThisFloor',
            'realmFrozenThisFloor',
            'realmBacklashesThisFloor',
            'realmLitTileIds',
            'lastRealmEvent'
        ],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: [
            'a-turnable-pair-always-remains',
            'pinned-cards-never-move',
            'hidden-cards-only',
            'fires-capped-at-four',
            'bombs-run-the-guard-too'
        ],
        tests: [
            'src/shared/realm-weather-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'board.realm_weather',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the realm chip and its clock, the marks on the cards and the weather stamps'
        },
        {
            source: 'board.element_alchemy',
            target: 'board.realm_weather',
            kind: 'modifies',
            label: 'a card is untouched by its own element and by the one it puts out: frostbite, backlashes and weather pass it by'
        },
        {
            source: 'board.element_groups',
            target: 'board.realm_weather',
            kind: 'modifies',
            label: 'fire burns vines and ice, water douses fires, frost and grove hold cards'
        },
        {
            source: 'board.element_resonance',
            target: 'board.realm_weather',
            kind: 'modifies',
            label: 'a blaze burns every vine, a thaw frees all ice and snow, a freeze-over holds the weather, the backlash and the fuses still'
        },
        {
            source: 'board.realm_sway',
            target: 'board.realm_weather',
            kind: 'modifies',
            label: 'at five pairs of one suit the floor tips into that suit\'s realm'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 265,
        present: ['resolveRealmTurn', 'releaseRealmHoldsIfStuck', 'isTileFlipBlocked', 'WILDFIRE_FUSE', 'FROSTBITE_TURNS', 'isRealmPeak', 'BLOOM_CUT_GOLD', 'resolveRealmBacklash', 'SCALD_FUSE'],
        note: 'Realms (2026-09-30). The owner asked for environments to be a prominent factor that changes how a floor plays, not how it looks. Every floor is in one of five realms, and each has weather on a clock the player winds: a blizzard slides a row with the wind and snows the backs over (the suit is the one thing a back tells you, and the snow takes it), wildfire lights a card on a three-turn fuse that burns a gold and spreads if it runs out, the tide runs a column down a step, lightning swaps two cards and leaves them lit, vines hold cards so they cannot be turned. The realm also answers the player: a miss in the frost freezes both cards for two turns, a match beside vines cuts them for gold, a burning card matched in time is doused for gold. A guard after every turn and every bomb frees the ice and the vines if they would leave no pair that can be turned. Every third weather of a floor is the realm\u2019s peak (2026-10-01): a whiteout snows over every back, a firestorm spreads every fire at once, a spring tide runs two columns, a thunderclap lights a whole row (the one peak that pays in sight), and the grove blooms, each bloom worth three gold to cut. A raging realm strikes back at a miss (2026-10-01): the ember scalds both cards on a two-turn fuse, the tide drags each a cell down its column, the storm throws each across the board unlit, the grove snares both in vines. No census row: the census builds realm-free floors to measure the pair curve; the soak requires every answer and a peak to happen and checks the guard on every action.'
    },
    census: {
        exemption: {
            generation: 265,
            reason: 'The census builds each floor fresh with no realm, because it measures the pair curve and the par it is judged against. The whole-run soak plays every realm through its doors, requires weather, frostbite, a raging backlash, a doused fire and a cut vine to happen, and checks after every action that a turnable pair remains; a test hall room walks each realm.'
        }
    },
    hall: { rooms: [
        'realm-frostbite',
        'realm-frost-cohort',
        'realm-blizzard',
        'realm-current',
        'realm-lightning',
        'realm-whiteout',
        'realm-thunderclap',
        'realm-undertow',
        'realm-static',
        'storm-glass',
        'still-bell',
        'realm-wildfire',
        'realm-burnout',
        'realm-vines',
        'realm-overgrowth',
        'realm-bloom',
        'realm-confluence',
        'realm-smoke',
        'realm-chill',
        'realm-scald',
        'realm-snare',
        'realm-sway',
        'element-kin',
        'element-neutralize',
        'element-thaw',
        'element-freezeover',
        'realm-depth',
        'feat-realm-peak',
        'feat-confluence'
    ] },
    codex: {
        topic: {
            list: 'pickup_and_board',
            entry: {
                id: 'realms',
                title: tr.s('Realms and their weather'),
                description:
                    tr.s('Every floor is in a **realm**. On a calm or wild floor the realm is the place - its look, its sound, which element reaches furthest - and everything that happens to the board comes from your matches (see **The elements**). On a **raging** floor the realm also plays the board with you: its weather comes on a clock you wind yourself - every few turns, match or miss - and the chip at the top says how many turns are left. ') +
                    tr.s('**The Frozen Reach**: a miss can freeze the cards it showed for two turns (three when raging), and the ice never holds a lone card: each frozen card takes its partner with it, at least two whole pairs freeze together, and another pair is always left free. A fire card never freezes, and a frost card drinks the cold instead. A frozen card cannot be turned; a **blizzard** slides one row of face-down cards with the wind and snows their backs over, so their suits cannot be read until you turn them. ') +
                    tr.s('**The Cinder Deep**: **wildfire** lights a card on a three-turn fuse. Match it and its partner in time and the fire is **doused** for two gold; let the fuse run out and it burns a gold and spreads to a neighbour. ') +
                    tr.s('**The Drowned Vault**: the **current** runs one column of face-down cards down a step, the bottom card to the top, and sweeps across the room. ') +
                    tr.s('**The Thunder Spire**: **lightning** swaps two face-down cards and leaves both lit until your next flip - what it shows you is where they landed. ') +
                    tr.s('**The Overgrown Crypt**: **vines** creep over a card and hold it so it cannot be turned; a match beside vines cuts them, a gold for every vine. ') +
                    tr.s('Every third weather of a raging floor is the realm\u2019s **peak**: a **Whiteout** snows over every back on the board; a **Firestorm** lights a fire and spreads every fire at once; a **Spring Tide** runs two columns; a **Thunderclap** lights a whole row until your next flip and moves nothing; a **Bloom** flowers the vines, and a bloom you cut pays three gold. The chip at the top names the peak when it is next. ') +
                    tr.s('A **Raging** realm strikes back at a miss, on the two cards you just saw: the Cinder Deep **scalds** them, both burning on a two-turn fuse; the Drowned Vault\u2019s **undertow** drags each a cell down its column; the Thunder Spire\u2019s **static** throws each across the board, unlit; the Overgrown Crypt **snares** both in vines. ') +
                    tr.s('Matching beside frozen cards shatters their ice. However the weather falls, a floor always keeps a pair you can turn: if the ice and the vines would leave none, they give way.')
            }
        }
    }
});
