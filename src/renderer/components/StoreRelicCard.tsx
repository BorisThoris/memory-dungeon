import type { MouseEvent, ReactElement } from 'react';
import type { RelicId, RunState } from '../../shared/contracts';
import { tr } from '../../shared/i18n';
import type { StoreOfferRow } from '../../shared/run-store-rules';
import { isRelicId, relicDefinition } from '../../shared/run-relic-rules';
import { awakeningDefinition, relicAwakens } from '../../shared/snowball-relic-rules';
import { canSetAsideRelic } from '../../shared/stop-choice-rules';
import { COMPONENT_PROSE } from '../copy/componentProse';
import { STORE_LOOK_COPY } from '../copy/storeLook';
import { RELIC_RARITY_LABEL, STORE_SHEET_COPY } from '../copy/storeSheet';
import StoreRelicArt from './StoreRelicArt';
import { storeWhatIf } from './storeWhatIf';
import campStyles from './Camp.module.css';
import styles from './StoreLook.module.css';

interface StoreRelicCardProps {
    run: RunState;
    row: StoreOfferRow;
    /** Ties the button to the row's text for a screen reader. */
    bodyId: string;
    onBuy: (row: StoreOfferRow, event: MouseEvent<HTMLButtonElement>) => void;
    onSetAside?: (id: RelicId) => void;
}

/** Why a row cannot be bought, said under its text (the reasons `storeOffer` gives). */
const blockedLine = (row: StoreOfferRow): string =>
    row.blocked === 'gold' ? tr`Need ${row.goldShortfall} more gold`
        : row.blocked === 'full' ? COMPONENT_PROSE.storeVaultYouHoldAllThe
        : row.blocked === 'max_rank' ? COMPONENT_PROSE.storeVaultFullyUpgradedForThis
        : row.blocked === 'no_bank' ? COMPONENT_PROSE.storeVaultThisModeHasNo
        : row.blocked === 'owned' ? tr.s('Already owned')
        : row.blocked === 'slots' ? tr.s('Your four slots are full')
        : ' ';

/**
 * A shelf relic as an object for sale (ST-7, rules 113 and later): its painting in its rarity's frame, a price tag,
 * the synergy line when it works with a relic the run holds (`worksWith`, rules 113), the what-if line when the run's
 * record settles one (`storeWhatIf.ts`), and one verb per button: Buy, Set aside.
 */
const StoreRelicCard = ({ run, row, bodyId, onBuy, onSetAside }: StoreRelicCardProps): ReactElement => {
    const whatIf = isRelicId(row.id) ? storeWhatIf(run, row.id) : null;
    const buyLabel = row.blocked === 'max_rank' ? tr.s('Max rank') : row.blocked === 'owned' ? tr.s('Owned') : row.blocked === 'slots' ? tr.s('No slot') : STORE_LOOK_COPY.buy;
    return (
        <article className={`${campStyles.card} ${styles.offer}`} data-maxed={row.blocked === 'max_rank'} data-rarity={row.rarity}
            data-set-aside={row.setAside === true} data-synergy={row.worksWith ? 'true' : undefined} data-testid={`store-row-${row.id}`}>
            <div className={styles.offerHead}>
                <span data-offer-art={row.id}><StoreRelicArt id={row.id} rarity={row.rarity} /></span>
                <div className={styles.offerTitle}>
                    <h4>{row.title}</h4>
                    <div className={campStyles.chips} data-testid={`store-chips-${row.id}`}>
                        {row.rarity ? <span className={campStyles.chip} data-rarity={row.rarity}>{RELIC_RARITY_LABEL[row.rarity]}</span> : null}
                        {row.returned ? <span className={campStyles.chip} data-note="aside">{STORE_SHEET_COPY.setAsideLast}</span> : null}
                        {row.setAside ? <span className={campStyles.chip} data-note="aside">{STORE_SHEET_COPY.setAsideNext}</span> : null}
                    </div>
                </div>
                <span className={styles.priceTag} data-testid={`store-price-${row.id}`} data-short={row.blocked === 'gold' ? 'true' : undefined}>
                    {STORE_LOOK_COPY.priceTag(row.price)}
                </span>
            </div>
            {row.worksWith ? (
                <p className={styles.synergy} data-testid={`store-works-${row.id}`}>
                    <span aria-hidden="true" className={styles.synergyMark}>⟡</span>{STORE_LOOK_COPY.synergy(relicDefinition(row.worksWith).title)}
                </p>
            ) : null}
            <p id={bodyId}>{row.body}{relicAwakens(run, row.id) ? ` ${awakeningDefinition(row.id).mark}` : null}</p>
            {whatIf ? <p className={styles.whatIf} data-testid={`store-what-if-${row.id}`}>{whatIf}</p> : null}
            <span className={campStyles.blocked}>{blockedLine(row)}</span>
            <div className={campStyles.rowActions}>
                <button aria-describedby={bodyId} aria-label={STORE_SHEET_COPY.buyAriaLabel(row)} data-testid={`store-buy-${row.id}`}
                    disabled={row.blocked !== null} type="button" onClick={(event) => onBuy(row, event)}>
                    {buyLabel}
                </button>
                {onSetAside && isRelicId(row.id) && canSetAsideRelic(row.id) ? (
                    <button aria-label={row.setAside ? tr`Take back ${row.title}: it stays on this shelf only` : tr`Set aside ${row.title} for the next stop`}
                        aria-pressed={row.setAside === true} data-testid={`store-set-aside-${row.id}`} type="button"
                        onClick={() => onSetAside(row.id as RelicId)}>
                        {STORE_LOOK_COPY.setAside}
                    </button>
                ) : null}
            </div>
        </article>
    );
};

export default StoreRelicCard;
