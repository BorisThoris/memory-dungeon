import type { BlueprintId } from '../../shared/boss-reward-rules';
import { EVOLUTION_GLYPH_PATHS } from '../ui/inkGlyphPaths';
import { InkGlyph } from '../ui/inkGlyphs';

/**
 * The six evolutions' marks (DGE-014, 2026-10-24; redrawn with the ink glyphs, batch H 2026-12-16):
 * an inline line glyph per evolved relic, drawn in the chip's own ink (`currentColor`), like the
 * Dread's eye. No file to load, nothing to preload.
 */
export const EvolutionGlyph = ({ id, className }: { id: string; className?: string }) => {
    const paths = EVOLUTION_GLYPH_PATHS[id as BlueprintId];
    if (!paths) return null;
    return <InkGlyph className={className} data={paths} data-evolution-glyph={id} tag={`evolution:${id}`} />;
};
