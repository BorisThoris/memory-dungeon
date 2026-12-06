import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaveData } from '../shared/contracts';
import { createDefaultSaveData, normalizeUnknownSaveDataOrThrow } from '../shared/save-data';
import { MACHINE_STORE_NAME, SAVE_STORE_NAME } from '../shared/save-location';

/** The files on "disk", by store name; tests swap the machine file to play a second machine. */
const disk = new Map<string, Map<string, unknown>>();
const failingWrites = new Set<string>();

vi.mock('electron-store', () => ({
    default: class MemoryStore {
        private readonly data: Map<string, unknown>;
        private readonly name: string;
        readonly path: string;
        constructor(opts: { name: string }) {
            if (!disk.has(opts.name)) disk.set(opts.name, new Map());
            this.data = disk.get(opts.name)!;
            this.path = `/saves/${opts.name}.json`;
            this.name = opts.name;
        }
        get(key: string): unknown {
            return this.data.get(key);
        }
        set(key: string, value: unknown): void {
            if (failingWrites.has(this.name)) throw Object.assign(new Error('nospace'), { code: 'ENOSPC' });
            this.data.set(key, structuredClone(value));
        }
        delete(key: string): void {
            this.data.delete(key);
        }
    }
}));

import { ElectronStoreSaveRepository, migrateMachineLocalState, type KeyValueStore } from './saveRepository';

const file = (name: string): Map<string, unknown> => {
    if (!disk.has(name)) disk.set(name, new Map());
    return disk.get(name)!;
};
const synced = (): Map<string, unknown> => file(SAVE_STORE_NAME);
const machine = (): Map<string, unknown> => file(MACHINE_STORE_NAME);

const legacySave = (): SaveData => {
    const save = createDefaultSaveData();
    return { ...save, bestScore: 41, settings: { ...save.settings, displayMode: 'fullscreen', uiScale: 1.1, graphicsQuality: 'high', reduceMotion: true } };
};
const legacyWindow = { bounds: { height: 800, width: 1200, x: 40, y: 60 }, maximized: true };

beforeEach(() => {
    disk.clear();
    failingWrites.clear();
});

describe('per-machine settings stay off the synced save (SR-A7)', () => {
    it('migrates a legacy save: values kept locally, taken out of the synced file', () => {
        synced().set('saveData', legacySave());
        synced().set('windowState', legacyWindow);

        const repository = new ElectronStoreSaveRepository();

        expect(machine().get('windowState')).toEqual(legacyWindow);
        expect(machine().get('settings')).toEqual({ displayMode: 'fullscreen', uiScale: 1.1, graphicsQuality: 'high' });
        expect(synced().has('windowState')).toBe(false);
        const syncedSettings = (synced().get('saveData') as { settings: Record<string, unknown> }).settings;
        expect(syncedSettings).not.toHaveProperty('displayMode');
        expect(syncedSettings).not.toHaveProperty('uiScale');
        expect(syncedSettings).not.toHaveProperty('graphicsQuality');
        expect(syncedSettings.reduceMotion).toBe(true);

        // The game still reads exactly what the player had.
        const read = normalizeUnknownSaveDataOrThrow(repository.getSaveData());
        expect(read.bestScore).toBe(41);
        expect(read.settings).toMatchObject({ displayMode: 'fullscreen', uiScale: 1.1, graphicsQuality: 'high', reduceMotion: true });
        expect(repository.getWindowState()).toEqual(legacyWindow);
    });

    it('writes the profile without them and keeps them in the machine file', () => {
        const repository = new ElectronStoreSaveRepository();
        repository.setSaveData(legacySave());
        repository.setWindowState(legacyWindow);

        const syncedSave = synced().get('saveData') as { settings: Record<string, unknown> };
        expect(Object.keys(syncedSave.settings)).not.toEqual(expect.arrayContaining(['displayMode']));
        expect(syncedSave.settings).not.toHaveProperty('graphicsQuality');
        expect(syncedSave.settings).not.toHaveProperty('uiScale');
        expect(synced().has('windowState')).toBe(false);
        expect(machine().get('windowState')).toEqual(legacyWindow);
        expect(machine().get('settings')).toEqual({ displayMode: 'fullscreen', uiScale: 1.1, graphicsQuality: 'high' });
    });

    it('lets two machines share one synced save with their own display settings', () => {
        new ElectronStoreSaveRepository().setSaveData(legacySave());
        const desktopFile = machine();

        // The Deck: same cloud save, its own machine file.
        disk.set(MACHINE_STORE_NAME, new Map());
        const deck = new ElectronStoreSaveRepository();
        const deckSave = normalizeUnknownSaveDataOrThrow(deck.getSaveData());
        deck.setSaveData({ ...deckSave, bestScore: 99, settings: { ...deckSave.settings, displayMode: 'windowed', graphicsQuality: 'low' } });

        // Back on the desktop: the Deck's score arrived, the desktop's display did not change.
        disk.set(MACHINE_STORE_NAME, desktopFile);
        const desktopRead = normalizeUnknownSaveDataOrThrow(new ElectronStoreSaveRepository().getSaveData());
        expect(desktopRead.bestScore).toBe(99);
        expect(desktopRead.settings).toMatchObject({ displayMode: 'fullscreen', graphicsQuality: 'high', uiScale: 1.1 });
    });

    it('a first launch still reads as no save at all', () => {
        expect(new ElectronStoreSaveRepository().getSaveData()).toBeUndefined();
        expect(synced().has('windowState')).toBe(false);
    });

    it('a failed machine-file write never costs the profile', () => {
        const repository = new ElectronStoreSaveRepository();
        failingWrites.add(MACHINE_STORE_NAME);
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(() => repository.setSaveData(legacySave())).not.toThrow();
        expect((synced().get('saveData') as SaveData).bestScore).toBe(41);
        error.mockRestore();
    });

    it('a failed migration does not stop the save from loading', () => {
        synced().set('saveData', legacySave());
        failingWrites.add(MACHINE_STORE_NAME);
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const repository = new ElectronStoreSaveRepository();
        // Nothing was taken out of the synced file, so the values still read from it.
        expect(normalizeUnknownSaveDataOrThrow(repository.getSaveData()).settings.displayMode).toBe('fullscreen');
        expect(error).toHaveBeenCalled();
        error.mockRestore();
    });
});

describe('migrateMachineLocalState', () => {
    const memoryStore = (entries: Record<string, unknown> = {}): KeyValueStore & { data: Map<string, unknown> } => {
        const data = new Map(Object.entries(entries));
        return { data, get: (key) => data.get(key), set: (key, value) => void data.set(key, value), delete: (key) => void data.delete(key) };
    };

    it('runs once: a later cloud save from an older build does not overwrite this machine', () => {
        const saveStore = memoryStore({ saveData: legacySave() });
        const machineStore = memoryStore();
        migrateMachineLocalState(saveStore, machineStore);
        expect(machineStore.data.get('migratedFromSave')).toBe(true);

        // An older build on another machine syncs a save that still carries its own display mode.
        const older = legacySave();
        saveStore.set('saveData', { ...older, settings: { ...older.settings, displayMode: 'windowed', graphicsQuality: 'low' } });
        migrateMachineLocalState(saveStore, machineStore);
        expect(machineStore.data.get('settings')).toEqual({ displayMode: 'fullscreen', uiScale: 1.1, graphicsQuality: 'high' });
    });

    it('keeps values this machine already has over the legacy ones', () => {
        const saveStore = memoryStore({ saveData: legacySave(), windowState: legacyWindow });
        const ownWindow = { bounds: null, maximized: false };
        const machineStore = memoryStore({ settings: { graphicsQuality: 'low' }, windowState: ownWindow });
        migrateMachineLocalState(saveStore, machineStore);
        expect(machineStore.data.get('settings')).toEqual({ displayMode: 'fullscreen', uiScale: 1.1, graphicsQuality: 'low' });
        expect(machineStore.data.get('windowState')).toBe(ownWindow);
        expect(saveStore.data.has('windowState')).toBe(false);
    });

    it('leaves an unreadable save as it is for the recovery path', () => {
        const saveStore = memoryStore({ saveData: ['corrupt'] });
        const machineStore = memoryStore();
        migrateMachineLocalState(saveStore, machineStore);
        expect(saveStore.data.get('saveData')).toEqual(['corrupt']);
        expect(machineStore.data.has('settings')).toBe(false);
    });
});
