import type { ReactElement } from 'react';
import type { StoreItemId } from '../../shared/run-store-rules';
import type { RelicRarity } from '../../shared/stop-choice-rules';
import { relicArtUrl } from '../assets/ui/relics/relicArt';
import { wareArtUrl } from '../assets/ui/wares/wareArt';
import { storeWareGlyph } from './storeWareGlyphs';
import styles from './StoreLook.module.css';

/** Pips a rarity frame wears: its count says the rarity without its colour (one, two, three, like the trait marks). */
const RARITY_PIPS: Readonly<Record<RelicRarity, number>> = { common: 1, uncommon: 2, rare: 3 };

/**
 * A relic as an object in its rarity's frame (ST-7). The frame says the rarity three ways, so no player needs the
 * colour: its shape (common a plain square, uncommon cut corners, rare a doubled border with corner studs), its pips
 * (one, two, three) and its colour (stone, sky blue, amber, apart for every common colour vision). The painting is
 * the relic's (`relicArt.ts`), or a store tool's (`wareArt.ts`, the starting kits' peek, bomb and miss); anything
 * without one shows its drawn glyph in the same frame.
 */
const StoreRelicArt = ({ id, rarity, size = 'offer' }: { id: StoreItemId; rarity: RelicRarity | undefined; size?: 'offer' | 'rail' }): ReactElement => {
    const url = relicArtUrl(id) ?? wareArtUrl(id);
    const tier = rarity ?? 'common';
    return (
        <span aria-hidden="true" className={styles.frame} data-rarity={tier} data-size={size} data-art={url ? 'painted' : 'glyph'}>
            {url ? <img alt="" className={styles.art} decoding="async" draggable={false} src={url} />
                : <svg className={styles.art} viewBox="0 0 40 40">{storeWareGlyph(id)}</svg>}
            <span className={styles.pips}>{Array.from({ length: RARITY_PIPS[tier] }, (_, index) => <i key={index} />)}</span>
        </span>
    );
};

export default StoreRelicArt;
