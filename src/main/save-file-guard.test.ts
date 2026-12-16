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

import { BROKEN_SAVE_SETTLE_MS, PersistenceService, PersistenceWriteError } from './persistence';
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
/** The service's clock stands still unless a test moves it, as a busy autosave would see it. */
const wait = (ms: number): void => {
    clock += ms;
};
/** Boots the service and hands the renderer its save, as hydration does. */
const boot = (): PersistenceService => {
    const service = new PersistenceService(new ElectronStoreSaveRepository(), undefined, undefined, () =>
        new Date(Date.UTC(2026, 11, 16, 12) + clock).toISOString()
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

        // Seen once, it may still be being written: left alone until a second look sees the same.
        expect(service.checkSaveFile()).toEqual({ status: 'unchanged' });
        wait(BROKEN_SAVE_SETTLE_MS);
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

        expect(service.checkSaveFile()).toEqual({ status: 'unchanged' });
        wait(BROKEN_SAVE_SETTLE_MS);
        expect(service.checkSaveFile()).toEqual({ status: 'rewrite' });
        service.saveGame(profile(4));
        expect(runsOnDisk()).toBe(4);
    });

    it('(c) a save caught half way through an outside write is not written over; the whole one is loaded', () => {
        const service = boot();
        service.saveGame(profile(3));
        const whole = JSON.stringify({ saveData: profile(9) }, undefined, '\t');
        replaceOnDisk(whole.slice(0, 40));

        expect(service.checkSaveFile()).toEqual({ status: 'unchanged' });
        expect(() => service.saveGame(profile(4))).toThrow(PersistenceWriteError);
        expect(readFileSync(savePath(), 'utf8')).toBe(whole.slice(0, 40));

        wait(1_000);
        replaceOnDisk(whole);
        const check = service.checkSaveFile();
        expect(check.status === 'reloaded' && check.saveData.playerStats?.runsFinished).toBe(9);
        expect(runsOnDisk()).toBe(9);
        expect(sidecars('.unreadable-')).toEqual([]);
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

    it('(c) autosaves failing against a newer build’s save keep one copy, not push out earlier ones', () => {
        const service = boot();
        service.saveGame(profile(1));
        replaceOnDisk(profile(50));
        expect(service.checkSaveFile().status).toBe('reloaded');
        const [earlier] = sidecars('.replaced-');

        replaceOnDisk(JSON.stringify({ saveData: { ...profile(60), schemaVersion: SAVE_SCHEMA_VERSION + 1 } }));
        for (let runs = 51; runs <= 57; runs += 1) {
            expect(() => service.saveGame(profile(runs))).toThrow(PersistenceWriteError);
        }

        const kept = sidecars('.replaced-');
        expect(kept).toHaveLength(2);
        expect(kept).toContain(earlier);
        const latest = kept.find((name) => name !== earlier)!;
        expect(readJson(join(dir.path, latest)).saveData.playerStats?.runsFinished).toBe(57);
    });

    it('a renderer that loads afresh after a reload starts at revision 0 again, and its writes land', () => {
        const service = boot();
        service.saveGame(profile(3));
        replaceOnDisk(profile(9));
        expect(service.checkSaveFile()).toMatchObject({ status: 'reloaded', revision: 1 });

        // A new window (or a reloaded renderer) hydrates and knows no revision.
        service.getStoredSaveData();
        service.saveGame(profile(10), 0);
        expect(runsOnDisk()).toBe(10);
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
        wait(1_000);
        service.saveGame(profile(4), 0);

        expect(runsOnDisk()).toBe(9);
        const newest = sidecars('.replaced-').at(-1)!;
        expect(readJson(join(dir.path, newest)).saveData.playerStats?.runsFinished).toBe(4);
    });

    it('keeps at most five copies beside the save', () => {
        const service = boot();
        for (let i = 0; i < 8; i += 1) {
            wait(1_000);
            service.saveGame(profile(i));
            replaceOnDisk(profile(100 + i));
            expect(service.checkSaveFile().status).toBe('reloaded');
        }
        expect(sidecars('.replaced-')).toHaveLength(5);
    });
});
