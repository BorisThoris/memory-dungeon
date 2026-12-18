import { tr } from './i18n';
import type { AchievementId, CosmeticSlot, SaveData } from './contracts';
import { CARD_BACK_IDS, COSMETIC_IDS, type CardBackId, type CosmeticId } from './cosmetic-ids';
import { allChallengesCompleted, isChallengeCompleted } from './authored-challenges';

export { COSMETIC_IDS, type CardBackId, type CosmeticId } from './cosmetic-ids';
export type { CosmeticSlot } from './contracts';

export type CosmeticStatus = 'owned' | 'locked';
export interface CosmeticDefinition {
    id: CosmeticId;
    slot: CosmeticSlot;
    title?: string;
    label: string;
    description: string;
    unlockHint?: string;
    unlockSource: string;
    fallback: string;
    gameplayAffecting: false;
    defaultOwned?: boolean;
    /**
     * Owned as soon as the save holds this achievement, read straight from `save.achievements` rather than
     * granted as a tag: a profile that earned it before the cosmetic existed owns it on its first load.
     */
    earnedByAchievement?: AchievementId;
    /**
     * Owned once the save holds this authored challenge completed (`authored-challenges.ts`), or every one of them
     * (`'all'`); read off `playerStats.challengesCompleted`, never granted as a tag.
     */
    earnedByChallenge?: string;
}

export interface CosmeticStateRow extends CosmeticDefinition {
    status: CosmeticStatus;
    equipped: boolean;
}

export const COSMETIC_UNLOCK_PREFIX = 'cosmetic:' as const;

export const COSMETIC_CATALOG: Record<CosmeticId, CosmeticDefinition> = {
    title_seeker: {
        id: 'title_seeker',
        slot: 'title',
        label: tr.s('Seeker'),
        description: tr.s('Default local title for every profile.'),
        unlockSource: tr.s('Default'),
        fallback: tr.s('Plain title text'),
        gameplayAffecting: false,
        defaultOwned: true
    },
    crest_lantern: {
        id: 'crest_lantern',
        slot: 'crest',
        label: tr.s('Lantern Crest'),
        description: tr.s('Default archive crest.'),
        unlockSource: tr.s('Default'),
        fallback: tr.s('Menu seal'),
        gameplayAffecting: false,
        defaultOwned: true
    },
    card_back_classic: {
        id: 'card_back_classic',
        slot: 'card_back',
        label: tr.s('Classic Card Back'),
        description: tr.s('Default readable card back used by the board renderer.'),
        unlockSource: tr.s('Default'),
        fallback: tr.s('Procedural card texture'),
        gameplayAffecting: false,
        defaultOwned: true
    },
    /*
     * The id predates the one-mode collapse and is kept verbatim so a save that already owns this
     * crest still owns it. What earns it moved: the daily is gone, a Sharp floor is not.
     */
    crest_daily_bronze: {
        id: 'crest_daily_bronze',
        slot: 'crest',
        label: tr.s('Bronze Crest'),
        description: tr.s('Cosmetic crest slot for the first floor whose chain reached Sharp.'),
        unlockSource: tr.s('Honor: Sharp Initiate'),
        fallback: tr.s('Menu seal'),
        gameplayAffecting: false
    },
    title_ascendant_v: {
        id: 'title_ascendant_v',
        slot: 'title',
        label: tr.s('Ascendant V'),
        description: tr.s('Cosmetic title slot for no-powers mastery.'),
        unlockSource: tr.s('Honor: Ascendant V'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_twelve_held: {
        id: 'title_twelve_held',
        slot: 'title',
        label: tr.s('Twelve Held'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Twelve Held'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_warden_feller: {
        id: 'title_warden_feller',
        slot: 'title',
        label: tr.s('Warden-Feller'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Warden-Feller'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_alchemist: {
        id: 'title_alchemist',
        slot: 'title',
        label: tr.s('Alchemist'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Alchemist'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_mason: {
        id: 'title_mason',
        slot: 'title',
        label: tr.s('Mason'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Mason'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_encore: {
        id: 'title_encore',
        slot: 'title',
        label: tr.s('Encore'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Encore'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_ring_walker: {
        id: 'title_ring_walker',
        slot: 'title',
        label: tr.s('Ring-Walker'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Ring-Walker'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_night_watch: {
        id: 'title_night_watch',
        slot: 'title',
        label: tr.s('Night Watch'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Night Watch'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_hallbreaker: {
        id: 'title_hallbreaker',
        slot: 'title',
        label: tr.s('Hallbreaker'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Hallbreaker'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_map_burner: {
        id: 'title_map_burner',
        slot: 'title',
        label: tr.s('Map-Burner'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Map-Burner'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_unmasker: {
        id: 'title_unmasker',
        slot: 'title',
        label: tr.s('Unmasker'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Unmasker'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_doorwarden: {
        id: 'title_doorwarden',
        slot: 'title',
        label: tr.s('Doorwarden'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Doorwarden'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_chartwright: {
        id: 'title_chartwright',
        slot: 'title',
        label: tr.s('Chartwright'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Chartwright'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_deep_doorwarden: {
        id: 'title_deep_doorwarden',
        slot: 'title',
        label: tr.s('Deep Doorwarden'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Deep Doorwarden'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_deep_chartwright: {
        id: 'title_deep_chartwright',
        slot: 'title',
        label: tr.s('Deep Chartwright'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Deep Chartwright'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_abyssal: {
        id: 'title_abyssal',
        slot: 'title',
        label: tr.s('Abyssal'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Abyssal'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_lockkeeper: {
        id: 'title_lockkeeper',
        slot: 'title',
        label: tr.s('Lockkeeper'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Lockkeeper'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_second_board: {
        id: 'title_second_board',
        slot: 'title',
        label: tr.s('Second Board'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Second Board'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_known: {
        id: 'title_known',
        slot: 'title',
        label: tr.s('Known'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Known'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_early_riser: {
        id: 'title_early_riser',
        slot: 'title',
        label: tr.s('Early Riser'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Early Riser'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_spiral_breaker: {
        id: 'title_spiral_breaker',
        slot: 'title',
        label: tr.s('Spiral-Breaker'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Spiral-Breaker'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_hollow_stone: {
        id: 'title_hollow_stone',
        slot: 'title',
        label: tr.s('Hollow Stone'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Hollow Stone'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_vault_keeper: {
        id: 'title_vault_keeper',
        slot: 'title',
        label: tr.s('Vault-Keeper'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Vault-Keeper'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_draughtsman: {
        id: 'title_draughtsman',
        slot: 'title',
        label: tr.s('Draughtsman'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Draughtsman'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_second_take: {
        id: 'title_second_take',
        slot: 'title',
        label: tr.s('Second Take'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Second Take'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_tracker: {
        id: 'title_tracker',
        slot: 'title',
        label: tr.s('Tracker'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Tracker'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_giantsbane: {
        id: 'title_giantsbane',
        slot: 'title',
        label: tr.s('Giantsbane'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Giantsbane'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_sandcatcher: {
        id: 'title_sandcatcher',
        slot: 'title',
        label: tr.s('Sandcatcher'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Sandcatcher'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_weathered: {
        id: 'title_weathered',
        slot: 'title',
        label: tr.s('Weathered'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Weathered'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_confluent: {
        id: 'title_confluent',
        slot: 'title',
        label: tr.s('Confluent'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Confluent'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    title_past_the_gate: {
        id: 'title_past_the_gate',
        slot: 'title',
        label: tr.s('Past the Gate'),
        description: tr.s('A title for a feat of the deep game.'),
        unlockSource: tr.s('Feat: Past the Gate'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false
    },
    /*
     * The earned card backs (gap 8 of the 2026-12-15 competitor refresh: Mailu's seven backs, all earned by play).
     * Each is a painted back for the board's unsuited cards, owned through an achievement the player already
     * chases, and changes nothing but the picture. Picked in the Collection; the art is `cardBackArt.ts`.
     */
    title_vowbound: {
        id: 'title_vowbound',
        slot: 'title',
        label: tr.s('Vowbound'),
        description: tr.s('A title for felling the Warden under every vow at once.'),
        unlockSource: tr.s('Challenge: Every Vow'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false,
        earnedByChallenge: 'every_vow'
    },
    title_lightless: {
        id: 'title_lightless',
        slot: 'title',
        label: tr.s('Lightless'),
        description: tr.s('A title for felling the Warden at Depth 4 from the first floor.'),
        unlockSource: tr.s('Challenge: The Long Dark'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false,
        earnedByChallenge: 'the_long_dark'
    },
    title_trialmaster: {
        id: 'title_trialmaster',
        slot: 'title',
        label: tr.s('Trialmaster'),
        description: tr.s('A title for completing every authored challenge.'),
        unlockSource: tr.s('Challenges: every one'),
        fallback: tr.s('Seeker title'),
        gameplayAffecting: false,
        earnedByChallenge: 'all'
    },
    card_back_lantern_moth: {
        id: 'card_back_lantern_moth',
        slot: 'card_back',
        label: tr.s('Lantern Moth'),
        description: tr.s('A card back: a brass lantern on a starry indigo field, its moths circling the flame.'),
        unlockSource: tr.s('Achievement: Five Descents'),
        fallback: tr.s('Classic Card Back'),
        gameplayAffecting: false,
        earnedByAchievement: 'ACH_RUNS_FIVE'
    },
    card_back_ember_crown: {
        id: 'card_back_ember_crown',
        slot: 'card_back',
        label: tr.s('Ember Crown'),
        description: tr.s('A card back: a crown of flame burning like a sun on oxblood.'),
        unlockSource: tr.s('Achievement: Fever'),
        fallback: tr.s('Classic Card Back'),
        gameplayAffecting: false,
        earnedByAchievement: 'ACH_FIRST_FEVER'
    },
    card_back_keepers_keys: {
        id: 'card_back_keepers_keys',
        slot: 'card_back',
        label: tr.s("Keeper's Keys"),
        description: tr.s("A card back: the Keeper of Halls' crossed keys over a golden lock, in honey light."),
        unlockSource: tr.s("Achievement: The Keeper's Door"),
        fallback: tr.s('Classic Card Back'),
        gameplayAffecting: false,
        earnedByAchievement: 'ACH_REACH_KEEPER'
    },
    card_back_cartographer_astrolabe: {
        id: 'card_back_cartographer_astrolabe',
        slot: 'card_back',
        label: tr.s("Cartographer's Astrolabe"),
        description: tr.s("A card back: the Cartographer's brass astrolabe under gold constellations."),
        unlockSource: tr.s("Achievement: The Cartographer's Table"),
        fallback: tr.s('Classic Card Back'),
        gameplayAffecting: false,
        earnedByAchievement: 'ACH_REACH_CARTOGRAPHER'
    },
    card_back_warden_seal: {
        id: 'card_back_warden_seal',
        slot: 'card_back',
        label: tr.s("Warden's Seal"),
        description: tr.s("A card back: the Warden's violet seal, stamped with an open eye."),
        unlockSource: tr.s('Achievement: Warden Felled'),
        fallback: tr.s('Classic Card Back'),
        gameplayAffecting: false,
        earnedByAchievement: 'ACH_WARDEN_FELLED'
    },
    card_back_abyss_serpent: {
        id: 'card_back_abyss_serpent',
        slot: 'card_back',
        label: tr.s('Abyss Serpent'),
        description: tr.s('A card back: a golden serpent coiled round a pearl of the deep.'),
        unlockSource: tr.s('Achievement: Depth 5'),
        fallback: tr.s('Classic Card Back'),
        gameplayAffecting: false,
        earnedByAchievement: 'ACH_DEPTH_FIVE'
    }
};

export const getCosmeticCatalogRows = (): CosmeticDefinition[] =>
    COSMETIC_IDS.map((id) => COSMETIC_CATALOG[id]);

const ownedCosmeticTags = (save: SaveData): Set<string> => new Set(save.unlocks ?? []);

export const cosmeticUnlockTag = (id: string): string => `${COSMETIC_UNLOCK_PREFIX}${id}`;

export const cosmeticIsOwned = (save: SaveData, id: string): boolean => {
    const def = getCosmeticCatalogRows().find((entry) => entry.id === id);
    if (!def) {
        return false;
    }
    if (def.defaultOwned === true || ownedCosmeticTags(save).has(cosmeticUnlockTag(id))) {
        return true;
    }
    if (def.earnedByChallenge !== undefined) {
        return def.earnedByChallenge === 'all' ? allChallengesCompleted(save) : isChallengeCompleted(save, def.earnedByChallenge);
    }
    return def.earnedByAchievement !== undefined && save.achievements?.[def.earnedByAchievement] === true;
};

/**
 * What each slot shows, given what the save owns.
 *
 * The player's own pick wins (`save.equippedCosmetics`, made in the Collection), as long as the save still owns
 * it. Without a pick, an earned cosmetic wins over the slot's default. This used to be "first owned in catalog
 * order", and since every slot's default is owned from the start and listed first, the default always won —
 * so earning the Daily Bronze Crest or the Ascendant V title changed nothing a player could see,
 * anywhere. A reward nobody can see is not a reward. Later-listed earned cosmetics win over earlier
 * ones, which puts the newest thing they worked for in front of them.
 *
 * The card back follows the same rule. It was briefly kept on the classic until picked, which made an earned back
 * invisible unless the player went looking (`cosmetic-reachability.test.ts`). It is also not the whole board:
 * an element card draws its own back, so the earned back shows on unsuited cards, the loading deal and the
 * Collection.
 */
export const deriveCosmeticStates = (save: SaveData): CosmeticStateRow[] => {
    const equippedBySlot = new Map<CosmeticSlot, string>();
    for (const def of getCosmeticCatalogRows()) {
        if (!cosmeticIsOwned(save, def.id)) {
            continue;
        }
        const current = equippedBySlot.get(def.slot);
        const currentIsDefault = current !== undefined && COSMETIC_CATALOG[current as CosmeticId].defaultOwned === true;
        if (current === undefined || currentIsDefault || def.defaultOwned !== true) {
            equippedBySlot.set(def.slot, def.id);
        }
    }
    for (const [slot, id] of Object.entries(save.equippedCosmetics ?? {}) as [CosmeticSlot, CosmeticId | undefined][]) {
        if (id !== undefined && COSMETIC_CATALOG[id]?.slot === slot && cosmeticIsOwned(save, id)) {
            equippedBySlot.set(slot, id);
        }
    }

    return getCosmeticCatalogRows().map((def) => {
        const owned = cosmeticIsOwned(save, def.id);
        return {
            ...def,
            status: owned ? 'owned' : 'locked',
            equipped: owned && equippedBySlot.get(def.slot) === def.id
        };
    });
};

/*
 * Gen 215: `getCosmeticRows` was a second name for `deriveCosmeticStates`, the same alias
 * `getCosmeticCollectionRows` already is, and the Collection screen calls that one. Two names for
 * one function is how a caller ends up reading whichever it happened to find.
 */
export const getCosmeticCollectionRows = deriveCosmeticStates;

export const getOwnedCosmeticIds = (save: SaveData): CosmeticId[] =>
    deriveCosmeticStates(save)
        .filter((row) => row.status === 'owned')
        .map((row) => row.id);

export const getEquippedCosmeticId = (save: SaveData, slot: CosmeticSlot): CosmeticId | null =>
    deriveCosmeticStates(save).find((row) => row.slot === slot && row.equipped)?.id ?? null;

const CARD_BACK_ID_SET: ReadonlySet<string> = new Set(CARD_BACK_IDS);

export const isCardBackId = (value: unknown): value is CardBackId => typeof value === 'string' && CARD_BACK_ID_SET.has(value);

/** The back the board draws for an unsuited card: the player's pick if the save still owns it, else the classic. */
export const getEquippedCardBackId = (save: SaveData): CardBackId => {
    const id = getEquippedCosmeticId(save, 'card_back');
    return isCardBackId(id) ? id : 'card_back_classic';
};

/**
 * The save with `id` picked for its slot, or null when the save does not own it (a press on a locked card does
 * nothing). Picking what the slot already shows still records the pick, so a chosen classic stays chosen.
 */
export const equipCosmetic = (save: SaveData, id: CosmeticId): SaveData | null => {
    const def = COSMETIC_CATALOG[id];
    if (!def || !cosmeticIsOwned(save, id)) {
        return null;
    }
    return { ...save, equippedCosmetics: { ...save.equippedCosmetics, [def.slot]: id } };
};

/** Re-exported from meta-progression (implementation there avoids a circular import). */
export { getCosmeticTrackDefinitionRows as getCosmeticProgressTrackRows, getCosmeticTrackProgressSummary as getCosmeticTrackRows } from './meta-progression';
