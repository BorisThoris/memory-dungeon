import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Skittish Cards: moves the two missed cards one step into a hidden neighbour on every miss.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'hazard.skittish_cards',
    node: {
        label: 'Skittish Cards',
        kind: 'hazard',
        role: 'moves_the_two_missed_cards_one_step_into_a_hidden_neighbour_on_every_miss',
        evidence: [
            'src/shared/skittish-cards-rules.ts',
            'src/shared/turn-mismatch-rules.ts',
            'src/renderer/copy/skittishCardsBeat.ts'
        ],
        reads: ['tileStates', 'flippedTileIds', 'pinnedTileIds', 'activeMutators', 'runSeed'],
        writes: ['tileStates', 'skittishFlinchesThisFloor'],
        enables: [],
        blocks: [],
        softlockGuards: ['hidden-cards-only', 'pinned-cards-never-move', 'never-with-own-partner'],
        tests: ['src/shared/skittish-cards-rules.test.ts', 'src/shared/test-hall-rooms.test.ts']
    },
    edges: [
        {
            source: 'core.board_turn_resolution',
            target: 'hazard.skittish_cards',
            kind: 'triggers',
            label: 'a miss makes the missed cards flinch'
        },
        {
            source: 'power.pin',
            target: 'hazard.skittish_cards',
            kind: 'counterplay',
            label: 'a pinned card never flinches'
        },
        {
            source: 'hazard.skittish_cards',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'every flinch is announced'
        }
    ],
    ledger: {
        counter: 'skittishFlinches',
        verdict: 'changed',
        generation: 261,
        present: ['resolveSkittishFlinch', 'skittish_hall'],
        gone: ['parasite_tithe'],
        note: 'Rules 127 census (2026-12-15): 0.037 x 0.09 at the rules-127 reseed, the forge relics measured (the census players never shop). Rules 126 census (2026-12-14): 0.037 x 0.08 at the rules-126 reseed, the harvest relics measured (the census players never shop). Rules 125 census (2026-12-12): 0.046 x 0.10 at the rules-125 reseed, the Knot and the Chain held back. Rules 124 census (2026-12-11): 0.042 x 0.09 with the stolen Sleeper\u2019s rule. Rules 123 census (2026-12-10): 0.042 x 0.10 with the Pendulum on the shelf. Rules 122 census (2026-12-10): 0.037 x 0.05 with the Sleepers\u2019 clean wake. Rules 121 census (2026-12-09, built as 121; the loom gate is now 123): 0.033 x 0.05 with the loom relics built and held back. Rules 120 census (2026-12-09): 0.033 x 0.07 with the workshop relics. Rules 119 census (2026-12-09): 0.037 x 0.08 with the kindling relics. Rules 118 census (2026-12-09): 0.037 x 0.12 with the second wayfinding relics. Rules 117 census (2026-12-08): 0.037 x 0.10 with the wayfinding relics. Rules 116 census (2026-11-30): 0.042 x 0.09 with one upgrade path. Rules 115 census (2026-11-30): 0.046 x 0.08 with the trait charges. Rules 114 census (2026-11-29): 0.046 x 0.11 with the relic pool seam. Rules 113 census (2026-11-29): 0.033 x 0.10 with the stop’s choices. Rules 111 census (2026-11-28): 0.042 x 0.08 with scarce gold. Rules 110 census (2026-11-28): 0.042 x 0.09 with the relic rework. Rules 109 census (2026-11-27): 0.025 x 0.05 with relics that decide the run. Rules 108 census (2026-11-09): 0.042 x 0.07 with the Turncoat retired. Rules 107 census (2026-10-30): 0.037 x 0.07 with the Colossus that reads the combo. Rules 106 census (2026-10-30): 0.042 x 0.11 with the combo that pays. Rules 105 census (2026-10-29): 0.029 x 0.07 with the crawl retired. Rules 103 census (2026-10-28): 0.037 x 0.06 with relics that awaken. Rules 102 census (2026-10-28): 0.037 x 0.07 with fusions. Rules 101 census (2026-10-28): 0.042 x 0.09 with the build that pays. Rules 99 census (2026-10-27): 0.046 x 0.10 with the Flurry. Rules 98 census (2026-10-27): 0.042 x 0.08 with rule floors grown by depth. Rules 97 census (2026-10-27): 0.042 x 0.11 with Sequences. Rules 96 census (2026-10-26): 0.033 x 0.07 with Triples. Rules 95 census (2026-10-26): 0.050 x 0.11 with Element pairs. Rules 94 census (2026-10-25): 0.037 x 0.08 with the match rules. Rules 93 census (2026-10-25): 0.037 x 0.10 on the forty-floor Descent. Rules 92 census (2026-10-25): 0.050 x 0.08 after the omens began to grow with the runs played. Rules 91 census (2026-10-25): 0.037 x 0.05 after the Hold release learned to burst. Rules 90 census (2026-10-24): 0.046 x 0.13 after each run took its own Gate. Rules 89 census (2026-10-24): 0.054 x 0.15 after the verb staircase. Rules 88 census (2026-10-24): 0.071 x 0.19 after the meteor-wall reseed. Rules 87 census (2026-10-23): 0.067 x 0.13 after the Dread-spends reseed. Rules 86 census (2026-10-22): 0.063 x 0.17 after the learned-rule reseed. Rules 85 census (2026-10-22): 0.063 x 0.12 after the Spiral reseed. Rules 84 census (2026-10-22): 0.071 x 0.21 after the Sleepers reseed. Rules 83 census (2026-10-22): 0.075 x 0.16 after the Reprise reseed. Rules 82 census (2026-10-22): 0.054 x 0.09 after the Cartographer reseed. Rules 81 census (2026-10-22): 0.050 x 0.11 after the Keeper reseed. Rules 80 census (2026-10-21): 0.063 x 0.13 after the Masks reseed. Rules 79 census (2026-10-21): 0.071 x 0.16 after the Carve reseed. Rules 78 census (2026-10-21): 0.075 x 0.15 after the complete Warden reseed. Rules 77 census (2026-10-21): 0.071 x 0.15 after the evolutions reseed. Rules 76 census (2026-10-21): 0.075 x 0.17 after the relic-slots reseed. Rules 75 census (2026-10-21): 0.050 x 0.09 after the boss-doors reseed. Rules 74 census (2026-10-21): 0.054 x 0.10 after the Layers-apart reseed. Rules 73 census (2026-10-21): 0.050 x 0.08 after the miss bank reseed. Rules 72 census (2026-10-20): 0.058 x 0.15 after the Layers reseed. Rules 71 census (2026-10-20): 0.058 x 0.10 after the Fold reseed. Rules 70 census (2026-10-20): 0.067 x 0.15 after the Wanderers reseed. Rules 69 census (2026-10-19): 0.063 x 0.17 after the Still Bell reseed. Rules 68 census (2026-10-18): 0.071 x 0.16 after the Miser\u2019s Purse reseed. Rules 67 census (2026-10-18): 0.079 x 0.17 after the reseed that brought the Storm Glass. Rules 66 census (2026-10-18): 0.058 x 0.14 after the reseed that brought the Curios. Rules 65 census (2026-10-15): 0.067 x 0.17 after the Wild-schedule reseed. Rules 64 census (2026-10-14): 0.063 x 0.12. Rules 63 census (2026-10-09): 0.067 x 0.13 after the fixed-element Colossus reseed. Rules 62 census (2026-10-07): 0.067 x 0.18 after the Colossus and odd-card reseed. Rules 57 census (2026-10-04): 0.058 x 0.13 after the rules-version reseed. Rules 55 census (2026-10-03): 0.063 x 0.15 after the elemental forge and deal reseed. Rules 54 census (2026-10-02): 0.063 x 0.13 after the elemental cast rules and deal reseed. Rules 51 census (2026-09-28): 0.054 x 0.11 with the starter bomb and rules-version reseed. Rules 50 census (2026-09-28): 0.063 x 0.13 after the seeded opening and rules-version reseed. Gen 263. Floor 11 carried distraction_channel, whose only effect with its HUD off (the default) was a flat four points off every match, under a hint about a channel hissing over the study window that nobody saw; and its encounter copy was the anchor floor’s, about a pair it never asked for. Skittish cards took the slot: on every miss, each of the two cards the miss showed trades places with one face-down neighbour. The clock is the player’s own misses, it moves exactly the facts the miss revealed, and only one step, so the damage is to where a card is rather than whether it is known. Pinned cards never move. Census 0.063 x 0.14 of floors: floor 11 of 12, on the floors where the reference player misses at all.'
    },
    census: { counters: ['skittishFlinches'] },
    hall: { rooms: ['skittish'] },
    codex: {
        mutator: {
            id: 'skittish_cards',
            title: tr.s('Skittish cards'),
            description:
                tr.s('The cards on this floor do not like being looked at. When you **miss**, each of the two cards you just saw **flinches one step** — up, down, left or right — into a face-down neighbour’s cell. A card you missed is still **next to where you saw it**: check beside it first. A clean floor never flinches, and a **pinned** card never moves.')
        }
    }
});
