import { defineMechanic } from '../define';

/**
 * Inscription: bought trait mark on a remembered pair.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'power.inscribe',
    node: {
        label: 'Inscription',
        kind: 'power',
        role: 'bought_trait_mark_on_a_remembered_pair',
        evidence: [
            'src/shared/trait-charge-rules.ts',
            'src/shared/gameplay-core.ts',
            'src/renderer/components/runShellToolCatalog.ts'
        ],
        reads: [
            'inscribeCharges',
            'sightedTileIds',
            'tileTraitKind',
            'tileStates',
            'pairKeys',
            'runStatus'
        ],
        writes: ['inscribeCharges', 'tileTraitKind', 'gameplayCommands', 'gameplayEvents'],
        enables: ['trait.echo', 'trait.conduit', 'trait.stasis'],
        blocks: [],
        softlockGuards: [],
        tests: [
            'src/shared/trait-charge-rules.test.ts',
            'src/shared/test-hall-rooms.test.ts',
            'src/shared/run-soak.test.ts'
        ]
    },
    edges: [
        {
            source: 'progression.store_stop',
            target: 'power.inscribe',
            kind: 'grants',
            label: 'inscriptions are bought'
        },
        {
            source: 'power.inscribe',
            target: 'trait.conduit',
            kind: 'modifies',
            label: 'writes a trait onto a pair the player has seen both cards of'
        },
        {
            source: 'power.inscribe',
            target: 'feedback.gameplay_hud',
            kind: 'displays',
            label: 'inscription tool, its trait picker and the new mark on the pair'
        }
    ],
    ledger: {
        verdict: 'changed',
        generation: 294,
        present: ['INSCRIBE_TRAITS', 'inscribeBlocked', 'applyInscribe', 'recordSighting', 'sightedTileIds', 'inscribeCharges'],
        note: 'Rules 115 (2026-11-30, ST-5): an Inscription writes Echo, Conduit or Stasis onto a plain face-down pair both of whose cards the player turned this floor (a flip or a peek; the study does not count), and the pair then plays by that trait and feeds the relics that read it. Heavy is left out: it only adds a life at risk, which the Lead Apron merely refunds. The soak holds every inscription to a seen pair and a trait it may write.'
    },
    census: {
        exemption: {
            generation: 294,
            reason: 'Inscriptions are only bought at the store and ask for pairs the player has turned, which the census players never track. The whole-run soak buys and spends them and requires both, and the inscribe and inscribe-unseen rooms walk the mark and its refusals.'
        }
    },
    hall: { rooms: ['inscribe', 'inscribe-unseen', 'stop-trait-charges'] },
    codex: { see: [{ list: 'core', topic: 'store' }] }
});
