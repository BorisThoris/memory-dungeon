import type { SaveData } from '../../shared/contracts';
import { steamRunStatsFromSave } from '../../shared/steam-stats';
import { desktopClient } from '../desktop-client';

/**
 * Sends the profile's run totals to Steam stats once a recorded run has ended (SR-B4). Fire and
 * forget: outside Steam the desktop client's fallback is a no-op, and a failure never reaches the
 * results screen.
 */
export const publishSteamRunStats = (saveData: SaveData): void => {
    try {
        void desktopClient.recordRunStats?.(steamRunStatsFromSave(saveData))?.catch?.(() => {});
    } catch {
        /* A bridge that throws synchronously is as cosmetic as one that rejects. */
    }
};
