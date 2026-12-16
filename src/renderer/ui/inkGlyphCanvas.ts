import { INK_GLYPH_STROKE, type InkGlyphData } from './inkGlyphPaths';

export interface CarvedInk {
    /** The dark edge the cut sits in. */
    readonly edge: string;
    /** The cut itself. */
    readonly cut: string;
}

/**
 * Carve an ink glyph onto a 2D canvas from the same path data the DOM draws (`inkGlyphPaths.ts`), so
 * a rune on a card back and the rune in the HUD are one drawing. `size` is the glyph's box in canvas
 * pixels, centred on (`cx`, `cy`). A wide edge stroke first, then the cut inside it; solids fill.
 *
 * Returns false where the canvas has no `Path2D` (an old engine, a test double): the caller then
 * falls back to its text rune.
 */
export const carveInkGlyph = (ctx: CanvasRenderingContext2D, data: InkGlyphData, cx: number, cy: number, size: number, ink: CarvedInk, weight = 1): boolean => {
    if (typeof Path2D !== 'function') return false;
    const scale = size / 24;
    const paths = data.map((stroke) => (typeof stroke === 'string' ? { path: new Path2D(stroke), solid: false } : { path: new Path2D(stroke.d), solid: true }));
    ctx.save();
    ctx.translate(cx - size / 2, cy - size / 2);
    ctx.scale(scale, scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const pass of [
        { colour: ink.edge, width: INK_GLYPH_STROKE * 2.2 * weight },
        { colour: ink.cut, width: INK_GLYPH_STROKE * 1.15 * weight }
    ]) {
        ctx.strokeStyle = pass.colour;
        ctx.fillStyle = pass.colour;
        ctx.lineWidth = pass.width;
        for (const { path, solid } of paths) {
            if (solid) {
                ctx.fill(path);
                if (pass.colour === ink.edge) ctx.stroke(path);
            } else ctx.stroke(path);
        }
    }
    ctx.restore();
    return true;
};
