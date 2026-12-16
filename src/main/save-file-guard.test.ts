import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Conf from 'conf';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaveData } from '../shared/contracts';
import { SAVE_SCHEMA_VERSION } from '../shared/contracts';
import { createDefaultSaveData, normalizeSaveData } from '../shared/save-data';
import { SAVE_FILE_NAME } from '../shared/save-location';

/*
 * SR-B3: the save changes on disk while the game runs (Steam Cloud after a Deck resumes, a second
 * device). Run against real files: `electron-store` is swapped for `conf`, the library it wraps, so
 * the repository reads and writes a temp dir exactly as the packaged game does (atomic writes, and
 * a read of the whole file before every write).
 */
const dir = { path: '' };

vi.mock('electron-store', () => ({
    default: class FileStore extends Conf {
        constructor(options: { name: string }) {
            super({ configName: options.name, cwd: dir.path, projectName: 'memory-dungeon-test' });
        }
    }
}));

import { PersistenceService, PersistenceWriteError } from './persistence';
import { ElectronStoreSaveRepository } from './saveRepository';

const savePath = (): string => join(dir.path, SAVE_FILE_NAME);
const sidecars = (marker: string): string[] => readdirSync(dir.path).filter((name) => name.includes(marker)).sort();
const readJson = (path: string): { saveData: SaveData } => JSON.parse(readFileSync(path, 'utf8'));

/** A save as another machine or Steam Cloud would leave it: `runsFinished` tells them apart. */
const profile = (runsFinished: number, bestScore = runsFinished * 100): SaveData =>
    normalizeSaveData({
        ...createDefaultSaveData(),
        bestScore,
        playerStats: { ...createDefaultSaveData().playerStats!, runsFinished }
    });
const replaceOnDisk = (saveData: SaveData | string): void =>
    writeFileSync(savePath(), typeof saveData === 'string' ? saveData : JSON.stringify({ saveData }, undefined, '\t'));
const runsOnDisk = (): number | undefined => readJson(savePath()).saveData.playerStats?.runsFinished;

let clock = 0;
/** Boots the service and hands the renderer its save, as hydration does. */
const boot = (): PersistenceService => {
    const service = new PersistenceService(new ElectronStoreSaveRepository(), undefined, undefined, () =>
        new Date(Date.UTC(2026, 11, 16, 12, 0, clock++)).toISOString()
    );
    service.getStoredSaveData();
    return service;
};

beforeEach(() => {
    dir.path = mkdtempSync(join(tmpdir(), 'md-save-guard-'));
});
afterEach(() => {
    rmSync(dir.path, { force: true, recursive: true });
});

describe('the save changed on disk under the running game (SR-B3)', () => {
    it('does not take its own writes for an outside change', () => {
        const service = boot();
        service.saveGame(profile(1));
        service.saveSettings({ ...profile(1).settings, masterVolume: 0.3 });
        service.unlockAchievement(Object.keys(profile(1).achievements)[0] as never);

        expect(service.checkSaveFile()).toEqual({ status: 'unchanged' });
        expect(sidecars('.replaced-')).toEqual([]);
    });

    it('(a) a newer save from Steam Cloud is loaded, not overwritten by the stale profile', () => {
        const service = boot();
        service.saveGame(profile(3));
        replaceOnDisk(profile(9));

        // The renderer still holds 3 runs and writes a change on top of them.
        const live = service.saveGame({ ...profile(3), onboardingDismissed: true });

        expect(runsOnDisk()).toBe(9);
        expect(live.playerStats?.runsFinished).toBe(9);
        const [kept] = sidecars('.replaced-');
        expect(readJson(join(dir.path, kept!)).saveData.onboardingDismissed).toBe(true);

        const check = service.checkSaveFile();
        expect(check).toMatchObject({ status: 'reloaded', revision: 1 });
        expect(check.status === 'reloaded' && check.saveData.playerStats?.runsFinished).toBe(9);
        // The stale snapshot was kept once already; the reload does not keep it again.
        expect(sidecars('.replaced-')).toHaveLength(1);

        // Loaded: the next write is made from the new profile and lands.
        service.saveGame(profile(10), 1);
        expect(runsOnDisk()).toBe(10);
        expect(service.checkSaveFile()).toEqual({ status: 'unchanged' });
    });

    it('(b) an older save replacing this one is loaded too, and this session’s copy is kept', () => {
        const service = boot();
        service.saveGame(profile(7));
        replaceOnDisk(profile(2));

        const check = service.checkSaveFile();

        expect(check.status === 'reloaded' && check.saveData.playerStats?.runsFinished).toBe(2);
        const [kept] = sidecars('.replaced-');
        expect(readJson(join(dir.path, kept!)).saveData.playerStats?.runsFinished).toBe(7);
        expect(runsOnDisk()).toBe(2);
    });

    it('(c) a half-written save is set aside as unreadable and this session’s profile written', () => {
        const service = boot();
        service.saveGame(profile(4));
        replaceOnDisk('{"saveData": {"schemaVer');

        expect(service.checkSaveFile()).toEqual({ status: 'rewrite' });
        service.saveGame(profile(4));

        expect(runsOnDisk()).toBe(4);
        const [quarantined] = sidecars('.unreadable-');
        expect(readFileSync(join(dir.path, quarantined!), 'utf8')).toBe('{"saveData": {"schemaVer');
        expect(service.checkSaveFile()).toEqual({ status: 'unchanged' });
    });

    it('(c) a deleted save is written again from this session', () => {
        const service = boot();
        service.saveGame(profile(4));
        rmSync(savePath());

        expect(service.checkSaveFile()).toEqual({ status: 'rewrite' });
        service.saveGame(profile(4));
        expect(runsOnDisk()).toBe(4);
    });

    it('(c) a save from a newer build is never overwritten; the write fails and this session’s copy is kept', () => {
        const service = boot();
        service.saveGame(profile(5));
        const newer = JSON.stringify({ saveData: { ...profile(8), schemaVersion: SAVE_SCHEMA_VERSION + 1 } });
        replaceOnDisk(newer);

        expect(() => service.saveGame(profile(6))).toThrow(PersistenceWriteError);
        expect(readFileSync(savePath(), 'utf8')).toBe(newer);
        expect(service.checkSaveFile()).toEqual({ status: 'unreadable' });
        const kept = sidecars('.replaced-');
        expect(kept).toHaveLength(1);
        expect(readJson(join(dir.path, kept[0]!)).saveData.playerStats?.runsFinished).toBe(6);
    });

    it('(d) after a resume the first check finds the save Steam brought down, whenever it lands', () => {
        const service = boot();
        service.saveGame(profile(3));
        // The check at waking runs before Steam has synced...
        expect(service.checkSaveFile()).toEqual({ status: 'unchanged' });
        // ...and the next one, after it has.
        replaceOnDisk(profile(12));
        const check = service.checkSaveFile();
        expect(check.status === 'reloaded' && check.saveData.playerStats?.runsFinished).toBe(12);
    });

    it('a settings change after an outside change is laid on the new save and still leads to a reload', () => {
        const service = boot();
        service.saveGame(profile(3));
        replaceOnDisk(profile(9));

        service.saveSettings({ ...profile(3).settings, masterVolume: 0.25 });
        expect(runsOnDisk()).toBe(9);

        // A stale whole-profile write after it is still caught.
        service.saveGame(profile(3));
        expect(runsOnDisk()).toBe(9);
        const check = service.checkSaveFile();
        expect(check.status === 'reloaded' && check.saveData.settings.masterVolume).toBe(0.25);
    });

    it('a write made from the replaced profile after the reload was handed out is kept aside, not written', () => {
        const service = boot();
        service.saveGame(profile(3));
        replaceOnDisk(profile(9));
        expect(service.checkSaveFile().status).toBe('reloaded');

        // Sent before the renderer had the reload: it names revision 0.
        service.saveGame(profile(4), 0);

        expect(runsOnDisk()).toBe(9);
        const newest = sidecars('.replaced-').at(-1)!;
        expect(readJson(join(dir.path, newest)).saveData.playerStats?.runsFinished).toBe(4);
    });

    it('keeps at most five copies beside the save', () => {
        const service = boot();
        for (let i = 0; i < 8; i += 1) {
            service.saveGame(profile(i));
            replaceOnDisk(profile(100 + i));
            expect(service.checkSaveFile().status).toBe('reloaded');
        }
        expect(sidecars('.replaced-')).toHaveLength(5);
    });
});
