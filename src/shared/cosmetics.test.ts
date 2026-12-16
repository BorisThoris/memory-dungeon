import { describe, expect, it } from 'vitest';
import { createDefaultSaveData, normalizeSaveData } from './save-data';
import {
    COSMETIC_CATALOG,
    COSMETIC_IDS,
    equipCosmetic,
    getCosmeticCatalogRows,
    getCosmeticTrackRows,
    getCosmeticCollectionRows,
    getEquippedCardBackId,
    getEquippedCosmeticId,
    getOwnedCosmeticIds,
    type CosmeticId
} from './cosmetics';
import { CARD_BACK_IDS, cosmeticSlotOfId } from './cosmetic-ids';
import type { SaveData } from './contracts';

describe('REG-025 cosmetics catalog', () => {
    it('keeps cosmetics as unlock-tag driven visual-only rows', () => {
        const save = createDefaultSaveData();
        save.unlocks = ['cosmetic:crest_daily_bronze', 'cosmetic:title_ascendant_v'];

        expect(Object.keys(COSMETIC_CATALOG)).toEqual(COSMETIC_IDS satisfies readonly CosmeticId[]);
        expect(getCosmeticCatalogRows().map((row) => row.id)).toEqual(COSMETIC_IDS);
        /*
         * Gen 215: this called `unlockedCosmeticIds`, `getCosmeticRows` and
         * `resolveEquippedCardTheme` - three exports nothing in the game reached, two of them
         * second names for functions that at least had one live caller. Repointing the suite at
         * those showed the plainer half of the truth: `getCosmeticCollectionRows` is reached by
         * the Collection screen, and `getOwnedCosmeticIds` and `getEquippedCardTheme` are not
         * reached by anything either. They stay listed as debt rather than relabelled as design.
         */
        expect(getOwnedCosmeticIds(save)).toEqual(
            expect.arrayContaining(['crest_daily_bronze', 'title_ascendant_v'])
        );

        const rows = getCosmeticCollectionRows(save);
        expect(rows.find((row) => row.id === 'crest_daily_bronze')?.status).toBe('owned');
        expect(rows.find((row) => row.id === 'title_ascendant_v')?.status).toBe('owned');
        expect(rows.some((row) => row.label.includes('Relic Gold'))).toBe(false);
        expect(rows.every((row) => row.gameplayAffecting === false)).toBe(true);
    });

    it('every cosmetic id names its own slot, which the save normalizer reads without the catalog', () => {
        for (const id of COSMETIC_IDS) {
            expect(cosmeticSlotOfId(id), id).toBe(COSMETIC_CATALOG[id].slot);
        }
        expect(cosmeticSlotOfId('card_back_obsolete')).toBeNull();
    });

    it('the earned card backs: six, each owned through an achievement, variety only', () => {
        const backs = CARD_BACK_IDS.map((id) => COSMETIC_CATALOG[id]);
        expect(backs.map((def) => def.slot)).toEqual(CARD_BACK_IDS.map(() => 'card_back'));
        expect(backs.filter((def) => def.defaultOwned)).toEqual([COSMETIC_CATALOG.card_back_classic]);
        const earned = backs.filter((def) => !def.defaultOwned);
        expect(earned).toHaveLength(6);
        expect(new Set(earned.map((def) => def.earnedByAchievement)).size).toBe(6);
        expect(earned.every((def) => def.gameplayAffecting === false)).toBe(true);

        const save = createDefaultSaveData();
        expect(getOwnedCosmeticIds(save).filter((id) => id.startsWith('card_back_'))).toEqual(['card_back_classic']);
        save.achievements.ACH_FIRST_FEVER = true;
        save.achievements.ACH_DEPTH_FIVE = true;
        expect(getOwnedCosmeticIds(save).filter((id) => id.startsWith('card_back_'))).toEqual([
            'card_back_classic',
            'card_back_ember_crown',
            'card_back_abyss_serpent'
        ]);
    });

    it('an earned back replaces the classic until the player picks, and a pick holds while owned', () => {
        const save: SaveData = createDefaultSaveData();
        save.achievements.ACH_FIRST_FEVER = true;
        save.achievements.ACH_REACH_KEEPER = true;
        // Earned but not picked: the newest earned back in catalog order shows, as titles and crests do.
        expect(getEquippedCardBackId(save)).toBe('card_back_keepers_keys');

        const picked = equipCosmetic(save, 'card_back_keepers_keys');
        expect(picked).not.toBeNull();
        expect(getEquippedCardBackId(picked!)).toBe('card_back_keepers_keys');
        expect(getCosmeticCollectionRows(picked!).filter((row) => row.slot === 'card_back' && row.equipped).map((row) => row.id)).toEqual([
            'card_back_keepers_keys'
        ]);
        // Picking the classic back again is a pick too.
        expect(getEquippedCardBackId(equipCosmetic(picked!, 'card_back_classic')!)).toBe('card_back_classic');

        // A locked back cannot be picked, and a pick the save no longer owns falls back to the classic.
        expect(equipCosmetic(save, 'card_back_warden_seal')).toBeNull();
        const lost: SaveData = { ...picked!, achievements: { ...picked!.achievements, ACH_REACH_KEEPER: false } };
        expect(getEquippedCardBackId(lost)).toBe('card_back_ember_crown');
    });

    it('a pick in another slot overrides the newest-earned rule there and leaves the card back alone', () => {
        const save = createDefaultSaveData();
        save.unlocks = ['cosmetic:crest_daily_bronze', 'cosmetic:title_ascendant_v'];
        expect(getEquippedCosmeticId(save, 'title')).toBe('title_ascendant_v');
        const picked = equipCosmetic(save, 'title_seeker')!;
        expect(getEquippedCosmeticId(picked, 'title')).toBe('title_seeker');
        expect(getEquippedCosmeticId(picked, 'crest')).toBe('crest_daily_bronze');
        expect(getEquippedCardBackId(picked)).toBe('card_back_classic');
        expect(getEquippedCardBackId(equipCosmetic({ ...picked, achievements: { ...picked.achievements, ACH_FIRST_FEVER: true } }, 'title_seeker')!)).toBe('card_back_ember_crown');
    });

    it('the pick survives a save round trip, and an old or damaged save reads cleanly', () => {
        const save = createDefaultSaveData();
        save.achievements.ACH_WARDEN_FELLED = true;
        const picked = equipCosmetic(save, 'card_back_warden_seal')!;
        const reloaded = normalizeSaveData(JSON.parse(JSON.stringify(picked)) as Record<string, unknown>);
        expect(reloaded.equippedCosmetics).toEqual({ card_back: 'card_back_warden_seal' });
        expect(getEquippedCardBackId(reloaded)).toBe('card_back_warden_seal');

        // A save from before the field: no pick and nothing written for it; the newest earned back shows.
        const { equippedCosmetics: _dropped, ...older } = JSON.parse(JSON.stringify(picked)) as SaveData;
        const fromOlder = normalizeSaveData(older);
        expect(fromOlder.equippedCosmetics).toBeUndefined();
        expect(getEquippedCardBackId(fromOlder)).toBe('card_back_warden_seal');
        expect(getEquippedCardBackId(normalizeSaveData(createDefaultSaveData() as unknown as Record<string, unknown>))).toBe('card_back_classic');

        // Garbage, unknown ids and an id in the wrong slot are dropped; the rest of the picks stay.
        const damaged = normalizeSaveData({
            ...picked,
            equippedCosmetics: { card_back: 'title_seeker', title: 'title_ascendant_v', crest: 42, hat: 'card_back_classic' }
        } as unknown as Record<string, unknown>);
        expect(damaged.equippedCosmetics).toEqual({ title: 'title_ascendant_v' });
        expect(normalizeSaveData({ ...picked, equippedCosmetics: 'card_back_warden_seal' } as unknown as Record<string, unknown>).equippedCosmetics).toBeUndefined();
        expect(normalizeSaveData({ ...picked, equippedCosmetics: { card_back: 'card_back_nope' } } as unknown as Record<string, unknown>).equippedCosmetics).toBeUndefined();
    });

    it('REG-080 maps cosmetics onto a local visual-only progression track', () => {
        const save = createDefaultSaveData();
        save.unlocks = ['cosmetic:crest_daily_bronze'];

        const rows = getCosmeticTrackRows(save);
        expect(rows.map((row) => row.trackId)).toEqual(['starter', 'sharp', 'mastery']);
        expect(rows.find((row) => row.trackId === 'sharp')?.owned).toBe(1);
        expect(rows.every((row) => row.gameplayAffecting === false)).toBe(true);
    });
});
