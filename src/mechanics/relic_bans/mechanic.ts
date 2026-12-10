import { tr } from '../../shared/i18n';
import { defineMechanic } from '../define';

/**
 * Relic bans: relics the player banned in the Collection are never drawn for a stop's shelf (`relic-ban-rules.ts`).
 *
 * Written by `yarn new:mechanic inventory.relic_bans`: this file is the only place its graph node and edges, ledger entry,
 * census answer, hall rooms and Codex copy are written (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'inventory.relic_bans',
    node: {
        label: 'Relic bans',
        kind: 'inventory',
        role: 'relics_the_player_banned_are_never_drawn_for_a_stops_shelf',
        evidence: [
            'src/shared/relic-ban-rules.ts',
            'src/shared/run-store-rules.ts',
            'src/shared/run-creation-rules.ts',
            'src/shared/run-share-key.ts',
            'src/renderer/components/CollectionScreen.tsx'
        ],
        reads: ['runRulesVersion'],
        writes: ['relicBans'],
        enables: ['progression.store_stop'],
        blocks: [],
        softlockGuards: ['bans-keep-every-rarity-able-to-fill-the-shelf', 'bans-held-to-the-rules-at-run-start'],
        tests: ['src/shared/relic-ban-rules.test.ts', 'src/shared/test-hall-rooms.test.ts', 'src/shared/run-soak.test.ts']
    },
    edges: [
        { source: 'progression.run_setup', target: 'inventory.relic_bans', kind: 'grants', label: 'the profile’s ban list, held to the run’s rules, is stored on the run at its start' },
        { source: 'inventory.relic_bans', target: 'progression.store_stop', kind: 'modifies', label: 'a banned relic is left out of every shelf draw: the opening shelf, a reroll and the works-with swap' },
        { source: 'inventory.relic_bans', target: 'feedback.gameplay_hud', kind: 'displays', label: 'the Collection’s Relics section marks each banned relic and counts the list against its cap' }
    ],
    ledger: {
        verdict: 'changed',
        generation: 302,
        present: ['RELIC_BANS_FROM', 'RELIC_BAN_LIMIT', 'legalRelicBans', 'relicBanRefusal', 'stopShelfPool', 'encodeRelicBans', 'relicBans'],
        note: 'Rules 120 (2026-12-10): the ban list, for the competitor gap (Replicat bans up to 10 items). The player bans store relics in the Collection, up to a third of the relics the shelf can offer (ten at most; nine of 27 at rules 120), each rarity keeping three relics it can draw and one of its own; `createNewRun` holds the list to the run’s rules and stores it on the run, the shelf leaves it out of every draw, and the share key carries it. No rules bump: an empty list is no field and the draw is bit for bit what it was, checked by hashing every shelf, reroll and soak run on rules 54 to 120 before and after.'
    },
    census: {
        exemption: {
            generation: 302,
            reason: 'A ban list is a profile choice that acts only at the store, and the census players neither shop nor ban. The whole-run soak plays a banning player with a random legal list and holds every shelf free of its bans, and the three relic-bans rooms walk a stop and four rerolls at the Gate, in the deep and in Endless.'
        }
    },
    hall: { rooms: ['relic-bans', 'relic-bans-deep', 'relic-bans-endless'] },
    codex: {
        topic: {
            list: 'core',
            entry: {
                id: 'relic_bans',
                title: tr.s('Banned relics'),
                description: tr.s('In the Collection, ban relics you never want offered: a stop never puts a banned relic on its shelf. You can ban a third of the relics the shelf can offer, ten at most, and each rarity keeps enough to fill the shelf. The list is set when a run starts, and a shared seed carries it. Banning adds no power: the run stays on the record.')
            }
        }
    },
    soak: { invariants: ['a banned relic is never on a stop’s shelf'] }
});
