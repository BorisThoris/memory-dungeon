import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, createDefaultSaveData } from '../shared/save-data';
import { SAVE_SCHEMA_VERSION } from '../shared/contracts';
import { parseSaveExport, playtestReportFileName, saveExportFileName, serializeSaveExport } from './saveTransfer';

describe('carrying a profile to another device', () => {
    it('reads back exactly what it wrote, under a dated file name', () => {
        const save = { ...createDefaultSaveData(), bestScore: 4_321 };
        const now = new Date('2026-11-13T12:00:00Z');
        const parsed = parseSaveExport(serializeSaveExport(save, now));
        expect(parsed).toEqual({ ok: true, save: expect.objectContaining({ bestScore: 4_321 }) });
        expect(saveExportFileName(now)).toBe('memory-dungeon-save-2026-11-13.json');
    });

    it('refuses a file that is not an export, or a save that does not hold together', () => {
        expect(parseSaveExport('not json')).toEqual({ ok: false, reason: 'That file is not a Memory Dungeon save.' });
        expect(parseSaveExport(JSON.stringify(createDefaultSaveData()))).toMatchObject({ ok: false });
        expect(parseSaveExport(JSON.stringify({ kind: 'memory-dungeon-save', save: { bestScore: 'lots' } }))).toEqual({
            ok: false,
            reason: 'That save is damaged or from a newer version of the game.'
        });
        const future = { ...createDefaultSaveData(), schemaVersion: SAVE_SCHEMA_VERSION + 1 };
        expect(parseSaveExport(serializeSaveExport(future, new Date()))).toMatchObject({ ok: false });
    });

    it('drops an imported board reveal in a release build, keeps it in a dev build (SR-D4)', () => {
        const base = createDefaultSaveData();
        const rigged = {
            ...base,
            bestScore: 12,
            settings: { ...base.settings, debugFlags: { showDebugTools: true, allowBoardReveal: true, disableAchievementsOnDebug: false } }
        };
        const text = serializeSaveExport(rigged, new Date());

        const release = parseSaveExport(text, { keepDebugFlags: false });
        expect(release).toMatchObject({ ok: true, save: { bestScore: 12 } });
        expect(release.ok && release.save.settings.debugFlags).toEqual(DEFAULT_SETTINGS.debugFlags);
        expect(release.ok && release.save.settings.debugFlags).not.toBe(DEFAULT_SETTINGS.debugFlags);

        const dev = parseSaveExport(text, { keepDebugFlags: true });
        expect(dev.ok && dev.save.settings.debugFlags).toEqual(rigged.settings.debugFlags);
    });
});

describe('the playtest report as a file', () => {
    it("is named by the tester's own day, zero-padded", () => {
        expect(playtestReportFileName(new Date(2026, 0, 5, 23, 59))).toBe('memory-dungeon-playtest-report-2026-01-05.txt');
        expect(playtestReportFileName(new Date(2026, 11, 25, 0, 1))).toBe('memory-dungeon-playtest-report-2026-12-25.txt');
    });
});
