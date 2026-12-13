import type { SaveData, Settings } from '../../shared/contracts';
import { normalizeSaveData } from '../../shared/save-data';

export interface SavePreferencePatch {
    saveData: SaveData;
    settings: Settings;
}

export const createPowersFtueDismissPatch = (saveData: SaveData): SavePreferencePatch => {
    const nextSave = normalizeSaveData({
        ...saveData,
        powersFtueSeen: true
    });

    return {
        saveData: nextSave,
        settings: nextSave.settings
    };
};

/** The menu's note on the helps for a weaker memory, put away for this profile (`memoryHelpNote.ts`). */
export const createMemoryHelpNoteSeenPatch = (saveData: SaveData): SavePreferencePatch => {
    const nextSave = normalizeSaveData({
        ...saveData,
        memoryHelpNoteSeen: true
    });

    return {
        saveData: nextSave,
        settings: nextSave.settings
    };
};
