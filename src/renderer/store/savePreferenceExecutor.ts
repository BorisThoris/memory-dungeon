import type {
    MetaProgressionUnlockResult
} from '../../shared/meta-progression';
import { applyMetaProgressionUnlock } from '../../shared/meta-progression';
import type { SaveData, Settings } from '../../shared/contracts';
import { normalizeSaveData, normalizeUnknownSettings } from '../../shared/save-data';
import { runPersistenceInBackground } from './backgroundPersistence';
import {
    createMemoryHelpNoteSeenPatch,
    createPowersFtueDismissPatch,
    type SavePreferencePatch
} from './savePreferenceSurfaceState';

export interface SavePreferenceExecutorState {
    saveData: SaveData;
    settings: Settings;
}

export interface SavePreferenceExecutorDeps {
    getState: () => SavePreferenceExecutorState;
    persistSaveData: (saveData: SaveData) => Promise<unknown>;
    persistSaveSettings: (settings: Settings) => Promise<Settings>;
    setState: (patch: Partial<SavePreferenceExecutorState> | SavePreferencePatch) => void;
}

export const executeSettingsUpdate = async (
    settings: Settings,
    deps: SavePreferenceExecutorDeps
): Promise<void> => {
    const optimisticSettings = normalizeUnknownSettings(settings);
    const optimisticSave = normalizeSaveData({
        ...deps.getState().saveData,
        settings: optimisticSettings
    });

    deps.setState({
        settings: optimisticSettings,
        saveData: optimisticSave
    });

    const persistedSettings = await deps.persistSaveSettings(optimisticSettings);
    if (deps.getState().settings !== optimisticSettings) {
        return;
    }

    const acknowledgedSettings = normalizeUnknownSettings(persistedSettings);
    deps.setState({
        settings: acknowledgedSettings,
        saveData: normalizeSaveData({
            ...deps.getState().saveData,
            settings: acknowledgedSettings
        })
    });
};

export const executePowersFtueDismiss = async (deps: SavePreferenceExecutorDeps): Promise<void> => {
    const patch = createPowersFtueDismissPatch(deps.getState().saveData);
    deps.setState(patch);
    await deps.persistSaveData(patch.saveData);
};

export const executeMemoryHelpNoteDismiss = async (deps: SavePreferenceExecutorDeps): Promise<void> => {
    const patch = createMemoryHelpNoteSeenPatch(deps.getState().saveData);
    deps.setState(patch);
    await deps.persistSaveData(patch.saveData);
};

export const executeMetaProgressionRewardClaim = (
    rowId: string,
    deps: SavePreferenceExecutorDeps
): MetaProgressionUnlockResult => {
    const result = applyMetaProgressionUnlock(deps.getState().saveData, rowId);
    if (!result.applied) {
        return result;
    }

    deps.setState({
        saveData: result.save,
        settings: result.save.settings
    });
    runPersistenceInBackground(() => deps.persistSaveData(result.save));
    return result;
};
