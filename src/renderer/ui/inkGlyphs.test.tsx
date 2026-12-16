import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MUTATOR_IDS, REALM_IDS } from '../../shared/contracts';
import { DEPTH_RUNGS } from '../../shared/depth-rules';
import { TILE_SUITS } from '../../shared/tile-suit-rules';
import { CODEX_TOC } from '../components/codexScreenModel';
import {
    CODEX_GLYPH_PATHS,
    DEPTH_MARK_PATHS,
    ELEMENT_RUNE_PATHS,
    EVOLUTION_GLYPH_PATHS,
    METEOR_GLYPH_PATHS,
    MUTATOR_GLYPH_PATHS,
    REALM_SIGIL_PATHS,
    VOW_GLYPH_PATHS,
    type InkGlyphData
} from './inkGlyphPaths';
import { DepthMark, MutatorGlyph, RealmSigil } from './inkGlyphs';

const FAMILIES: Record<string, Readonly<Record<string, InkGlyphData>>> = {
    mutator: MUTATOR_GLYPH_PATHS,
    codex: CODEX_GLYPH_PATHS,
    rune: ELEMENT_RUNE_PATHS,
    sigil: REALM_SIGIL_PATHS,
    depth: DEPTH_MARK_PATHS,
    vow: VOW_GLYPH_PATHS,
    evolution: EVOLUTION_GLYPH_PATHS,
    meteor: { meteor: METEOR_GLYPH_PATHS }
};
const signature = (data: InkGlyphData): string => data.map((stroke) => (typeof stroke === 'string' ? stroke : `fill:${stroke.d}`)).join('|');

describe('the ink glyphs (batch H)', () => {
    it('draw every mutator, rung, element, realm and Codex section the game has', () => {
        expect(Object.keys(MUTATOR_GLYPH_PATHS).sort()).toEqual([...MUTATOR_IDS].sort());
        expect(Object.keys(DEPTH_MARK_PATHS).sort()).toEqual(DEPTH_RUNGS.map((rung) => rung.id).sort());
        expect(Object.keys(ELEMENT_RUNE_PATHS).sort()).toEqual([...TILE_SUITS].sort());
        expect(Object.keys(REALM_SIGIL_PATHS).sort()).toEqual([...REALM_IDS].sort());
        expect(Object.keys(CODEX_GLYPH_PATHS).sort()).toEqual(CODEX_TOC.map((item) => item.href.replace('#codex-', '')).sort());
    });

    it('never give two glyphs the same drawing, and keep each inside its 24-unit grid', () => {
        const seen = new Map<string, string>();
        for (const [family, glyphs] of Object.entries(FAMILIES)) {
            for (const [id, data] of Object.entries(glyphs)) {
                expect(data.length, `${family}:${id}`).toBeGreaterThan(0);
                const key = signature(data);
                expect(seen.get(key), `${family}:${id} repeats ${seen.get(key)}`).toBeUndefined();
                seen.set(key, `${family}:${id}`);
                for (const stroke of data) {
                    const d = typeof stroke === 'string' ? stroke : stroke.d;
                    // Absolute moves only: every subpath starts inside the box.
                    for (const [, x, y] of d.matchAll(/M(-?[\d.]+)[ ,]?(-?[\d.]+)/g)) {
                        expect(Number(x), `${family}:${id} ${d}`).toBeGreaterThanOrEqual(1);
                        expect(Number(x), `${family}:${id} ${d}`).toBeLessThanOrEqual(23);
                        expect(Number(y), `${family}:${id} ${d}`).toBeGreaterThanOrEqual(1);
                        expect(Number(y), `${family}:${id} ${d}`).toBeLessThanOrEqual(23);
                    }
                }
            }
        }
        expect(seen.size).toBeGreaterThanOrEqual(60);
    });

    it('render hidden from assistive tech, in the reader ink, with no text of their own', () => {
        const { container } = render(
            <p>
                <MutatorGlyph id="lantern_light" live />
                <RealmSigil realm="storm" />
                <DepthMark id="warden_always" />
                Words
            </p>
        );
        const svgs = container.querySelectorAll('svg');
        expect(svgs).toHaveLength(3);
        for (const svg of svgs) {
            expect(svg.getAttribute('aria-hidden')).toBe('true');
            expect(svg.getAttribute('stroke')).toBe('currentColor');
        }
        expect(container.querySelector('[data-ink-glyph="mutator:lantern_light"]')).not.toBeNull();
        expect(container.textContent).toBe('Words');
    });
});
