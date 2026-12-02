import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Realm Travel: three doors at every floor clear pick the next floor s realm and how hard it blows harder pays more gold.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'economy.realm_travel',
    node: {
        label: 'Realm Travel',
        kind: 'economy',
        role: 'three_doors_at_every_floor_clear_pick_the_next_floor_s_realm_and_how_hard_it_blows_harder_pays_more_gold',
        evidence: [
            'src/shared/realm-rules.ts',
            'src/shared/floor-clear-transition.ts',
            'src/shared/next-floor-transition-rules.ts',
            'src/renderer/components/RealmTravel.tsx'
        ],
        reads: ['realmId', 'realmSeverity', 'lastLevelResult', 'runSeed'],
        writes: ['realmDoors', 'nextRealm', 'realmSeverity', 'realmFloorsThisRun', 'gold'],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: ['the-realm-a-floor-ended-in-is-always-a-door', 'a-shared-table-takes-the-first-door'],
        tests: ['src/shared/realm-rules.test.ts', 'src/shared/run-soak.test.ts']
    },
    edges: [
        {
            source: 'economy.realm_travel',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'the travel doors at every floor clear'
        },
        {
            source: 'economy.realm_travel',
            target: 'board.realm_weather',
            kind: 'gates',
            label: 'the door walked through decides the next floor\'s weather and how soon it comes'
        },
        {
            source: 'economy.realm_travel',
            target: 'progression.dread',
            kind: 'enables',
            label: 'every wild or raging floor entered raises Dread for the rest of the run'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 265,
        present: ['rollRealmDoors', 'chooseRealmDoor', 'nextFloorRealmDoor', 'realmClearGold', 'REALM_SEVERITIES', 'CONFLUENCE_GOLD_MULTIPLIER', 'realmCarryoverAtClear', 'applyRealmChill', 'applyRealmSmokeToStudy'],
        note: 'Realm travel (2026-09-30), the Shape of Dreams paths the owner asked for. Every floor clear offers three doors - three realms, one calm, one wild, one raging - after the beat and after the store on a store floor. Calm weather comes a turn later and pays the base gold; raging comes a turn sooner, takes two cards a time, and pays half again at the clear. A run opens in a seeded calm realm. Consequences carry (2026-10-01): every fire that burnt out leaves smoke that cuts the next floor\u2019s study twelve per cent (up to three), a floor that froze four cards sends a chill that holds at least two complete pairs on the next, and a realm floor cleared clean by its own measure (no frostbite, no burnout, within par, two vines cut) attunes the player to that realm, a quarter more gold on its clears per level, up to three - so the route is a build. From the fourth floor about one clear in three turns its wild door into a confluence: two realms at once, their weather by turns, both answering the player, double gold. A shared table takes the first door without stopping. The scene, the snow, the embers and the combo\u2019s stamps follow the realm the floor is in, so the place is felt as well as played.'
    },
    census: {
        exemption: {
            generation: 265,
            reason: 'The doors open between floors and the census never walks the stairs through them. The whole-run soak takes a door at every clear and checks that the next floor is built in the realm it walked into and that the realm a floor ended in is always offered.'
        }
    },
    hall: { rooms: ['realm-travel', 'realm-confluence', 'realm-attunement', 'realm-depth', 'feat-confluence'] },
    codex: {
        topic: {
            list: 'pickup_and_board',
            entry: {
                id: 'realm_travel',
                title: tr.s('Travel'),
                description:
                    tr.s('The next arena is selected **randomly** when a floor clears. Floors continue on their own, except every third clear, which opens the stop. A shared seed repeats the same journey. A run opens somewhere calm. ') +
                    tr.s('A **Calm** arena pays normal clear gold, **Wild** pays a quarter more and **Raging** pays half again. Only raging arenas have a regular weather clock; the others react to your matches and misses. ') +
                    tr.s('From the fourth floor a wild arena can be a **confluence**: two realms at once. Both affect the floor and the clear pays **double**. Matching an omen settles the floor on its realm alone. ') +
                    tr.s('What you leave behind follows you. Every fire that **burnt out** leaves **smoke**: the next floor\u2019s study is 12% shorter for each, up to three. A floor that froze four cards or more sends a **chill**: two cards on the next floor start frozen. Clear a realm floor **clean** by that realm\u2019s measure - nothing frozen in the frost, no fire burnt out in the ember, within par in the tide or the storm, two vines cut in the grove - and you go deeper twice as fast. Every clear in a realm takes you a level **deeper** into it, and every other realm fades by one; there is no limit. Each level is a quarter more gold on that realm\u2019s clears up to three and a twentieth after, one more pair of the floor made of the realm\u2019s element (up to half the floor), and more resonance from it. But a deep realm bites: it strikes back at a miss on a **wild** floor from depth three, and even a **calm** one from depth six, and its raging weather reaches further. The arena HUD shows your current realm.')
            }
        }
    }
});
