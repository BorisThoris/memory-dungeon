import type { ReactElement } from 'react';
import type { StoreItemId } from '../../shared/run-store-rules';
import { RELIC_POOL_GLYPHS } from './relicPoolGlyphs';

/**
 * The wares as drawings. When a thing is in stock it is *there*, drawn on its shelf or on the
 * counter; when it is not, the shelf is bare. Each is a small hand-set SVG in a 40x40 box in the
 * room's own inks - gold, cyan, parchment - so a ware reads as an object in the painting and not
 * as a button on it. The ring around it is gone; a lit glint under it and a thin outline on hover
 * or focus are all the chrome there is (`Camp.module.css`).
 */
const GOLD = '#e8b96a';
const GOLD_DARK = '#8a5a12';
const PARCHMENT = '#f1e3c4';
const CYAN = '#8fdcff';
const INK = '#2a1e16';

const glyphs: Partial<Record<StoreItemId, ReactElement>> = {
    miss: (
        <g>
            <ellipse cx="20" cy="30" fill={GOLD_DARK} rx="12" ry="4" />
            <ellipse cx="20" cy="27" fill={GOLD} rx="12" ry="4" stroke={GOLD_DARK} strokeWidth="1" />
            <ellipse cx="18" cy="21" fill={GOLD} rx="11" ry="4" stroke={GOLD_DARK} strokeWidth="1" />
            <ellipse cx="21" cy="15" fill={GOLD} rx="10" ry="4" stroke={GOLD_DARK} strokeWidth="1" />
            <ellipse cx="21" cy="13.5" fill="#fff1c2" rx="4" ry="1.4" />
        </g>
    ),
    peek: (
        <g>
            <path d="M20 4 L29 16 L26 33 L14 33 L11 16 Z" fill={CYAN} fillOpacity="0.85" stroke="#d9f4ff" strokeWidth="1" />
            <path d="M20 4 L20 33" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="1" />
            <path d="M11 16 L20 12 L29 16" fill="none" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="1" />
            <rect fill={GOLD_DARK} height="4" rx="1" width="18" x="11" y="33" />
        </g>
    ),
    shuffle: (
        <g>
            <path d="M20 5 L20 33" stroke={GOLD} strokeWidth="2" />
            <path d="M8 12 L32 12" stroke={GOLD} strokeWidth="1.6" />
            <path d="M8 12 L4 22 L12 22 Z" fill="none" stroke={GOLD} strokeWidth="1.2" />
            <path d="M32 12 L28 22 L36 22 Z" fill="none" stroke={GOLD} strokeWidth="1.2" />
            <ellipse cx="8" cy="22" fill={GOLD} rx="4.5" ry="1.6" />
            <ellipse cx="32" cy="22" fill={GOLD} rx="4.5" ry="1.6" />
            <rect fill={GOLD_DARK} height="3" rx="1" width="14" x="13" y="33" />
        </g>
    ),
    bomb: (
        <g>
            <path d="M12 8 C10 4 30 4 28 8 L30 24 C32 30 8 30 10 24 Z" fill={GOLD} stroke={GOLD_DARK} strokeWidth="1" />
            <ellipse cx="20" cy="27" fill={GOLD_DARK} rx="11" ry="2.4" />
            <rect fill={GOLD_DARK} height="6" rx="1.5" width="4" x="18" y="2" />
            <circle cx="20" cy="31" fill={GOLD_DARK} r="1.8" />
        </g>
    ),
    // The trait charges (rules 115): a broom with two cards before it; a stylus over a card.
    sweep: (
        <g>
            <path d="M30 4 L18 22" stroke={GOLD_DARK} strokeWidth="2" />
            <path d="M18 22 L11 25 L7 34 L16 30 L19 23 Z" fill={GOLD} stroke={GOLD_DARK} strokeWidth="1" />
            <rect fill={PARCHMENT} height="9" rx="1" stroke={INK} strokeWidth="0.8" width="6" x="24" y="26" />
            <rect fill={PARCHMENT} height="9" rx="1" stroke={INK} strokeWidth="0.8" width="6" x="31" y="24" />
        </g>
    ),
    inscribe: (
        <g>
            <rect fill={PARCHMENT} height="24" rx="2" stroke={INK} strokeWidth="1" width="17" x="6" y="10" />
            <path d="M10 26 L18 26 M10 21 L14 21" stroke={INK} strokeWidth="1.2" />
            <path d="M21 23 L33 9 L36 12 L24 26 L20 27 Z" fill={GOLD} stroke={GOLD_DARK} strokeWidth="1" />
            <circle cx="14" cy="16" fill={CYAN} r="2" />
        </g>
    ),
    deep_pockets: (
        <g>
            <path d="M6 10 Q20 6 34 10 L34 30 Q20 26 6 30 Z" fill={PARCHMENT} stroke={INK} strokeWidth="1" />
            <path d="M20 8 L20 28" stroke={INK} strokeOpacity="0.5" strokeWidth="1" />
            <path d="M10 15 L17 14 M10 19 L17 18 M10 23 L17 22 M23 14 L30 15 M23 18 L30 19 M23 22 L30 23" stroke={INK} strokeOpacity="0.6" strokeWidth="1" />
            <circle cx="12" cy="9" fill={GOLD} r="2.2" />
        </g>
    ),
    gilded_chain: (
        <g>
            <path d="M14 8 L14 12 Q10 14 10 20 L10 32 Q10 35 13 35 L27 35 Q30 35 30 32 L30 20 Q30 14 26 12 L26 8 Z" fill="#3c2412" stroke={GOLD_DARK} strokeWidth="1" />
            <rect fill={GOLD} height="3" rx="1" width="14" x="13" y="6" />
            <path d="M14 22 Q20 26 26 22 L26 32 L14 32 Z" fill={GOLD} fillOpacity="0.9" />
            <circle cx="16" cy="17" fill="#ffffff" fillOpacity="0.35" r="1.5" />
        </g>
    ),
    long_look: (
        <g>
            <path d="M16 6 L24 6 L27 12 L13 12 Z" fill={GOLD_DARK} />
            <rect fill="#ffe9b0" fillOpacity="0.85" height="16" rx="2" stroke={GOLD_DARK} strokeWidth="1" width="14" x="13" y="12" />
            <path d="M20 16 C22 20 22 24 20 26 C18 24 18 20 20 16 Z" fill="#ffb347" />
            <rect fill={GOLD_DARK} height="3" rx="1" width="16" x="12" y="28" />
            <path d="M20 2 L20 6" stroke={GOLD_DARK} strokeWidth="1.5" />
        </g>
    ),
    tallow_candle: (
        <g>
            <rect fill={PARCHMENT} height="18" rx="2" stroke={GOLD_DARK} strokeWidth="1" width="8" x="16" y="14" />
            <path d="M20 4 C24 9 24 12 20 14 C16 12 16 9 20 4 Z" fill="#ffb347" />
            <path d="M20 8 C21.5 10 21.5 12 20 13 C18.5 12 18.5 10 20 8 Z" fill="#fff1c2" />
            <ellipse cx="20" cy="33" fill={GOLD_DARK} rx="9" ry="2.4" />
        </g>
    ),
    misers_purse: (
        <g>
            <ellipse cx="20" cy="34" fill={GOLD_DARK} rx="11" ry="2.2" />
            <path d="M14 12 Q8 18 9 26 Q10 33 20 33 Q30 33 31 26 Q32 18 26 12 Z" fill="#6b3f1e" stroke={GOLD_DARK} strokeWidth="1" />
            <path d="M13 12 Q20 15 27 12" fill="none" stroke={GOLD} strokeWidth="1.6" />
            <ellipse cx="20" cy="9" fill={GOLD} rx="4.5" ry="3" stroke={GOLD_DARK} strokeWidth="1" />
            <path d="M14 22 Q15 18 18 17" fill="none" stroke="#ffffff" strokeOpacity="0.3" strokeWidth="1.2" />
        </g>
    ),
    // The relics that grow (`snowball-relic-rules.ts`): a Heart in its element's ink, and five trinkets.
    cinder_heart: heartGlyph('#ff8a2a', <path d="M20 4 C24 8 23 11 20 13 C17 11 16 8 20 4 Z" fill="#ffd278" />),
    tide_heart: heartGlyph('#5fd8ff', <path d="M12 21 Q16 18 20 21 Q24 24 28 21" fill="none" stroke="#c8f5ff" strokeWidth="1.6" />),
    moss_heart: heartGlyph('#8ef05a', <path d="M20 13 C20 8 24 5 28 5 C28 9 25 12 20 13 Z" fill="#3f7a2a" />),
    bone_heart: heartGlyph('#e8e2d0', <path d="M17 15 L19 20 L16 24 M24 17 L22 22" fill="none" stroke="#8c8470" strokeWidth="1.2" />),
    minted_halo: (
        <g>
            <ellipse cx="20" cy="34" fill={GOLD_DARK} rx="9" ry="2" />
            <ellipse cx="20" cy="10" fill="none" rx="10" ry="3.5" stroke={GOLD} strokeWidth="2.2" />
            <circle cx="20" cy="24" fill={GOLD} r="8" stroke={GOLD_DARK} strokeWidth="1" />
            <circle cx="20" cy="24" fill="none" r="5" stroke={GOLD_DARK} strokeOpacity="0.6" strokeWidth="1" />
            <circle cx="17" cy="21" fill="#fff1c2" r="1.4" />
        </g>
    ),
    frenzy_dial: (
        <g>
            <rect fill={GOLD_DARK} height="3" rx="1" width="18" x="11" y="32" />
            <circle cx="20" cy="20" fill={INK} r="12" stroke={GOLD} strokeWidth="2" />
            <path d="M11 20 L13 20 M13.6 13.6 L15 15 M20 11 L20 13 M26.4 13.6 L25 15 M29 20 L27 20" stroke={PARCHMENT} strokeWidth="1.2" />
            <path d="M20 20 L28 15" stroke="#ff8a2a" strokeLinecap="round" strokeWidth="2" />
            <circle cx="20" cy="20" fill={GOLD} r="1.8" />
        </g>
    ),
    glass_crown: (
        <g>
            <ellipse cx="20" cy="33" fill={GOLD_DARK} rx="11" ry="2.2" />
            <path d="M8 30 L8 14 L14 21 L20 9 L26 21 L32 14 L32 30 Z" fill="#bfe9ff" fillOpacity="0.8" stroke="#ffffff" strokeLinejoin="round" strokeWidth="1" />
            <path d="M8 26 L32 26" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="1" />
            <path d="M20 13 L20 24" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="1" />
        </g>
    ),
    interest_coin: (
        <g>
            <ellipse cx="20" cy="31" fill={GOLD_DARK} rx="11" ry="4" />
            <ellipse cx="20" cy="28" fill={GOLD} rx="11" ry="4" stroke={GOLD_DARK} strokeWidth="1" />
            <ellipse cx="20" cy="22" fill={GOLD} rx="11" ry="4" stroke={GOLD_DARK} strokeWidth="1" />
            <path d="M20 16 L20 5 M15 10 L20 5 L25 10" fill="none" stroke={CYAN} strokeLinecap="round" strokeWidth="2" />
            <ellipse cx="20" cy="20.5" fill="#fff1c2" rx="4" ry="1.3" />
        </g>
    ),
    // Second Wind (rules 109): a breath curling up off a stone, the miss it lets go.
    second_wind: (
        <g>
            <ellipse cx="20" cy="33" fill={GOLD_DARK} rx="10" ry="3" />
            <path d="M12 31 Q20 26 28 31 Z" fill={PARCHMENT} stroke={INK} strokeOpacity="0.5" strokeWidth="1" />
            <path d="M14 25 C8 20 12 12 19 14 C24 15 23 21 19 20" fill="none" stroke={CYAN} strokeLinecap="round" strokeWidth="2.2" />
            <path d="M21 22 C27 19 30 12 25 8 C22 6 18 8 20 11" fill="none" stroke={CYAN} strokeLinecap="round" strokeOpacity="0.75" strokeWidth="1.8" />
            <circle cx="26" cy="15" fill="#ffffff" fillOpacity="0.6" r="1.2" />
        </g>
    ),
    // Gambler's Purse (rules 112): a tied pouch, two coins spilling one way and one the other - two won for one lost.
    gamblers_purse: (
        <g>
            <ellipse cx="20" cy="34" fill={GOLD_DARK} rx="11" ry="2.4" />
            <path d="M13 14 C8 20 8 31 20 32 C32 31 32 20 27 14 Z" fill={PARCHMENT} stroke={INK} strokeOpacity="0.6" strokeWidth="1" />
            <path d="M14 14 L26 14 L24 10 L16 10 Z" fill={PARCHMENT} stroke={INK} strokeOpacity="0.6" strokeWidth="1" />
            <path d="M14.5 14.5 L25.5 14.5" stroke={GOLD_DARK} strokeWidth="1.6" />
            <circle cx="9" cy="9" fill={GOLD} r="3" stroke={GOLD_DARK} strokeWidth="0.8" />
            <circle cx="6" cy="15" fill={GOLD} r="2.6" stroke={GOLD_DARK} strokeWidth="0.8" />
            <circle cx="33" cy="10" fill={INK} r="2.6" stroke={CYAN} strokeWidth="1" />
            <path d="M17 22 L23 22 M20 19 L20 25" stroke={GOLD_DARK} strokeLinecap="round" strokeWidth="1.6" />
        </g>
    )
};

/** A Heart relic: a heart-cut gem in its element's ink, with the element's mark on it. */
function heartGlyph(ink: string, mark: ReactElement): ReactElement {
    return (
        <g>
            <ellipse cx="20" cy="35" fill={GOLD_DARK} rx="9" ry="2" />
            <path d="M20 33 C8 25 6 17 10 13 C14 9 19 11 20 15 C21 11 26 9 30 13 C34 17 32 25 20 33 Z" fill={ink} stroke={INK} strokeOpacity="0.6" strokeWidth="1" />
            {mark}
            <circle cx="14" cy="16" fill="#ffffff" fillOpacity="0.5" r="1.6" />
        </g>
    );
}

/** The drawing for a ware, in a 40x40 viewBox. */
export const storeWareGlyph = (id: StoreItemId): ReactElement => glyphs[id] ?? (RELIC_POOL_GLYPHS as Partial<Record<StoreItemId, ReactElement>>)[id] ?? <circle cx="20" cy="20" r="12" fill={CYAN} />;
