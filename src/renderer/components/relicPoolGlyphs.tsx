import type { ReactElement } from 'react';
import type { RelicPoolId } from '../../shared/relic-pool-rules';

/**
 * The relic pool's wares as drawings (rules 114, `relic-pool-rules.ts`): one small SVG per roster relic in the store's
 * 40x40 box and inks (`storeWareGlyphs.tsx` takes them in). Each is a token in its family's ink - trait relics in the
 * trait's colour, the rest in gold or parchment - with a mark for what it does. Placeholders a family's owner may
 * redraw: edit only your own relic's entry.
 */
const GOLD = '#e8b96a';
const GOLD_DARK = '#8a5a12';
const PARCHMENT = '#f1e3c4';
const INK = '#2a1e16';
/** The trait inks, as `tile-trait-rules.ts` keeps them readable (Stasis blue, Echo cyan). */
const HEAVY = '#9a8f86';
const CONDUIT = '#f2c94c';
const STASIS = '#2146fd';
const ECHO = '#5fe0e6';
const BLOOD = '#b3263a';

const token = (ink: string, mark: ReactElement): ReactElement => (
    <g>
        <ellipse cx="20" cy="34" fill={GOLD_DARK} rx="11" ry="2.4" />
        <circle cx="20" cy="20" fill={ink} r="12" stroke={INK} strokeOpacity="0.6" strokeWidth="1" />
        {mark}
        <circle cx="15" cy="14" fill="#ffffff" fillOpacity="0.45" r="1.6" />
    </g>
);

const line = (d: string, stroke = INK, width = 2): ReactElement => <path d={d} fill="none" stroke={stroke} strokeLinecap="round" strokeLinejoin="round" strokeWidth={width} />;

export const RELIC_POOL_GLYPHS: Readonly<Record<RelicPoolId, ReactElement>> = {
    heavy_mallet: token(HEAVY, <g>{line('M14 27 L24 17')}<rect fill={INK} height="6" rx="1" transform="rotate(-45 25 15)" width="10" x="20" y="12" /></g>),
    lead_apron: token(HEAVY, line('M15 13 L25 13 L27 29 L13 29 Z M17 13 L17 10 M23 13 L23 10')),
    conduit_lens: token(CONDUIT, <g><circle cx="20" cy="20" fill="none" r="6" stroke={INK} strokeWidth="2" />{line('M8 20 L14 20 M26 20 L32 20')}</g>),
    conduit_coil: token(CONDUIT, line('M12 20 C14 12 16 28 18 20 C20 12 22 28 24 20 C26 12 28 28 28 20')),
    stasis_anchor: token(STASIS, line('M20 11 L20 29 M14 24 C15 29 25 29 26 24 M16 14 L24 14', PARCHMENT)),
    stasis_seal: token(STASIS, <g><circle cx="20" cy="20" fill="none" r="6" stroke={PARCHMENT} strokeWidth="2" />{line('M20 16 L20 24 M16 20 L24 20', PARCHMENT)}</g>),
    echo_bell: token(ECHO, line('M14 26 C14 16 16 12 20 12 C24 12 26 16 26 26 Z M19 29 L21 29')),
    echo_drum: token(ECHO, line('M13 16 L27 16 L27 26 L13 26 Z M13 16 L27 26 M27 16 L13 26')),
    chalk_mark: token(PARCHMENT, line('M13 27 L27 13 M23 13 L27 13 L27 17', INK, 2.4)),
    whisper_coin: token(GOLD, line('M14 18 C17 15 23 15 26 18 M16 22 C18 20 22 20 24 22 M19 26 L21 26', GOLD_DARK)),
    spyglass: token(PARCHMENT, line('M12 26 L27 15 M25 13 L29 18', INK, 3)),
    cartographers_pin: token(PARCHMENT, <g>{line('M12 12 L28 12 L28 28 L12 28 Z', GOLD_DARK, 1.4)}<circle cx="13" cy="20" fill={BLOOD} r="2.4" /><circle cx="27" cy="20" fill={GOLD_DARK} r="2.4" /></g>),
    cornerstone: token(GOLD, line('M13 13 L13 27 L27 27', GOLD_DARK, 3)),
    keystone: token(GOLD, line('M15 13 L25 13 L23 27 L17 27 Z', GOLD_DARK, 2.2)),
    hot_streak: token(GOLD, line('M20 10 C26 17 25 22 22 25 C23 21 20 19 19 17 C18 21 14 23 16 28 C10 24 13 15 20 10 Z', BLOOD, 1.6)),
    blood_price: token(GOLD, <path d="M20 11 C24 17 26 21 26 24 C26 28 23 30 20 30 C17 30 14 28 14 24 C14 21 16 17 20 11 Z" fill={BLOOD} stroke={INK} strokeOpacity="0.6" strokeWidth="1" />),
    mend_thread: token(PARCHMENT, <g>{line('M12 28 C16 20 22 26 26 14', BLOOD, 1.8)}<rect fill={INK} height="2" rx="1" transform="rotate(-50 26 14)" width="9" x="22" y="13" /></g>),
    clean_sweep: token(PARCHMENT, line('M24 11 L17 23 M13 22 L21 26 L17 30 L11 27 Z', GOLD_DARK, 2)),
    // Rules 117, the wayfinding family: a needle across a dial, and a knotted cord.
    compass_needle: token(PARCHMENT, <g><circle cx="20" cy="20" fill="none" r="9" stroke={GOLD_DARK} strokeWidth="1.6" /><path d="M20 12 L22.5 20 L20 28 L17.5 20 Z" fill={BLOOD} stroke={INK} strokeOpacity="0.6" strokeWidth="1" /></g>),
    scouts_cord: token(PARCHMENT, <g>{line('M11 14 C16 12 18 20 20 20 C22 20 24 28 29 26', GOLD_DARK, 2)}<circle cx="20" cy="20" fill={INK} r="2.2" /></g>),
    // Rules 118: a plumb bob on its line, a mason's square, and a lodestone's pull.
    plumb_line: token(PARCHMENT, <g>{line('M20 9 L20 22', GOLD_DARK, 1.6)}<path d="M16 22 L24 22 L20 31 Z" fill={BLOOD} stroke={INK} strokeOpacity="0.6" strokeWidth="1" /></g>),
    masons_square: token(PARCHMENT, line('M12 12 L12 28 L28 28 M15 12 L15 25 L28 25', GOLD_DARK, 1.8)),
    lodestone: token(PARCHMENT, <g><path d="M13 14 C13 30 27 30 27 14" fill="none" stroke={BLOOD} strokeWidth="3" /><path d="M11 12 L15 12 M25 12 L29 12" stroke={INK} strokeWidth="2" /></g>),
    // Rules 119, the kindling family: a bellows' nozzle with a puff, a lit fuse, and a keg with its spark.
    bellows: token(PARCHMENT, <g><path d="M12 14 L24 18 L24 22 L12 26 Z" fill={GOLD_DARK} stroke={INK} strokeOpacity="0.6" strokeWidth="1" />{line('M24 20 L29 20', INK, 1.6)}<circle cx="31" cy="20" fill={BLOOD} r="1.6" /></g>),
    fuse_cord: token(PARCHMENT, <g>{line('M10 28 C14 20 20 30 24 20 C26 15 27 13 28 12', GOLD_DARK, 1.8)}<circle cx="29" cy="11" fill={BLOOD} r="2.2" /></g>),
    powder_keg: token(PARCHMENT, <g><rect fill={GOLD_DARK} height="14" rx="3" stroke={INK} strokeOpacity="0.6" strokeWidth="1" width="12" x="14" y="16" />{line('M14 21 L26 21 M14 25 L26 25', INK, 1)}{line('M20 16 L23 11', INK, 1.4)}<circle cx="24" cy="10" fill={BLOOD} r="1.8" /></g>),
    // Rules 120, the workshop family: a jeweler's loupe over a glint, a spade's blade, and an almanac's open pages.
    jewelers_loupe: token(PARCHMENT, <g><circle cx="18" cy="18" fill="none" r="6" stroke={GOLD_DARK} strokeWidth="2.4" />{line('M22 22 L28 28', INK, 2.4)}<circle cx="18" cy="18" fill={BLOOD} r="1.6" /></g>),
    gravediggers_spade: token(PARCHMENT, <g>{line('M20 10 L20 22', INK, 2)}{line('M17 10 L23 10', INK, 2)}<path d="M15 22 L25 22 L24 28 C22 31 18 31 16 28 Z" fill={GOLD_DARK} stroke={INK} strokeOpacity="0.6" strokeWidth="1" /></g>),
    almanac: token(PARCHMENT, <g><path d="M11 14 C15 12 18 13 20 15 C22 13 25 12 29 14 L29 27 C25 25 22 26 20 28 C18 26 15 25 11 27 Z" fill={GOLD} stroke={INK} strokeOpacity="0.6" strokeWidth="1" />{line('M20 15 L20 28', INK, 1.2)}{line('M13 18 L18 18 M22 18 L27 18 M13 21 L18 21 M22 21 L27 21', GOLD_DARK, 1)}</g>),
    // Rules 123 (built as 121), the loom family: two cords tied in a knot, a pendulum on its thread, and a surveyor's chain between two pins.
    kinship_knot: token(PARCHMENT, <g>{line('M10 14 C16 14 18 26 24 26 C28 26 30 22 30 20', GOLD_DARK, 2)}{line('M10 26 C16 26 18 14 24 14 C28 14 30 18 30 20', BLOOD, 2)}</g>),
    pendulum: token(PARCHMENT, <g>{line('M14 10 L26 10', INK, 1.6)}{line('M20 10 L24 25', GOLD_DARK, 1.4)}<circle cx="24.5" cy="27" fill={BLOOD} r="3" stroke={INK} strokeOpacity="0.6" strokeWidth="1" /></g>),
    surveyors_chain: token(PARCHMENT, <g>{line('M12 20 L28 20', GOLD_DARK, 1.2)}{[15, 20, 25].map((x) => <circle cx={x} cy="20" fill="none" key={x} r="2" stroke={GOLD_DARK} strokeWidth="1.2" />)}<circle cx="10" cy="20" fill={BLOOD} r="2" /><circle cx="30" cy="20" fill={BLOOD} r="2" /></g>),
    // Rules 126, the harvest family: a scythe's long blade, a sickle's crescent, and a gleaner's basket with a sheaf.
    scythe: token(PARCHMENT, <g>{line('M14 30 L24 10', INK, 1.8)}<path d="M24 10 C18 9 12 12 10 17 C15 14 20 13 24 13 Z" fill={GOLD_DARK} stroke={INK} strokeOpacity="0.6" strokeWidth="1" /></g>),
    sickle: token(PARCHMENT, <g><path d="M14 12 C26 10 30 24 20 26 C26 21 23 14 14 12 Z" fill={GOLD_DARK} stroke={INK} strokeOpacity="0.6" strokeWidth="1" />{line('M20 26 L16 31', BLOOD, 2.4)}</g>),
    gleaners_basket: token(PARCHMENT, <g>{line('M17 20 L15 10 M20 20 L20 9 M23 20 L25 10', GOLD_DARK, 1.4)}<path d="M12 20 L28 20 L25 30 L15 30 Z" fill={GOLD} stroke={INK} strokeOpacity="0.6" strokeWidth="1" />{line('M13 24 L27 24', BLOOD, 1)}</g>),
    // Rules 127, the forge family: a flint striking a spark, an anvil, and a pair of tongs.
    flint: token(PARCHMENT, <g><path d="M12 26 L18 14 L26 18 L22 28 Z" fill={INK} fillOpacity="0.75" stroke={INK} strokeOpacity="0.6" strokeWidth="1" />{line('M26 14 L30 10 M27 18 L31 17 M24 11 L25 7', GOLD, 1.4)}</g>),
    anvil: token(PARCHMENT, <g><path d="M9 15 L29 15 L29 18 L24 20 L24 24 L27 28 L13 28 L16 24 L16 20 L11 19 Z" fill={GOLD_DARK} stroke={INK} strokeOpacity="0.6" strokeWidth="1" />{line('M20 12 L20 9', BLOOD, 1.6)}</g>),
    quench_tongs: token(PARCHMENT, <g>{line('M11 30 L21 16 L27 10', INK, 1.8)}{line('M15 30 L22 18 L29 13', INK, 1.8)}<circle cx="28" cy="11" fill={BLOOD} r="2.4" /></g>)
};
