import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_IDS } from '../../../../shared/save-data';
import { achievementArtUrl } from './achievementArt';

describe('achievementArt', () => {
    it('every achievement the game can award has its medallion (re-run achievement-art-export.py for a new one)', () => {
        const missing = ACHIEVEMENT_IDS.filter((id) => achievementArtUrl(id) === null);
        expect(missing).toEqual([]);
    });

    it('an unknown id has no medallion', () => {
        expect(achievementArtUrl('ACH_NOT_A_THING')).toBeNull();
    });
});
