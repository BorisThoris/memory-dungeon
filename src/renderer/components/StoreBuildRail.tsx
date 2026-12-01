import type { ReactElement } from 'react';
import type { RelicId, RunState } from '../../shared/contracts';
import { tr } from '../../shared/i18n';
import { canSellRelic } from '../../shared/run-store-rules';
import { heldRelicIds, relicDefinition, relicRank, RELIC_SLOTS } from '../../shared/run-relic-rules';
import { isRankedOffer, rarityOfRank } from '../../shared/rarity-rank-rules';
import { isSnowballRelicId, snowballRelicTitle } from '../../shared/snowball-relic-rules';
import { relicRarity, relicSellValue, type RelicRarity } from '../../shared/stop-choice-rules';
import { STORE_LOOK_COPY } from '../copy/storeLook';
import { STORE_SHEET_COPY } from '../copy/storeSheet';
import StoreRelicArt from './StoreRelicArt';
import styles from './StoreLook.module.css';

/** The rarity a held relic was found at: a ranked one's rank from rules 116 (`rarity-rank-rules.ts`), else the shelf's. */
export const heldRelicRarity = (run: RunState, id: RelicId): RelicRarity =>
    isRankedOffer(run, id) ? rarityOfRank(relicRank(run, id)) : relicRarity(id, run.runRulesVersion);

export const heldRelicTitle = (run: RunState, id: RelicId): string =>
    isSnowballRelicId(id) ? snowballRelicTitle(run, id, relicDefinition(id).title) : relicDefinition(id).title;

/**
 * **The build rail** (ST-7): the relics the run holds, one framed slot each, always in view at the top of the stop.
 * A bought relic flies into its slot (`StoreVault`), and each slot sells its relic for half what was paid (rules 113).
 */
const StoreBuildRail = ({ run, onSell, landing }: { run: RunState; onSell?: (id: RelicId) => void; landing: RelicId | null }): ReactElement => {
    const held = heldRelicIds(run);
    const empty = Math.max(0, RELIC_SLOTS - held.length);
    return (
        <section aria-label={STORE_LOOK_COPY.railTitle} className={styles.rail} data-testid="store-held">
            <div className={styles.railHead}>
                <h3>{STORE_LOOK_COPY.railTitle}</h3>
                <span>{STORE_LOOK_COPY.railSlots(held.length, RELIC_SLOTS)}</span>
                {held.length > 0 && onSell ? <span className={styles.railHint}>{STORE_SHEET_COPY.sellHint}</span> : null}
            </div>
            <ol className={styles.railSlots}>
                {held.map((id) => {
                    const title = heldRelicTitle(run, id);
                    return (
                        <li className={styles.slot} data-landing={landing === id ? 'true' : undefined} data-testid={`store-held-${id}`} key={id}>
                            <span data-rail-art={id}><StoreRelicArt id={id} rarity={heldRelicRarity(run, id)} size="rail" /></span>
                            <span className={styles.slotName}>{title}</span>
                            {onSell ? (
                                <button aria-label={tr`Sell ${relicDefinition(id).title} for ${relicSellValue(run, id)} gold`} data-testid={`store-sell-${id}`}
                                    disabled={!canSellRelic(run, id)} type="button" onClick={() => onSell(id)}>
                                    {STORE_LOOK_COPY.sell} <span className={styles.tagInline}>{STORE_LOOK_COPY.priceTag(relicSellValue(run, id))}</span>
                                </button>
                            ) : null}
                        </li>
                    );
                })}
                {Array.from({ length: empty }, (_, index) => (
                    <li className={styles.slot} data-empty="true" key={`empty-${index}`}>
                        <span className={styles.emptyFrame} aria-hidden="true" />
                        <span className={styles.slotName}>{STORE_LOOK_COPY.railEmptySlot}</span>
                    </li>
                ))}
            </ol>
        </section>
    );
};

export default StoreBuildRail;
