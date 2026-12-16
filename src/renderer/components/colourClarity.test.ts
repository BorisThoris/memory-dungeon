import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    ciede2000Lab,
    ciede2000UnderVision,
    COLOR_VISION_KINDS,
    compositeOver,
    hexToRgb,
    MACHADO_2009_MATRICES,
    simulateColorVisionMachado,
    wcagContrast,
    type ColorVision
} from '../../shared/color-vision';
import type { TileSuit } from '../../shared/contracts';
import { getTileSuit, TILE_SUITS } from '../../shared/tile-suit-rules';
import { tileTraitPalette } from '../../shared/tile-trait-rules';
import { HIGH_CONTRAST_CSS_VARS, RENDERER_THEME } from '../styles/theme';
import { BOARD_MARK_PLATE, BOARD_MARKS, type BoardMarkId, RESOLVE_RIM_COLORS } from './boardMarkPalette';
import { CARD_BACK_INK } from './cardBackInk';
import { ELEMENT_CARD_BACK_BASE } from './elementCardBackPalette';
import { FINDABLE_MARK_SHAPE, FINDABLE_MARKER_COLOR, traceFindableMarkPath } from './findableMarkerColor';
import { SEEN_CARD_MARK_COLOR } from './seenCardMarkLayout';
import {
    CLUMP_NEXT_DASHES,
    getSharedAnchorSquareGeometry,
    getSharedClumpNextDashedRingGeometry,
    getSharedFindableCornerRingGeometry,
    getSharedFindableShardDiamondGeometry,
    getSharedWardTriangleGeometry
} from './tileBoardRimGeometry';
import type { FindableKind } from '../../shared/contracts';
import {
    getTraitLaneReadabilityColor,
    getTraitLaneReadabilityPattern,
    getTraitRouteReadabilityGlyph,
    TRAIT_LANE_COLORS,
    type TileTraitRouteReadabilityTier
} from './tileBoardReadability';

/**
 * Colour clarity (2026-12-10, docs/product/COMPETITOR_REFRESH_2026-12-10.md). FLIP patched its
 * colour separation after launch; this is the measurement that says ours holds.
 *
 * Every colour is simulated for protanopia, deuteranopia and tritanopia with two published models
 * (Viénot-Brettel-Mollon 1999 and Machado-Oliveira-Fernandes 2009, both at full severity, the
 * worst case of each kind) and the smaller CIEDE2000 distance of the two is the one held.
 *
 * Thresholds, in CIEDE2000:
 * - COLOUR_ONLY (12): two meanings that differ in nothing but colour (same shape, same place). One
 *   unit is the just-noticeable step for side-by-side patches; these marks are rings a few pixels
 *   across, read at a glance on different cards, and small marks need several times the difference
 *   a large patch does (Stone, Szafir and Setlur 2014). 12 sits under the trait palette that is
 *   already gated (worst 21) and over every colour-only pair that failed here (3.2 to 9.7).
 * - REINFORCED (3): colour backing a shape that already carries the meaning (a rune, a lane
 *   pattern, a rim on a card that then leaves or turns back). The colour need only stay noticeably
 *   different, not carry the meaning by itself.
 * Contrast, as WCAG 2.2: 4.5:1 for text (1.4.3) and 3:1 for a graphic a player must see (1.4.11).
 */
const COLOUR_ONLY_MIN_DE00 = 12;
const REINFORCED_MIN_DE00 = 3;
const TEXT_MIN_CONTRAST = 4.5;
const GRAPHIC_MIN_CONTRAST = 3;

const BACKS = Object.entries(ELEMENT_CARD_BACK_BASE) as [TileSuit, string][];

interface Shortfall {
    readonly distance: number;
    readonly left: string;
    readonly right: string;
    readonly vision: ColorVision;
}

/** Every pair closer than `min` under any vision, logged so a failure names who merged for whom. */
const shortfalls = (label: string, palette: Readonly<Record<string, string>>, min: number): Shortfall[] => {
    const names = Object.keys(palette);
    const found: Shortfall[] = [];
    for (const vision of COLOR_VISION_KINDS) {
        for (let i = 0; i < names.length; i += 1) {
            for (let j = i + 1; j < names.length; j += 1) {
                const distance = ciede2000UnderVision(palette[names[i]!]!, palette[names[j]!]!, vision);
                if (distance < min) {
                    found.push({ distance: Number(distance.toFixed(1)), left: names[i]!, right: names[j]!, vision });
                }
            }
        }
    }
    for (const row of found) {
        console.log(`COLOUR CLARITY ${label} ${row.vision}: ${row.left} vs ${row.right} = dE00 ${row.distance}`);
    }
    return found;
};

/** The worst pair of a palette under every vision, for the report. */
const worstPair = (palette: Readonly<Record<string, string>>): number => {
    const names = Object.keys(palette);
    let worst = Number.POSITIVE_INFINITY;
    for (const vision of COLOR_VISION_KINDS) {
        for (let i = 0; i < names.length; i += 1) {
            for (let j = i + 1; j < names.length; j += 1) {
                worst = Math.min(worst, ciede2000UnderVision(palette[names[i]!]!, palette[names[j]!]!, vision));
            }
        }
    }
    return worst;
};

/** A `rgba(r, g, b, a)` token over an opaque ground. */
const rgbaOver = (token: string, ground: string): string => {
    const hex = /^#[0-9a-f]{6}$/iu.test(token) ? token : null;
    if (hex) return hex;
    const match = /^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)$/u.exec(token);
    if (!match) throw new Error(`Not an rgba token: ${token}`);
    const [r, g, b, a] = [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4])];
    const solid = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    return compositeOver(solid, a, ground);
};

describe('colour maths the gate stands on', () => {
    it('uses Machado 2009 as published: every row sums to one, so a grey stays grey', () => {
        for (const matrix of Object.values(MACHADO_2009_MATRICES)) {
            for (let row = 0; row < 3; row += 1) {
                expect(matrix[row * 3]! + matrix[row * 3 + 1]! + matrix[row * 3 + 2]!).toBeCloseTo(1, 2);
            }
        }
        for (const vision of COLOR_VISION_KINDS) {
            const grey = simulateColorVisionMachado(hexToRgb('#808080'), vision);
            expect(Math.abs(grey.r - grey.g) + Math.abs(grey.g - grey.b)).toBeLessThan(0.01);
        }
    });

    it('computes CIEDE2000 as Sharma, Wu and Dalal tabulate it', () => {
        const pairs: [number, number, number, number, number, number, number][] = [
            [50, 2.6772, -79.7751, 50, 0, -82.7485, 2.0425],
            [50, 0, 0, 50, -1, 2, 2.3669],
            [50, 2.5, 0, 73, 25, -18, 27.1492],
            [60.2574, -34.0099, 36.2677, 60.4626, -34.1751, 39.4387, 1.2644]
        ];
        for (const [l1, a1, b1, l2, a2, b2, expected] of pairs) {
            expect(ciede2000Lab({ l: l1, a: a1, b: b1 }, { l: l2, a: a2, b: b2 })).toBeCloseTo(expected, 3);
        }
    });

    it('computes WCAG contrast at its ends', () => {
        expect(wcagContrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
        expect(wcagContrast('#777777', '#777777')).toBeCloseTo(1, 5);
    });
});

describe('card-back marks: where colour is the only cue', () => {
    const ids = Object.keys(BOARD_MARKS) as BoardMarkId[];

    it('draws each declared shape with the geometry it names', () => {
        expect(getSharedWardTriangleGeometry().parameters.thetaSegments).toBe(3);
        expect(getSharedAnchorSquareGeometry().parameters.thetaSegments).toBe(4);
        expect(getSharedFindableCornerRingGeometry().parameters.thetaSegments).toBeGreaterThan(12);
        expect(BOARD_MARKS.spotlightWard.shape).toBe('triangle');
        expect(BOARD_MARKS.anchor.shape).toBe('square');
        // 2026-12-16: the clump read's next card is a broken ring, the shard's face mark a diamond.
        expect(BOARD_MARKS.clumpNext.shape).toBe('dashed-ring');
        expect(getSharedClumpNextDashedRingGeometry().parameters.shapes).toHaveLength(CLUMP_NEXT_DASHES);
        expect(BOARD_MARKS.shardPickup.shape).toBe('diamond');
        expect(getSharedFindableShardDiamondGeometry().parameters.thetaSegments).toBe(4);
        expect(getSharedFindableShardDiamondGeometry().parameters.thetaStart).toBe(0);
        expect(BOARD_MARKS.curioPickup.shape).toBe('ring');
    });

    it('tells the clump read from its next card by shape, not by how faint it is', () => {
        expect(BOARD_MARKS.clumpNext.slot).toBe(BOARD_MARKS.clump.slot);
        expect(BOARD_MARKS.clumpNext.shape).not.toBe(BOARD_MARKS.clump.shape);
    });

    it('keeps every two marks of one shape in one corner apart for every colour vision, on every element back', () => {
        const failures: Shortfall[] = [];
        for (const [suit, base] of BACKS) {
            const groups = new Map<string, Record<string, string>>();
            for (const id of ids) {
                const mark = BOARD_MARKS[id];
                const key = `${mark.slot}/${mark.shape}`;
                const group = groups.get(key) ?? {};
                group[id] = compositeOver(mark.color, mark.opacity, base);
                groups.set(key, group);
            }
            for (const [key, group] of groups) {
                if (Object.keys(group).length > 1) {
                    failures.push(...shortfalls(`${suit} ${key}`, group, COLOUR_ONLY_MIN_DE00));
                }
            }
        }
        expect(failures).toEqual([]);
    });

    it('shows every mark against every element back at the 3:1 a graphic needs', () => {
        const faint: string[] = [];
        for (const [suit, base] of BACKS) {
            for (const id of ids) {
                const mark = BOARD_MARKS[id];
                const ground = mark.shape === 'pin' ? compositeOver(BOARD_MARK_PLATE.color, BOARD_MARK_PLATE.opacity, base) : base;
                const contrast = wcagContrast(compositeOver(mark.color, mark.opacity, ground), ground);
                if (contrast < GRAPHIC_MIN_CONTRAST) faint.push(`${id} on ${suit}: ${contrast.toFixed(2)}`);
            }
        }
        expect(faint).toEqual([]);
    });

    it('keeps the pickups apart where a distant card shows them as one mark each', () => {
        expect(shortfalls('pickup marks', FINDABLE_MARKER_COLOR, COLOUR_ONLY_MIN_DE00)).toEqual([]);
    });

    it('gives every pickup its own silhouette on a distant card, so its colour is never the only cue', () => {
        const kinds = Object.keys(FINDABLE_MARKER_COLOR) as FindableKind[];
        expect(new Set(kinds.map((kind) => FINDABLE_MARK_SHAPE[kind])).size).toBe(kinds.length);
        // What the painter traces: a star's eight points, a diamond's four corners, a ring's two circles.
        const trace = (kind: FindableKind): string => {
            const calls: string[] = [];
            const recorder = {
                beginPath: () => calls.push('begin'),
                moveTo: () => calls.push('move'),
                lineTo: () => calls.push('line'),
                arc: () => calls.push('arc'),
                closePath: () => calls.push('close')
            };
            traceFindableMarkPath(recorder, kind, 10, 10, 4);
            return calls.join(' ');
        };
        expect(trace('score_glint')).toBe(`begin move ${'line '.repeat(7)}close`);
        expect(trace('meteor_shard')).toBe('begin move line line line close');
        expect(trace('curio')).toBe('begin arc close move arc close');
        // The near card's corner mark: the shard a diamond, the Curio the round ring, a glint none.
        expect(BOARD_MARKS.shardPickup.shape).not.toBe(BOARD_MARKS.curioPickup.shape);
    });

    it('gives the seen tick and the pin mark a shape and the contrast to read on every back', () => {
        for (const [, base] of BACKS) {
            const plate = compositeOver(BOARD_MARK_PLATE.color, BOARD_MARK_PLATE.opacity, base);
            expect(wcagContrast(SEEN_CARD_MARK_COLOR, plate)).toBeGreaterThan(TEXT_MIN_CONTRAST);
            expect(wcagContrast(BOARD_MARKS.pinned.color, plate)).toBeGreaterThan(TEXT_MIN_CONTRAST);
        }
    });
});

describe('where a shape carries the meaning and colour backs it', () => {
    it('gives every element its own rune, and keeps the runes’ light apart', () => {
        const runes = TILE_SUITS.map((suit) => getTileSuit(suit).rune);
        expect(new Set(runes).size).toBe(TILE_SUITS.length);
        expect(shortfalls('element rune ink', CARD_BACK_INK, REINFORCED_MIN_DE00)).toEqual([]);
    });

    it('measures the element bodies for the record: under deuteranopia ember and moss are one dark olive', () => {
        // Not held: the rune above is the element's cue. Logged so a change to the bodies shows here.
        console.log(`COLOUR CLARITY element bodies worst dE00 ${worstPair(ELEMENT_CARD_BACK_BASE).toFixed(1)}`);
        expect(worstPair(ELEMENT_CARD_BACK_BASE)).toBeGreaterThan(1);
    });

    it('gives every trait lane its own pattern, and keeps the lane colours apart', () => {
        const lanes = ['tool', 'block', 'recall', 'score'] as const;
        expect(new Set(lanes.map((lane) => getTraitLaneReadabilityPattern(lane))).size).toBe(lanes.length);
        expect(new Set(lanes.map((lane) => getTraitLaneReadabilityColor(lane))).size).toBe(lanes.length);
        expect(shortfalls('trait lanes', TRAIT_LANE_COLORS, REINFORCED_MIN_DE00)).toEqual([]);
    });

    it('keeps the trait colours apart at the colour-only bar too, since a trait mark is read by colour first', () => {
        expect(shortfalls('traits', tileTraitPalette(), COLOUR_ONLY_MIN_DE00)).toEqual([]);
    });

    it('gives every route tier its own glyph: their creams are one colour, so the glyph is the cue', () => {
        const tiers: TileTraitRouteReadabilityTier[] = [
            'selected-followup',
            'route-target',
            'combo',
            'surge',
            'reward-hot',
            'payoff-stack'
        ];
        expect(new Set(tiers.map((tier) => getTraitRouteReadabilityGlyph(tier))).size).toBe(tiers.length);
    });

    it('keeps a match’s rim apart from a miss’s and from Gambit’s for every colour vision', () => {
        expect(shortfalls('resolve rim', RESOLVE_RIM_COLORS, REINFORCED_MIN_DE00)).toEqual([]);
    });
});

describe('text on card faces and the HUD', () => {
    /**
     * Panels (menus, sheets, dialogs) sit over a painted room: its darkest, and a mid grey well
     * above anything the rooms put behind the chrome (see `HUD_ROOM_GROUND`).
     */
    const ROOM_GROUNDS = ['#05050a', '#808080'];
    /**
     * The run's margin HUD has no panel: its ink is set straight on the painting. Sampled from the
     * colour-clarity frames (frost, dungeon and anchor rooms, 1280x800) behind the running head,
     * the tool row and the ladder: the 90th-percentile grey there is 0.19, so #303030.
     */
    const HUD_ROOM_GROUND = '#303030';
    const MARGIN_CSS = readFileSync(join(__dirname, 'GameScreen.module.css'), 'utf8');
    const marginInk = (name: string): string => {
        const match = new RegExp(`--margin-${name}:\\s*(#[0-9a-f]{6});`, 'iu').exec(MARGIN_CSS);
        if (!match) throw new Error(`--margin-${name} not found in GameScreen.module.css`);
        return match[1]!;
    };

    it('reads the margin HUD’s ink straight on the brightest room behind it', () => {
        const low = ['paper', 'paper-2', 'paper-3', 'gold', 'fever', 'miss']
            .map((name) => ({ name, contrast: wcagContrast(marginInk(name), HUD_ROOM_GROUND) }))
            .filter((row) => row.contrast < TEXT_MIN_CONTRAST)
            .map((row) => `${row.name}: ${row.contrast.toFixed(2)}`);
        expect(low).toEqual([]);
    });

    it('reads the edition number on a very large deck’s face over any art, white included', () => {
        for (const ground of [...ROOM_GROUNDS, '#ffffff']) {
            const bar = compositeOver('#15131e', 0xee / 255, ground);
            expect(wcagContrast('#f8e5b7', bar)).toBeGreaterThan(TEXT_MIN_CONTRAST);
        }
    });

    it.each([
        ['default', RENDERER_THEME.cssVars as Readonly<Record<string, string>>],
        ['High Contrast', { ...RENDERER_THEME.cssVars, ...HIGH_CONTRAST_CSS_VARS } as Readonly<Record<string, string>>]
    ])('reads the HUD’s text, muted text and status colours on its panels (%s)', (_label, vars) => {
        const low: string[] = [];
        const inks: Record<string, string> = {
            text: vars['--theme-text']!,
            muted: vars['--theme-text-muted']!,
            danger: RENDERER_THEME.colors.danger,
            miss: marginInk('miss'),
            success: RENDERER_THEME.colors.success,
            gold: RENDERER_THEME.colors.goldBright
        };
        for (const panelVar of ['--theme-panel', '--theme-panel-solid', '--theme-panel-alt']) {
            for (const ground of ROOM_GROUNDS) {
                const panel = rgbaOver(vars[panelVar]!, ground);
                for (const [name, ink] of Object.entries(inks)) {
                    const contrast = wcagContrast(rgbaOver(ink, panel), panel);
                    if (contrast < TEXT_MIN_CONTRAST) low.push(`${name} on ${panelVar} over ${ground}: ${contrast.toFixed(2)}`);
                }
            }
        }
        expect(low).toEqual([]);
    });

    it('keeps subtle text at the 3:1 of secondary large text, and at 4.5:1 under High Contrast', () => {
        for (const ground of ROOM_GROUNDS) {
            const panel = rgbaOver(RENDERER_THEME.cssVars['--theme-panel'], ground);
            expect(wcagContrast(rgbaOver(RENDERER_THEME.cssVars['--theme-text-subtle'], panel), panel)).toBeGreaterThan(
                GRAPHIC_MIN_CONTRAST
            );
            expect(wcagContrast(rgbaOver(HIGH_CONTRAST_CSS_VARS['--theme-text-subtle']!, panel), panel)).toBeGreaterThan(
                TEXT_MIN_CONTRAST
            );
        }
    });
});
