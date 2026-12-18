export const COSMETIC_IDS = [
    'title_seeker',
    'crest_lantern',
    'card_back_classic',
    'crest_daily_bronze',
    'title_ascendant_v',
    // The feats' titles (`feat-unlocks.ts`, DGE-024).
    'title_twelve_held',
    'title_warden_feller',
    'title_alchemist',
    'title_mason',
    'title_encore',
    'title_ring_walker',
    'title_night_watch',
    'title_hallbreaker',
    'title_map_burner',
    'title_unmasker',
    'title_doorwarden',
    'title_chartwright',
    'title_deep_doorwarden',
    'title_deep_chartwright',
    'title_abyssal',
    'title_lockkeeper',
    'title_second_board',
    'title_known',
    'title_early_riser',
    'title_spiral_breaker',
    'title_hollow_stone',
    'title_vault_keeper',
    'title_draughtsman',
    'title_second_take',
    'title_tracker',
    'title_giantsbane',
    'title_sandcatcher',
    'title_weathered',
    'title_confluent',
    'title_past_the_gate',
    // The authored challenges' titles (`authored-challenges.ts`): variety only, read off the completed list.
    'title_vowbound',
    'title_lightless',
    'title_trialmaster',
    // The earned card backs (gap 8 of the 2026-12-15 competitor refresh): each one an achievement's, variety only.
    'card_back_lantern_moth',
    'card_back_ember_crown',
    'card_back_keepers_keys',
    'card_back_cartographer_astrolabe',
    'card_back_warden_seal',
    'card_back_abyss_serpent'
] as const;

export type CosmeticId = (typeof COSMETIC_IDS)[number];

/** Every card back, the classic first: the ids the board's art (`cardBackArt.ts`) and the save's pick know. */
export const CARD_BACK_IDS = [
    'card_back_classic',
    'card_back_lantern_moth',
    'card_back_ember_crown',
    'card_back_keepers_keys',
    'card_back_cartographer_astrolabe',
    'card_back_warden_seal',
    'card_back_abyss_serpent'
] as const satisfies readonly CosmeticId[];

export type CardBackId = (typeof CARD_BACK_IDS)[number];


/** The slots, in the order the save's picks are read (`save-data.ts`). The type is `CosmeticSlot` in `contracts.ts`. */
export const COSMETIC_SLOTS = ['title', 'crest', 'card_back'] as const;

/**
 * A cosmetic's slot read from its id's prefix, for the save's normalizer, which cannot import the catalog (it would
 * close an import cycle through `meta-progression.ts`). `cosmetics.test.ts` holds it to the catalog's own `slot`.
 */
export const cosmeticSlotOfId = (id: string): (typeof COSMETIC_SLOTS)[number] | null => {
    if (!(COSMETIC_IDS as readonly string[]).includes(id)) return null;
    if (id.startsWith('card_back_')) return 'card_back';
    if (id.startsWith('crest_')) return 'crest';
    if (id.startsWith('title_')) return 'title';
    return null;
};
