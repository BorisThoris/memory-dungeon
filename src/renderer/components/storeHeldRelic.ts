import type { RelicId, RunState } from '../../shared/contracts';
import { heldRelicRarityOf } from '../../shared/playtest-report';
import { relicDefinition } from '../../shared/run-relic-rules';
import { isSnowballRelicId, snowballRelicTitle } from '../../shared/snowball-relic-rules';
import type { RelicRarity } from '../../shared/stop-choice-rules';

/** The rarity a held relic was found at: a ranked one's rank from rules 116 (`rarity-rank-rules.ts`), else the shelf's. */
export const heldRelicRarity = (run: RunState, id: RelicId): RelicRarity => heldRelicRarityOf(run, id);

/** A held relic's name on the build rail, awakened names included. */
export const heldRelicTitle = (run: RunState, id: RelicId): string =>
    isSnowballRelicId(id) ? snowballRelicTitle(run, id, relicDefinition(id).title) : relicDefinition(id).title;
