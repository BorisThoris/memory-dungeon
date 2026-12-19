/**
 * Which save fields need a migration when they change, and what happens to a field this build
 * cannot read. Not a migration routine: nothing calls it at load. The save tests hold the schema
 * to it and `yarn audit:save-field-policy` holds every `SaveData` field to a row here.
 *
 * It began life as `dungeon-save-migration.ts`; the dungeon layer is gone (Gen 176) and the
 * table stayed, because it was never about the dungeon.
 */
export type SaveFieldPolicyScope = 'persisted_save' | 'run_local_recoverable';

export interface SaveFieldPolicy {
    field: string;
    scope: SaveFieldPolicyScope;
    owner: 'SaveData' | 'RunSummary' | 'PlayerStatsPersisted' | 'Settings' | 'RunState' | 'BoardState';
    migrationRequiredWhenChanged: boolean;
    recoveryPolicy: string;
}

export const SAVE_FIELD_POLICY_VERSION = 'save-224-v20';

const SAVE_FIELD_POLICIES: readonly SaveFieldPolicy[] = [
    {
        field: 'runHistory',
        scope: 'persisted_save',
        owner: 'SaveData',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'Entries this build cannot read are dropped and the rest of the save loads; a missing history reads as an empty one.'
    },
    {
        field: 'runHistory.shareKey',
        scope: 'persisted_save',
        owner: 'SaveData',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'Keys carry their own md1 prefix, so a later key shape is refused rather than misread; a refused key reads as no key.'
    },
    {
        field: 'runHistory.matchesFound',
        scope: 'persisted_save',
        owner: 'SaveData',
        migrationRequiredWhenChanged: false,
        recoveryPolicy:
            'Turns that matched in the run, for the Profile match rate over time. Absent on rows from before 2026-12-13 and on an unreadable value; that row then has no match rate, never a zero.'
    },
    {
        field: 'runHistory.mismatches',
        scope: 'persisted_save',
        owner: 'SaveData',
        migrationRequiredWhenChanged: false,
        recoveryPolicy:
            'Turns that missed in the run, read with runHistory.matchesFound. Absent on older rows and on an unreadable value; that row then has no match rate.'
    },
    {
        field: 'lastRunSummary.runSeed',
        scope: 'persisted_save',
        owner: 'RunSummary',
        migrationRequiredWhenChanged: true,
        recoveryPolicy: 'Seeded summaries are preserved for current and older schema versions.'
    },
    {
        field: 'lastRunSummary.runRulesVersion',
        scope: 'persisted_save',
        owner: 'RunSummary',
        migrationRequiredWhenChanged: true,
        recoveryPolicy: 'Rules-version summaries are preserved for current and older schema versions.'
    },
    {
        field: 'lastRunSummary.runEndReason',
        scope: 'persisted_save',
        owner: 'RunSummary',
        migrationRequiredWhenChanged: false,
        recoveryPolicy:
            'How the run ended (turn ceiling, quit, contract, or a shared game\'s last floor). Absent on summaries from before Gen 183 and read as unknown; nothing is inferred from the older lives count.'
    },
    {
        field: 'lastRunSummary.gameMode',
        scope: 'persisted_save',
        owner: 'RunSummary',
        migrationRequiredWhenChanged: true,
        recoveryPolicy: 'Game mode is retained for summary display; future schema summaries are abandoned.'
    },
    {
        field: 'playerStats.encorePairKeysLastRun',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy: 'Invalid or missing encore history resets to an empty local history.'
    },
    {
        field: 'playerStats.dailyStreakGraceAvailable',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'A missing or invalid grace flag reads as available, so an older save is forgiven its next missed day rather than punished for having no record of one.'
    },
    {
        field: 'playerStats.runsFinished',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'A profile without the counter seeds it from its run history, capped at the history limit - a floor on how many runs it has finished, never the count, because the history holds twenty. An unreadable value reads as that same floor rather than as zero, and the counter only ever climbs.'
    },
    {
        field: 'playerStats.descent',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'A profile from before save schema 10 has no Descent record and reads as none walked yet; an unknown act or Dread tier reads as none, and the counts as whole numbers. The record only ever grows.'
    },
    {
        field: 'playerStats.sharpFloors',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy: 'A missing or invalid Sharp-floor count reads as zero; the chain quest starts over rather than the save being refused.'
    },
    {
        field: 'playerStats.feverFloors',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy: 'A missing or invalid Fever-floor count reads as zero.'
    },
    {
        field: 'playerStats.replayRecord',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'A profile without the record reads as no run ended yet; a damaged entry is dropped, a damaged total reads as what the kept history shows, and the history keeps the last fifty ends.'
    },
    {
        field: 'playerStats.dailySeed',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'A profile without the record reads as no day played. A day whose date is not a real UTC calendar day, or whose rules version is missing, is dropped; one entry per day, the last sixty days kept, and the days-played total never reads below the days kept. A day spent on its first start stays spent, so a damaged entry can give an attempt back but never takes one away twice.'
    },
    {
        field: 'playerStats.startingKitsCleared',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'A profile without the list reads as no kit cleared a floor yet (runs before it are not reconstructed). A kit this build does not ship, or a repeat, is dropped; the list only ever grows, so a damaged entry can cost a kit already counted but never adds one.'
    },
    {
        field: 'playerStats.playtestRuns',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'A profile without the list reads as no recorded run (older runs are not reconstructed); a damaged run, relic or trigger row is dropped, and the list keeps the last thirty runs. A run\'s self-guided playtest answers are kept when present; a damaged answer row is dropped and the rest of the run kept, a rating half outside 1 to 5 reads as not given, and a rating with neither half is dropped. A run still owing its run-end questions (answersPending) keeps the mark until they are answered or skipped; a damaged mark reads as not owed.'
    },
    {
        field: 'playerStats.playtestMode',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'A profile without the flag, or with a damaged one, is not in the self-guided playtest; the tester turns it back on by opening the build with ?playtest=1.'
    },
    {
        field: 'playerStats.playtestPredictions',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'A profile without the list has made no R4 prediction yet; an entry for a relic this build does not know, a second entry for the same relic or a damaged entry is dropped, text is cut to a sentence or two, and the list keeps the last forty-eight.'
    },
    {
        field: 'settings.cameraViewportModePreference',
        scope: 'persisted_save',
        owner: 'Settings',
        migrationRequiredWhenChanged: true,
        recoveryPolicy: 'Invalid viewport preferences fall back to the default auto mode.'
    },
    {
        field: 'settings.pairProximityHintsEnabled',
        scope: 'persisted_save',
        owner: 'Settings',
        migrationRequiredWhenChanged: true,
        recoveryPolicy: 'Invalid proximity hint toggles fall back to the default enabled state.'
    },
    {
        field: 'settings.dailyMusicEnabled',
        scope: 'persisted_save',
        owner: 'Settings',
        migrationRequiredWhenChanged: true,
        recoveryPolicy: "A missing or invalid daily music toggle falls back to the day's music on."
    },
    {
        field: 'settings.seenCardMarksEnabled',
        scope: 'persisted_save',
        owner: 'Settings',
        migrationRequiredWhenChanged: true,
        recoveryPolicy: 'A missing or invalid seen-card mark toggle falls back to off, the unassisted default.'
    },
    {
        field: 'settings.pixelArt',
        scope: 'persisted_save',
        owner: 'Settings',
        migrationRequiredWhenChanged: true,
        recoveryPolicy: 'A missing or invalid pixel art toggle falls back to off, the painted look.'
    },
    {
        field: 'relicBans',
        scope: 'persisted_save',
        owner: 'SaveData',
        migrationRequiredWhenChanged: true,
        recoveryPolicy: 'An id this build does not know and a repeat are dropped; a missing or empty list reads as nothing banned. The rules hold the rest of the list to the cap and the rarities as each run starts.'
    },
    {
        field: 'equippedCosmetics',
        scope: 'persisted_save',
        owner: 'SaveData',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'Optional; a missing field reads as no pick. Unknown ids, ids in the wrong slot and ids the save no longer owns are dropped, and the slot shows its newest earned cosmetic.'
    },
    {
        field: 'playerStats.kitMarks',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'Kit marks (kit-marks-rules.ts): a profile without them reads as no start marked (runs before them are not reconstructed). A start this build does not ship, or a Depth that is not a whole number from 0 to the ladder\'s last, is dropped; a mark only ever rises, so a damaged entry can cost a mark but never adds one.'
    },
    {
        field: 'playerStats.weeklyTrial',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'The weekly trial (daily-seed.ts), the daily record\'s shape with an ISO week key (YYYYWww) for the day. A profile without it reads as no week played. A week key that is not a real ISO week, or a missing rules version, is dropped; one entry per week, the last sixty kept, the weeks-played total never below the weeks kept. A week spent on its first start stays spent.'
    },
    {
        field: 'playerStats.challengesCompleted',
        scope: 'persisted_save',
        owner: 'PlayerStatsPersisted',
        migrationRequiredWhenChanged: true,
        recoveryPolicy:
            'Authored challenges completed (authored-challenges.ts). A profile without the list reads as none completed. An id this build does not list, or a repeat, is dropped; the list only grows, so a damaged entry can cost a mark but never adds one. A title it names is derived from it, never stored apart.'
    }
];

export const getSaveFieldPolicies = (): readonly SaveFieldPolicy[] =>
    SAVE_FIELD_POLICIES;

export const shouldSaveFieldRequireMigration = (field: string): boolean =>
    SAVE_FIELD_POLICIES.some(
        (policy) => policy.field === field && policy.migrationRequiredWhenChanged
    );
