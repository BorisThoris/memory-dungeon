import type { MutatorId, RealmId, TileSuit } from '../../shared/contracts';
import type { BlueprintId } from '../../shared/boss-reward-rules';
import type { ClassicRunVowId } from '../../shared/classic-run-setup';
import type { DepthRungId } from '../../shared/depth-rules';

/**
 * The ink-and-paper glyphs' path data (authored assets plan 2026-12-16, batch H): every mark the
 * Codex, Inventory, results, setup sheet, travel doors and resonance strip draw, in one 24x24 grid,
 * one line weight (`INK_GLYPH_STROKE`), round caps. Plain data so the canvas painters (the element
 * card backs, the Turncoat's dog-ear) stroke exactly the paths the DOM draws: card and UI agree.
 *
 * A stroke is a bare `d` string; `{ d, fill: true }` is a small solid (a pupil, a seal's dot), drawn
 * in the same ink. Keep 2 units of margin and a silhouette no other glyph in the family shares.
 */
export type InkStroke = string | { readonly d: string; readonly fill: true };
export type InkGlyphData = readonly InkStroke[];

/** One line weight for the whole family, in viewBox units (1.6 of 24, as `EvolutionGlyph` had). */
export const INK_GLYPH_STROKE = 1.6;

/** A circle as path data, so a glyph is paths only (canvas `Path2D` and SVG read the same string). */
export const ring = (cx: number, cy: number, r: number): string => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;
const dot = (cx: number, cy: number, r = 1): InkStroke => ({ d: ring(cx, cy, r), fill: true });

/**
 * The element runes: bare carved marks, the shape that carries the element when colour cannot
 * (`tile-suit-rules.ts` keeps the Unicode rune as the text fallback). Ember a flame, tide a breaking
 * wave, moss a sprout, bone (the ice element: it shatters into glass) a faceted shard.
 */
export const ELEMENT_RUNE_PATHS: Readonly<Record<TileSuit, InkGlyphData>> = {
    ember: [
        'M12 2.8c1 3.6 5.4 5.6 5.4 10.9a5.4 5.4 0 0 1-10.8 0c0-2.7 1.4-4.4 2.7-5.6c.2 1.9 1 3 2.2 3.5C10.9 9.1 11 6 12 2.8z',
        'M12 20.6c-1.4 0-2.3-1-2.3-2.3c0-1.3 1.1-2.3 2.3-3.8c1.2 1.5 2.3 2.5 2.3 3.8c0 1.3-.9 2.3-2.3 2.3z'
    ],
    tide: [
        'M3 15.4c2.6 0 4.2-8.4 9.4-8.4c3.1 0 4.8 2.2 4.8 4.3c0 1.7-1.2 2.8-2.6 2.8c-1.3 0-2.1-.9-2.1-2.1',
        'M3 19.5c1.8-1.5 3.6-1.5 5.4 0s3.6 1.5 5.4 0s3.6-1.5 5.4 0s1.4 1 1.8.6'
    ],
    moss: [
        'M12 21v-9.2',
        'M12 14.6c-4.6 0-7.2-2.6-7.2-6.7c4.6 0 7.2 2.6 7.2 6.7z',
        'M12 11.8c0-4.6 2.6-7.8 7.2-7.8c0 4.6-2.6 7.8-7.2 7.8z',
        'M8 21h8'
    ],
    bone: [
        'M12 2.6l5.8 9.6L12 21.4l-5.8-9.2z',
        'M6.2 12.2h11.6',
        'M12 2.6l-2.2 9.6L12 21.4'
    ]
};

/**
 * The realm sigils: each realm's own motif inside a seal ring, so a sigil never reads as an element
 * rune even where the two share a material (ember, tide). For the travel doors and the painted doors
 * that may carry one (batch B).
 */
const SEAL = ring(12, 12, 9.6);
export const REALM_SIGIL_PATHS: Readonly<Record<RealmId, InkGlyphData>> = {
    frost: [
        SEAL,
        'M12 6v12',
        'M6.8 9l10.4 6',
        'M6.8 15l10.4-6',
        'M10.4 6.9L12 8.3l1.6-1.4',
        'M10.4 17.1l1.6-1.4l1.6 1.4'
    ],
    ember: [SEAL, 'M12 6.2c.8 2.6 3.7 3.9 3.7 7.4a3.7 3.7 0 0 1-7.4 0c0-1.8 1-3 1.9-3.8c.2 1.2.7 1.9 1.4 2.3c-.4-2-.4-4 .4-5.9z', 'M8.6 18.6h6.8'],
    tide: [SEAL, 'M6 10c1.5-1.5 3-1.5 4 0s2.5 1.5 4 0s2.5-1.5 4 0', 'M6 14.4c1.5-1.5 3-1.5 4 0s2.5 1.5 4 0s2.5-1.5 4 0'],
    storm: [SEAL, 'M13.6 5.4L8.4 12.8h4.1l-1.4 5.8l5.4-7.6h-4.2z'],
    grove: [SEAL, 'M12 5.4l-4.6 6h2.6l-2.4 3.6h8.8L14 11.4h2.6z', 'M12 15v3.6']
};

/**
 * The mutators (`MUTATOR_IDS`): what each does to the board, drawn. Shown beside the title wherever
 * a run lists them; the words stay, the glyph is `aria-hidden`.
 */
export const MUTATOR_GLYPH_PATHS: Readonly<Record<MutatorId, InkGlyphData>> = {
    // A card with glue running off its foot.
    sticky_fingers: [
        'M8 3.4h8a1.6 1.6 0 0 1 1.6 1.6v10.2H6.4V5A1.6 1.6 0 0 1 8 3.4z',
        'M8.6 15.2v2.8a1.3 1.3 0 0 0 2.6 0v-2.8',
        'M13.8 15.2v4.8a1.3 1.3 0 0 0 2.6 0v-4.8'
    ],
    // Two floor tiles and the swap that moves them.
    restless_floor: ['M3.8 13h7v7h-7z', 'M13.2 13h7v7h-7z', 'M6.6 9.8c2.4-4.2 8.4-4.2 10.8 0', 'M17.6 6.8l-.2 3l-3-.4'],
    // An hourglass with the last of its sand.
    short_memorize: ['M6.8 3.4h10.4', 'M6.8 20.6h10.4', 'M8 3.4c0 4 4 5.4 4 8.6s-4 4.6-4 8.6', 'M16 3.4c0 4-4 5.4-4 8.6s4 4.6 4 8.6', 'M10.4 19.2h3.2'],
    // An eye between brackets pushed wide.
    wide_recall: ['M7 12c1.6-2.6 3.2-3.8 5-3.8s3.4 1.2 5 3.8c-1.6 2.6-3.2 3.8-5 3.8S8.6 14.6 7 12z', dot(12, 12, 1.3), 'M4.6 7.6L2.6 12l2 4.4', 'M19.4 7.6l2 4.4-2 4.4'],
    // A card face showing only a silhouette.
    silhouette_twist: [
        'M7.6 3.2h8.8a1.6 1.6 0 0 1 1.6 1.6v14.4a1.6 1.6 0 0 1-1.6 1.6H7.6A1.6 1.6 0 0 1 6 19.2V4.8a1.6 1.6 0 0 1 1.6-1.6z',
        { d: `${ring(12, 9.6, 2.4)}M8.6 17.2c0-2.4 1.5-3.8 3.4-3.8s3.4 1.4 3.4 3.8z`, fill: true }
    ],
    // An anchor with the arc that reaches back to it.
    n_back_anchor: [ring(12, 4.2, 1.6), 'M12 5.8v14', 'M9 9h6', 'M5.4 14c.5 3.8 3.2 5.8 6.6 5.8s6.1-2 6.6-5.8', 'M3.8 15.6l1.6-1.6l1.8 1.3', 'M20.2 15.6l-1.6-1.6l-1.8 1.3'],
    // A signal's rings and the static riding on them.
    distraction_channel: [dot(5.6, 18.4, 1.4), 'M5.6 13.8a4.6 4.6 0 0 1 4.6 4.6', 'M5.6 9a9.4 9.4 0 0 1 9.4 9.4', 'M12.6 5.6l1.9-2.2l1.9 2.2l1.9-2.2l1.9 2.2'],
    // Sparkles scattered over the floor.
    findables_floor: [
        'M9 3.8c.4 3.1 1.6 4.3 4.7 4.7c-3.1.4-4.3 1.6-4.7 4.7c-.4-3.1-1.6-4.3-4.7-4.7c3.1-.4 4.3-1.6 4.7-4.7z',
        'M17 11.4c.3 1.7.9 2.3 2.6 2.6c-1.7.3-2.3.9-2.6 2.6c-.3-1.7-.9-2.3-2.6-2.6c1.7-.3 2.3-.9 2.6-2.6z',
        dot(8.4, 17.6, 1.1),
        'M3.4 20.6h17.2'
    ],
    // A lamp throwing its pool of light on the floor.
    shifting_spotlight: ['M10 3.4h4l1 3H9z', 'M9.3 6.4L5.2 16.8', 'M14.7 6.4l4.1 10.4', 'M5 17.8a7 2.6 0 1 0 14 0a7 2.6 0 1 0-14 0'],
    // The magpie, in profile, long tail down.
    magpie_thief: [
        'M20.6 8.6L17.6 7.2C15.8 6.4 13.8 7.4 13.3 9.3L12.2 12.5L3.4 19.6L9.6 17.4C14.6 17.4 17.6 14.6 17.6 10.2z',
        'M9.8 14.6c1.6-.4 3.2-1.4 4.2-3',
        dot(16.2, 8.9, 0.7),
        'M12.4 17.3l-.6 3.1',
        'M14.4 16.8l.2 3.2'
    ],
    // A card flinching away, motion lines behind it.
    skittish_cards: ['M11.6 4.4h6.8a1.6 1.6 0 0 1 1.6 1.6v12a1.6 1.6 0 0 1-1.6 1.6h-6.8A1.6 1.6 0 0 1 10 18V6a1.6 1.6 0 0 1 1.6-1.6z', 'M3.4 8.4h3.8', 'M2.6 12h4.6', 'M3.4 15.6h3.8'],
    // A lantern lighting its neighbours: rays, and three lit dots below.
    lantern_light: ['M12 2.4v1.8', 'M9.6 4.2h4.8', 'M9.2 6.2h5.6l-.6 7.4H9.8z', 'M12 8.4c-.9 1-.9 2.2 0 3.2c.9-1 .9-2.2 0-3.2z', 'M4.4 9.8h2', 'M17.6 9.8h2', 'M6.2 5l1.4 1.2', 'M17.8 5l-1.4 1.2', dot(7, 19, 1.1), dot(12, 19.6, 1.1), dot(17, 19, 1.1)],
    // A hand mirror, a glint across its glass.
    looking_glass: ['M12 2.6a5.4 6.4 0 1 0 .01 0z', 'M12 5a3.2 4 0 1 0 .01 0z', 'M12 15.4v3.2', 'M10.4 18.6h3.2l-.6 2h-2z']
};

/** The Codex's sections (`CODEX_TOC`): one glyph per section, on its rail tab and its cards' kicker. */
export type CodexSectionId = 'core' | 'powers' | 'scoring' | 'settings' | 'pickups' | 'traits' | 'residents' | 'contracts' | 'featured-runs' | 'modes' | 'achievements' | 'mutators';
export const CODEX_GLYPH_PATHS: Readonly<Record<CodexSectionId, InkGlyphData>> = {
    // An open book.
    core: ['M12 6.4c-2-1.6-5-2-8-1.5v13c3-.5 6 0 8 1.5c2-1.5 5-2 8-1.5v-13c-3-.5-6-.1-8 1.5z', 'M12 6.4v13'],
    // A staff, its crystal and the power coming off it.
    powers: ['M5 20.6l8.4-8.4', 'M13.4 12.2l1-4l4-1l-1 4z', 'M19.4 3.6l1.2-1.2', 'M20.4 8.8h1.4', 'M15 3.4V2.2'],
    // A laurel wreath.
    scoring: ['M9.4 20.2C5.6 18.8 3.6 15 4.2 10.4', 'M14.6 20.2c3.8-1.4 5.8-5.2 5.2-9.8', 'M4.4 14.4c1.5-.1 2.6.6 3.1 1.9', 'M4.4 10.6c1.4.4 2.2 1.3 2.3 2.7', 'M19.6 14.4c-1.5-.1-2.6.6-3.1 1.9', 'M19.6 10.6c-1.4.4-2.2 1.3-2.3 2.7', 'M6.8 18.2c1.1-.8 2.4-.9 3.5-.2', 'M17.2 18.2c-1.1-.8-2.4-.9-3.5-.2', dot(12, 9.6, 1.6)],
    // Three sliders.
    settings: ['M4.4 7h3.2', 'M11.4 7h8.2', ring(9.5, 7, 1.9), 'M4.4 12h8.2', 'M16.4 12h3.2', ring(14.5, 12, 1.9), 'M4.4 17h2.2', 'M10.4 17h9.2', ring(8.5, 17, 1.9)],
    // A cut gem.
    pickups: ['M7 4.4h10l3.6 4.6L12 20.2L3.4 9z', 'M3.4 9h17.2', 'M9.6 9L12 20.2L14.4 9', 'M7 4.4L9.6 9', 'M17 4.4L14.4 9'],
    // A card with its trait's pip and bar.
    traits: ['M7.6 3.2h8.8a1.6 1.6 0 0 1 1.6 1.6v14.4a1.6 1.6 0 0 1-1.6 1.6H7.6A1.6 1.6 0 0 1 6 19.2V4.8a1.6 1.6 0 0 1 1.6-1.6z', dot(9.6, 7, 1.4), 'M9.4 16.6h5.2', 'M9.4 13.4h3'],
    // A hooded figure.
    residents: ['M5.4 20.6c0-6.2 1.6-12.2 6.6-15.2c5 3 6.6 9 6.6 15.2', 'M9 14c0-2.2 1.3-4 3-4s3 1.8 3 4c0 1.6-1.3 2.6-3 2.6S9 15.6 9 14z', dot(10.8, 13.4, 0.6), dot(13.2, 13.4, 0.6)],
    // A deed with its wax seal.
    contracts: ['M6.4 3.4h8.4l3 3v14.2H6.4z', 'M14.8 3.4v3h3', 'M9 9.4h6', 'M9 12.4h4.4', ring(13.8, 16.4, 2.2), 'M12.6 18.2l-.8 2.6', 'M15 18.2l.8 2.6'],
    // A pennant on its pole.
    'featured-runs': ['M6 21V3.4', 'M6 4.4h12.4l-3 4l3 4H6'],
    // A signpost, two ways.
    modes: ['M12 3v18', 'M12 5.8h6.4l2 2.1-2 2.1H12', 'M12 12.2H5.6l-2 2.1 2 2.1H12', 'M9.6 21h4.8'],
    // A medal on its ribbon.
    achievements: ['M8.4 3.4l2.6 6.4', 'M15.6 3.4L13 9.8', ring(12, 15.2, 4.8), 'M12 12.8l.8 1.6l1.7.2l-1.2 1.2l.3 1.7l-1.6-.8l-1.6.8l.3-1.7l-1.2-1.2l1.7-.2z'],
    // A spiral, turning.
    mutators: ['M12 12c0-1 1-1.6 1.8-1c1.2.8.9 2.7-.5 3.3c-2 .8-4-.8-3.9-2.9c.2-2.9 3.3-4.6 6-3.5c3.4 1.4 4.3 5.9 2.1 8.6c-2.8 3.4-8.4 3.2-10.8-.6c-2.3-3.7-.6-8.8 3.4-10.6']
};

/** The two vows (`ClassicRunVowId`): the scholar's quill, the pin vow's pin bound by a ribbon. */
export const VOW_GLYPH_PATHS: Readonly<Record<ClassicRunVowId, InkGlyphData>> = {
    scholar: ['M19.6 3.4C13.6 4.4 9.6 8.4 8.2 14.8L6.8 20.6', 'M19.6 3.4c.4 5-3 9.4-9 11', 'M11.4 9.4l3.4.6', 'M4 20.6h7'],
    pin_vow: ['M9 3.4h6l-1 5l3 3H7l3-3z', 'M12 11.4v9.2', 'M4.4 16.4c2.2-1.6 4.4-1.6 7.6 0s5.4 1.6 7.6 0']
};

/** The meteor: a comet's head and the tail it drags. */
export const METEOR_GLYPH_PATHS: InkGlyphData = [ring(15.6, 8.4, 3.2), dot(15.6, 8.4, 1.1), 'M13.2 10.8L4 20', 'M12.4 7.2L6 13.6', 'M16.8 11.6l-6.4 6.4'];

/**
 * The Depths' rung marks (`DEPTH_RUNGS`): what each rung takes from the player, drawn. A rung that
 * deepens an earlier one ("more", "always") wears that one's mark with a count under it.
 */
const MASK = 'M4 7.4c2.5-1.2 5.2-1.6 8-1.6s5.5.4 8 1.6c0 5.4-3 9.2-8 9.2S4 12.8 4 7.4z';
const MASK_EYES = 'M7.4 9.9c.8-.7 2-.7 2.8 0M13.8 9.9c.8-.7 2-.7 2.8 0';
const MOON = 'M15.4 3.6a8 8 0 1 0 4.8 13.2A6.4 6.4 0 0 1 15.4 3.6z';
const THREE = [dot(8, 20.4, 1.1), dot(12, 20.4, 1.1), dot(16, 20.4, 1.1)];
const SOLE = (x: number, y: number, s = 1): InkStroke[] => [
    // A boot print: the tread, and the heel apart from it.
    `M${x} ${y - 4.4 * s}c${1.5 * s} 0 ${2.2 * s} ${1.3 * s} ${2.2 * s} ${2.9 * s}s${-0.9 * s} ${2.6 * s} ${-2.2 * s} ${2.6 * s}s${-2.2 * s} ${-1 * s} ${-2.2 * s} ${-2.6 * s}s${0.7 * s} ${-2.9 * s} ${2.2 * s} ${-2.9 * s}z`,
    `M${x - 1.6 * s} ${y + 2.6 * s}h${3.2 * s}v${1.2 * s}a${1.6 * s} ${1.6 * s} 0 0 1 ${-3.2 * s} 0z`
];
const SEAL_KEYHOLE = (cy: number, r: number): string[] => [ring(12, cy, r), `M12 ${cy - 3.2}a1.7 1.7 0 0 1 .9 3.1l.5 3.3h-2.8l.5-3.3a1.7 1.7 0 0 1 .9-3.1z`];
export const DEPTH_MARK_PATHS: Readonly<Record<DepthRungId, InkGlyphData>> = {
    // A short study: the eye already half shut.
    short_study: ['M3.6 11.4c2.6 3.2 5.4 4.8 8.4 4.8s5.8-1.6 8.4-4.8', 'M3.6 11.4c2.6-1.4 5.4-2 8.4-2s5.8.6 8.4 2', 'M7.8 15.2l-1 2.2', 'M12 16.2v2.4', 'M16.2 15.2l1 2.2'],
    // No misses sold: a price tag, struck through.
    no_misses_sold: ['M4 12.6L11.6 5h7.4v7.4L11.4 20z', ring(15.4, 8.6, 1.3), 'M4.2 4.2l15.6 15.6'],
    // Two to open: the miss bank's chest with two tallies.
    two_to_open: ['M4.4 8h15.2v11.6H4.4z', 'M4.4 8l2-3.4h11.2l2 3.4', 'M10 11.2v5.2', 'M14 11.2v5.2'],
    // No calm door: a door with the wind through it.
    no_calm_door: ['M6.4 20.6V10a5.6 5.6 0 0 1 11.2 0v10.6z', 'M9 12.8h4.6a1.4 1.4 0 1 0-1.4-1.4', 'M9 16h6', 'M4 20.6h16'],
    // A smaller bank: the chest, and the arrow pressing it down.
    bank_cap_down: ['M12 2.6v5.6', 'M9.6 5.8L12 8.2l2.4-2.4', 'M5 11h14v8.6H5z', 'M5 14.2h14'],
    // A dearer camp: a coin and the price going up.
    dearer_store: ['M3.6 12a5 2 0 1 0 10 0a5 2 0 1 0-10 0', 'M3.6 12v2.8c0 1.1 2.2 2 5 2s5-.9 5-2V12', 'M3.6 14.8v2.8c0 1.1 2.2 2 5 2s5-.9 5-2v-2.8', 'M18.2 14.4V3.6', 'M15.8 6l2.4-2.4L20.6 6'],
    // Early Wanderers: two soles stepping in.
    wanderers_early: [...SOLE(8.4, 15.2), ...SOLE(15.6, 9.4)],
    // A restless Keeper: the key, turning.
    keeper_fast: [ring(7, 14, 3.2), 'M10.2 14h10', 'M17.2 14v3', 'M20.2 14v2.4', 'M7.4 7.4c2.6-2.6 6.6-2.6 9.2 0', 'M16.8 4.6l-.2 2.8l-2.8-.2'],
    // A restless Cartographer: the folded map.
    cartographer_fast: ['M3.8 6.4l5.2-2l6 2l5.2-2v13.2l-5.2 2l-6-2l-5.2 2z', 'M9 4.4v13.2', 'M15 6.4v13.2'],
    // A restless Warden: its seal and keyhole.
    warden_fast: SEAL_KEYHOLE(12, 8.4),
    // Early masks.
    masks_early: [MASK, MASK_EYES],
    // Early Sleepers: the moon.
    sleepers_early: [MOON, 'M15.2 8h3l-3 3.4h3'],
    // A deeper Hold: two links of the chain.
    hold_seven: ['M10.4 13.6l-2.8 2.8a2.8 2.8 0 0 1-4-4l2.8-2.8a2.8 2.8 0 0 1 4 0', 'M13.6 10.4l2.8-2.8a2.8 2.8 0 0 1 4 4l-2.8 2.8a2.8 2.8 0 0 1-4 0', 'M9.4 14.6l5.2-5.2'],
    // A dearer Carve: the chisel and its chips.
    carve_three: ['M14.4 3.4l6.2 6.2l-2.4 2.4l-6.2-6.2z', 'M15 11.2L7 19.2l-3 1l1-3l8-8', 'M4 13.4l1.6-.6', 'M7.4 9.6l.6-1.6'],
    // No shuffle: the shuffle's crossing arrows, struck through.
    no_shuffle_start: ['M3.6 7.6h3.6l6.8 8.8h4.4', 'M3.6 16.4h3.6l6.8-8.8h4.4', 'M16.6 5.4l2.2 2.2l-2.2 2.2', 'M16.6 14.2l2.2 2.2l-2.2 2.2', 'M4.4 20.6L19.6 3.4'],
    // More Sleepers: the moon, three under it.
    sleepers_three: ['M14.6 3.4a6.8 6.8 0 1 0 4.2 11.4A5.4 5.4 0 0 1 14.6 3.4z', ...THREE],
    // More masks: the mask, three under it.
    masks_three: ['M4.6 5.6c2.4-1 4.9-1.4 7.4-1.4s5 .4 7.4 1.4c0 4.6-2.8 7.8-7.4 7.8S4.6 10.2 4.6 5.6z', 'M7.8 7.8c.7-.6 1.8-.6 2.5 0M13.7 7.8c.7-.6 1.8-.6 2.5 0', ...THREE],
    // It learns sooner: the open eye that watches you.
    learned_early: ['M3.4 13.4c2.6-3.6 5.4-5.4 8.6-5.4s6 1.8 8.6 5.4c-2.6 3.6-5.4 5.4-8.6 5.4s-6-1.8-8.6-5.4z', ring(12, 13.4, 2.8), dot(12, 13.4, 1.1), 'M12 2.6v2.4', 'M5.6 4.4l1.4 1.8', 'M18.4 4.4L17 6.2'],
    // More Wanderers: three soles.
    wanderers_three: [...SOLE(6, 17.4, 0.75), ...SOLE(12, 13.2, 0.75), ...SOLE(18, 9, 0.75)],
    // The Warden complete: its seal, crowned.
    warden_always: ['M6.2 8.2L7.6 3.4l2.4 2.8L12 2.6l2 3.6l2.4-2.8l1.4 4.8z', ...SEAL_KEYHOLE(15.2, 5.4)]
};

/** The six evolutions (`BlueprintId`), redrawn in the family's grid (DGE-014's marks, `EvolutionGlyph`). */
export const EVOLUTION_GLYPH_PATHS: Readonly<Record<BlueprintId, InkGlyphData>> = {
    // A lantern with the arc that calls back what it lit.
    lantern_of_recall: ['M10 3.4h4', 'M12 3.4v1.8', 'M9 5.2h6l-.8 11H9.8z', 'M12 8.6c-1 1.2-1 2.6 0 3.8c1-1.2 1-2.6 0-3.8z', 'M8 18.6h8', 'M4.4 12.6a7.6 7.6 0 0 0 3 6', 'M3.6 15.6l.8-3l2.8 1.2'],
    // A vault door: the round door in its frame, its wheel and hinge.
    misers_vault: ['M3.8 3.8h16.4v16.4H3.8z', ring(12.6, 12, 5.2), 'M12.6 8.2v7.6', 'M9.3 10.1l6.6 3.8', 'M9.3 13.9l6.6-3.8', 'M6 6.8v2.4', 'M6 14.8v2.4'],
    // A thread wound between two map pins.
    cartographers_thread: ['M7 16.6c3.4-8 8-3.6 10-11', 'M7 21c-1.6-2.4-3-3.8-3-5.4a3 3 0 0 1 6 0c0 1.6-1.4 3-3 5.4z', dot(17, 5.6, 1.8)],
    // An arch with a heart for its keystone.
    keystone_heart: ['M3.4 20.6v-6.4a8.6 8.6 0 0 1 17.2 0v6.4', 'M7 20.6v-6.4a5 5 0 0 1 10 0v6.4', 'M12 10.4c-1.6-1.2-3-2.4-3-3.8a1.6 1.6 0 0 1 3-.8a1.6 1.6 0 0 1 3 .8c0 1.4-1.4 2.6-3 3.8z'],
    // A glass held over a half mask.
    unmasking_glass: ['M3.4 8.4c2.2-1 4.4-1 6.6 0c0 3-1.4 4.8-3.3 4.8S3.4 11.4 3.4 8.4z', ring(14.4, 13.4, 4.4), 'M17.6 16.6l3 3'],
    // A domed chamber, the echo standing in it.
    echo_chamber: ['M3.8 20.6v-8.4a8.2 8.2 0 0 1 16.4 0v8.4', 'M8 20.6v-7.4a4 4 0 0 1 8 0v7.4', dot(12, 16.4, 1.2), 'M2.6 20.6h18.8']
};
