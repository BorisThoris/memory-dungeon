import { defineMechanic } from '../define';

/**
 * Gameplay HUD Feedback: readability gate.
 *
 * Moved out of the legacy registries by `yarn mechanics:migrate`: this file is now the only place
 * its graph node and edges, ledger entry, census answer, hall rooms and Codex copy are written
 * (docs/internal-wiki/MECHANIC_BLOCKS.md). The rules stay in src/shared.
 */
export default defineMechanic({
    id: 'feedback.gameplay_hud',
    node: {
        label: 'Gameplay HUD Feedback',
        kind: 'feedback',
        role: 'readability_gate',
        evidence: [
            'src/renderer/components/RunShell.tsx',
            'src/renderer/components/gameScreenFeedback.ts',
            'src/renderer/copy/magpieBeat.ts',
            'src/renderer/copy/restlessFloorBeat.ts',
            'src/renderer/hooks/useHudPoliteLiveAnnouncement.ts'
        ],
        reads: [
            'interactionTags',
            'peekCharges',
            'triesDelta',
            'lastLevelResult',
            'feedbackLines',
            'totalScore',
            'currentLevelScore',
            'sessionStats',
            'achievementProgress',
            'nextFloor',
            'magpieTheftsThisFloor',
            'restlessDriftsThisFloor',
            'skittishFlinchesThisFloor',
            'lanternLitTileIds',
            'lanternLightsThisFloor',
            'lookingGlassTurnsThisFloor',
            'anchorClaimsThisFloor',
            'heatPerkTurnsThisFloor',
            'zone',
            'zonesThisRun',
            'zonePairsThisRun',
            'lastZone',
            'realmWeatherThisFloor',
            'realmDousedThisFloor',
            'realmBurnoutsThisFloor',
            'realmVinesCutThisFloor',
            'realmFrozenThisFloor',
            'realmBacklashesThisFloor',
            'realmSway',
            'realmTipsThisFloor',
            'elementCastsThisFloor',
            'elementEmpoweredThisFloor',
            'elementNeutralizedThisFloor',
            'elementResonance',
            'elementStreak',
            'elementReactionsThisFloor',
            'realmStillTurns',
            'realmLitTileIds',
            'lastRealmEvent',
            'realmReactionsThisFloor',
            'realmReactionsThisRun',
            'realmDoors',
            'nextRealm',
            'realmFloorsThisRun',
            'voidSpewsThisFloor',
            'colossusHitsThisFloor',
            'colossusSplitsThisFloor',
            'colossiFelledThisRun',
            'lastColossusEvent',
            'turncoatTurnsThisFloor',
            'hourglassesCaughtThisRun',
            'hourglassesSpentThisFloor',
            'lastHourglassEvent'
        ],
        writes: ['feedbackLines'],
        enables: ['objective.floor_clear'],
        blocks: [],
        softlockGuards: ['player-visible-state'],
        tests: [
            'src/renderer/components/RunShell.test.tsx',
            'src/renderer/components/GameScreen.test.tsx',
            'src/renderer/hooks/useHudPoliteLiveAnnouncement.test.ts'
        ]
    },
    edges: [],
    ledger: {
        verdict: 'changed',
        generation: 261,
        present: ['FloorResident', 'resident-conversation', 'resident-reply'],
        gone: ['guard cache', 'patrol path'],
        note: 'Twenty-one branches of the in-run feedback rail watched for announcements the game cannot produce - guard caches, patrol paths, shop gold. Removed, and gated so no branch can outlive its announcement. Gen 212 then checked the rail the other way, laying the HUD out around the seven-digit score a sixty-floor run really carries rather than the three digits floor one produces. Gen 261 brought the entry up to the chrome that shipped after it, because the rail was the most-changed surface in the game and this note stopped forty-nine generations short: the chain HUD overlapped at 1.1 (Gen 239), the chain rail was drawn over the floor-clear beat at the same scale (Gen 240, 257 - the box never contained its own read), and the dock declared a toolbar it had wired none of (Gen 258). All three were painted-versus-layout px, all three are now measured by the fit contract and gate:controller at every scale the slider offers.'
    },
    census: {
        exemption: {
            generation: 217,
            reason: 'A projection of the run rather than an event in it. Its coverage gate is the HUD reach test, which holds every feedback branch to an announcement the game can actually produce.'
        }
    },
    hall: { rooms: ['resident-greeting', 'combo-pays', 'chain-earns-miss'] },
    codex: { none: 'The HUD is how every other mechanic is shown; each of those has its own Codex entry, and the HUD itself has none.' }
});
