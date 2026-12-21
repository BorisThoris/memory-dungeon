/**
 * The id lists `normalizeUnknownSaveData` checks against, read from src/shared (read-only). The save corpus
 * carries them so md-platform's own copies are held to them (`save-parity` fails on any drift).
 */
import { ACHIEVEMENT_IDS, DEFAULT_SETTINGS, RUN_HISTORY_SEED_CAP, SETTINGS_NUMERIC_RANGES } from '../../src/shared/save-data';
import { MUTATOR_IDS, SAVE_SCHEMA_VERSION } from '../../src/shared/contracts';
import { COSMETIC_IDS, COSMETIC_SLOTS } from '../../src/shared/cosmetic-ids';
import { HONOR_UNLOCK_IDS } from '../../src/shared/honor-unlock-ids';
import { ENDLESS_UNLOCK_TAG } from '../../src/shared/descent-record';
import { FEAT_IDS, FEAT_OPTION_IDS, featOptionTag, featTag } from '../../src/shared/feat-unlocks';
import { RELIC_IDS } from '../../src/shared/run-relic-rules';
import { AUTHORED_CHALLENGES } from '../../src/shared/authored-challenges';
import { STARTING_KITS, STARTING_KIT_ORDER } from '../../src/shared/starting-kit-rules';
import { KIT_MARK_STARTS } from '../../src/shared/kit-marks-rules';
import { MAX_DEPTH } from '../../src/shared/depth-rules';
import { DESCENT_ACTS } from '../../src/shared/floor-mutator-schedule';
import { DREAD_TIERS } from '../../src/shared/dread-rules';
import { RUN_INVENTORY_ITEM_IDS } from '../../src/shared/run-inventory-contracts';
import { MEMORIZE_SKIP_MOMENTUM_MAX } from '../../src/shared/memorize-skip-reward-rules';

export const saveCatalog = () => ({
    saveSchemaVersion: SAVE_SCHEMA_VERSION,
    runHistorySeedCap: RUN_HISTORY_SEED_CAP,
    achievementIds: [...ACHIEVEMENT_IDS],
    mutatorIds: [...MUTATOR_IDS],
    cosmeticIds: [...COSMETIC_IDS],
    cosmeticSlots: [...COSMETIC_SLOTS],
    honorUnlockIds: [...HONOR_UNLOCK_IDS],
    endlessUnlockTag: ENDLESS_UNLOCK_TAG,
    featTags: FEAT_IDS.map(featTag),
    featOptionTags: FEAT_OPTION_IDS.map(featOptionTag),
    relicIds: [...RELIC_IDS],
    authoredChallengeIds: AUTHORED_CHALLENGES.map((challenge) => challenge.id),
    startingKitOrder: [...STARTING_KIT_ORDER],
    startingKitIds: STARTING_KITS.map((kit) => kit.id),
    kitMarkStarts: [...KIT_MARK_STARTS],
    maxDepth: MAX_DEPTH,
    descentActIds: DESCENT_ACTS.map((act) => act.id),
    dreadTierIds: DREAD_TIERS.map((tier) => tier.id),
    runInventoryItemIds: [...RUN_INVENTORY_ITEM_IDS],
    memorizeSkipMomentumMax: MEMORIZE_SKIP_MOMENTUM_MAX,
    defaultSettings: DEFAULT_SETTINGS,
    settingsNumericRanges: SETTINGS_NUMERIC_RANGES
});

if (process.argv[1]?.endsWith('save-catalog.ts')) console.log(JSON.stringify(saveCatalog()));
