import type { RelicId, RunState } from '../../shared/contracts';
import { relicDefinition, relicRank } from '../../shared/run-relic-rules';
import { isRankedOffer, rarityOfRank } from '../../shared/rarity-rank-rules';
import { isSnowballRelicId, snowballRelicTitle } from '../../shared/snowball-relic-rules';
import { relicRarity, type RelicRarity } from '../../shared/stop-choice-rules';

/** The rarity a held relic was found at: a ranked one's rank from rules 116 (`rarity-rank-rules.ts`), else the shelf's. */
export const heldRelicRarity = (run: RunState, id: RelicId): RelicRarity =>
    isRankedOffer(run, id) ? rarityOfRank(relicRank(run, id)) : relicRarity(id, run.runRulesVersion);

/** A held relic's name on the build rail, awakened names included. */
export const heldRelicTitle = (run: RunState, id: RelicId): string =>
    isSnowballRelicId(id) ? snowballRelicTitle(run, id, relicDefinition(id).title) : relicDefinition(id).title;
