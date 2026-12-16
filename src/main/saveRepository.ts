import Store from 'electron-store';
import type { SaveData } from '../shared/contracts';
import {
    normalizeMachineLocalSettings,
    overlayMachineLocalSettings,
    splitMachineLocalSettings,
    withoutMachineLocalSettings,
    type MachineLocalSettings,
    type SyncedSaveData
} from '../shared/save-data';
import { MACHINE_STORE_NAME, SAVE_STORE_NAME } from '../shared/save-location';
import type { WindowState } from './window-bounds';

/** The file Steam Auto-Cloud syncs: the player's profile and nothing about this machine. */
interface SyncedStoreShape {
    saveData?: SyncedSaveData;
    /** Before SR-A7 window placement lived here; migrated out and deleted on first launch. */
    windowState?: WindowState;
}

/** The file that stays on this machine (`MACHINE_STORE_NAME`, excluded from Auto-Cloud). */
interface MachineStoreShape {
    windowState?: WindowState;
    settings?: MachineLocalSettings;
    /** Set once this machine has taken its settings out of the synced save. */
    migratedFromSave?: boolean;
}

export interface SaveRepository {
    getSaveData: () => unknown;
    setSaveData: (saveData: SaveData) => void;
    /**
     * Empties the synced file so a damaged one can be written over (its text was set aside first):
     * `electron-store` reads the whole file before every write and refuses one that does not parse.
     */
    clearSaveFile?: () => void;
    /** Where the store keeps its file, so an unreadable save can be copied aside before reset. */
    saveFilePath: () => string;
    /** Window placement is a property of this machine, not of the save, so it never travels. */
    getWindowState: () => unknown;
    setWindowState: (windowState: WindowState) => void;
}

/** The slice of `electron-store` the migration needs, so it can be tested without a disk. */
export interface KeyValueStore {
    get: (key: string) => unknown;
    set: (key: string, value: unknown) => void;
    delete: (key: string) => void;
}

/**
 * Moves what belongs to this machine out of the synced save (SR-A7, 2026-12-06): the window
 * placement and the machine-local settings (`MACHINE_LOCAL_SETTING_KEYS`), keeping their values.
 *
 * Runs once per machine, marked in the local file. Without the marker, a cloud save written by a
 * machine still on an older build (which keeps these keys in the save) would overwrite this
 * machine's choices on every launch. The local copy is written before anything is taken out of
 * the synced file, so a failure part-way loses nothing.
 */
export const migrateMachineLocalState = (saveStore: KeyValueStore, machineStore: KeyValueStore): void => {
    if (machineStore.get('migratedFromSave') === true) return;

    const legacyWindowState = saveStore.get('windowState');
    if (legacyWindowState !== undefined && machineStore.get('windowState') === undefined) {
        machineStore.set('windowState', legacyWindowState);
    }
    const rawSave = saveStore.get('saveData');
    const legacySettings = normalizeMachineLocalSettings((rawSave as { settings?: unknown } | undefined)?.settings);
    if (Object.keys(legacySettings).length > 0) {
        machineStore.set('settings', { ...legacySettings, ...normalizeMachineLocalSettings(machineStore.get('settings')) });
    }
    machineStore.set('migratedFromSave', true);

    if (legacyWindowState !== undefined) saveStore.delete('windowState');
    const stripped = withoutMachineLocalSettings(rawSave);
    if (stripped) saveStore.set('saveData', stripped);
};

export class ElectronStoreSaveRepository implements SaveRepository {
    /*
     * Shared with the Steam Auto-Cloud configuration, so the two cannot drift apart.
     *
     * No defaults (2026-11-14): electron-store writes its defaults into the file, so a default save
     * here made every first launch look like a returning player on Medium, and the first-launch
     * graphics tier (`graphicsTier.ts`) never ran on the desktop build. The window placement default
     * that used to sit here went with SR-A7: it wrote a machine's state into the synced file.
     */
    private readonly store = new Store<SyncedStoreShape>({ name: SAVE_STORE_NAME });
    private readonly machineStore = new Store<MachineStoreShape>({ name: MACHINE_STORE_NAME });

    constructor() {
        try {
            migrateMachineLocalState(
                this.store as unknown as KeyValueStore,
                this.machineStore as unknown as KeyValueStore
            );
        } catch (error) {
            // Never worth refusing to boot over: the save still reads, and the next launch retries.
            console.error('[persistence] machine settings migration failed', error);
        }
    }

    /** The stored save, or undefined when this machine has never saved one (a first launch). */
    getSaveData(): unknown {
        return overlayMachineLocalSettings(this.store.get('saveData'), this.machineStore.get('settings'));
    }

    /**
     * The profile goes to the synced file first, so a failure writing this machine's own settings
     * never costs the player their progress.
     */
    setSaveData(saveData: SaveData): void {
        const { synced, local } = splitMachineLocalSettings(saveData);
        this.store.set('saveData', synced);
        try {
            this.machineStore.set('settings', local);
        } catch (error) {
            console.error('[persistence] machine settings write failed', error);
        }
    }

    clearSaveFile(): void {
        this.store.clear();
    }

    saveFilePath(): string {
        return this.store.path;
    }

    getWindowState(): unknown {
        return this.machineStore.get('windowState');
    }

    setWindowState(windowState: WindowState): void {
        this.machineStore.set('windowState', windowState);
    }
}
