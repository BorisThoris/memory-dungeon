import { describe, expect, it } from 'vitest';
import type { RunSummary, SaveData } from '../../shared/contracts';
import { createDefaultSaveData, normalizeSaveData } from '../../shared/save-data';
import { createMemoryHelpNoteSeenPatch } from '../store/savePreferenceSurfaceState';
import { MEMORY_HELP_EARLY_FLOOR, lastRunEndedEarly, memoryHelpNoteDue, playtestWelcomeAskedThisBoot } from './memoryHelpNote';
import { MEMORY_HELP_NOTE_COPY } from '../copy/memoryHelpNoteCopy';

const summary = (patch: Partial<RunSummary>): RunSummary => ({
    totalScore: 120,
    bestScore: 120,
    levelsCleared: 2,
    highestLevel: 3,
    achievementsEnabled: true,
    unlockedAchievements: [],
    bestStreak: 2,
    perfectClears: 0,
    runEndReason: 'miss_budget',
    ...patch
});

const returning = (patch: Partial<SaveData> = {}): SaveData => ({ ...createDefaultSaveData(), onboardingDismissed: true, ...patch });
const marksOff = { seenCardMarksEnabled: false };

describe('memoryHelpNoteDue: when the menu names the helps for a weaker memory', () => {
    it('is owed to a new player at first launch', () => {
        expect(memoryHelpNoteDue({ save: createDefaultSaveData(), settings: marksOff, otherNoteShowing: false })).toBe(true);
    });

    it('waits while another first-boot note is up, then takes its turn', () => {
        const save = createDefaultSaveData();
        expect(memoryHelpNoteDue({ save, settings: marksOff, otherNoteShowing: true })).toBe(false);
        expect(memoryHelpNoteDue({ save, settings: marksOff, otherNoteShowing: false })).toBe(true);
    });

    it('does not follow the playtest welcome in the same boot: a first boot asks once', () => {
        expect(playtestWelcomeAskedThisBoot(false, false)).toBe(false);
        const asked = playtestWelcomeAskedThisBoot(false, true);
        expect(asked).toBe(true);
        // The welcome closed: the note still waits, for the rest of this boot.
        expect(playtestWelcomeAskedThisBoot(asked, false)).toBe(true);
    });

    it('is owed to a returning player whose last run ran out of misses in the first act', () => {
        const save = returning({ lastRunSummary: summary({ highestLevel: MEMORY_HELP_EARLY_FLOOR }) });
        expect(memoryHelpNoteDue({ save, settings: marksOff, otherNoteShowing: false })).toBe(true);
    });

    it('is not owed to a returning player who got past the first act, quit, or has no run on record', () => {
        for (const lastRunSummary of [
            summary({ highestLevel: MEMORY_HELP_EARLY_FLOOR + 1 }),
            summary({ runEndReason: 'quit' }),
            summary({ runEndReason: 'warden_cleared', highestLevel: 40 }),
            null
        ]) {
            expect(memoryHelpNoteDue({ save: returning({ lastRunSummary }), settings: marksOff, otherNoteShowing: false })).toBe(false);
        }
    });

    it('does not count a practice run as an early end', () => {
        expect(lastRunEndedEarly(summary({ practiceMode: true }))).toBe(false);
        expect(lastRunEndedEarly(summary({}))).toBe(true);
    });

    it('is never owed once put away, or to a player who already has seen-card marks on', () => {
        const early = summary({});
        expect(memoryHelpNoteDue({ save: { ...createDefaultSaveData(), memoryHelpNoteSeen: true }, settings: marksOff, otherNoteShowing: false })).toBe(false);
        expect(memoryHelpNoteDue({ save: returning({ lastRunSummary: early, memoryHelpNoteSeen: true }), settings: marksOff, otherNoteShowing: false })).toBe(false);
        expect(memoryHelpNoteDue({ save: createDefaultSaveData(), settings: { seenCardMarksEnabled: true }, otherNoteShowing: false })).toBe(false);
    });

    it('stays put away through a save round trip, and an older save reads as not seen', () => {
        const patched = createMemoryHelpNoteSeenPatch(createDefaultSaveData());
        expect(patched.saveData.memoryHelpNoteSeen).toBe(true);
        expect(patched.settings).toBe(patched.saveData.settings);
        expect(normalizeSaveData(JSON.parse(JSON.stringify(patched.saveData))).memoryHelpNoteSeen).toBe(true);
        expect(normalizeSaveData(createDefaultSaveData()).memoryHelpNoteSeen).toBeUndefined();
        expect(normalizeSaveData({ ...createDefaultSaveData(), memoryHelpNoteSeen: 'yes' } as never).memoryHelpNoteSeen).toBeUndefined();
    });

    it('names where the helps are and claims no benefit (SR-E4)', () => {
        expect(MEMORY_HELP_NOTE_COPY.body).toContain('Settings › Gameplay › Assist');
        expect(MEMORY_HELP_NOTE_COPY.body).toContain('global record');
        expect(`${MEMORY_HELP_NOTE_COPY.title} ${MEMORY_HELP_NOTE_COPY.body}`).not.toMatch(/improv|train|sharpen|boost|brain/iu);
    });
});
