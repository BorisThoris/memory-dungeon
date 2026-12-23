/**
 * Writes the marks a card can wear as SVG layers, for `bake-cards` to paint into the marks sheet. The realm's marks are
 * drawn by the TypeScript game's own painter (`cardStatusPaint.ts`) on a canvas that records what it is asked to
 * draw, then split into the parts that can stand together on one card. Usage: tsx rust/md-render/bake-marks.mts <out dir>
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import opentype from 'opentype.js';

const out = process.argv[2]!;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const { outputFiles } = await build({
    stdin: {
        contents: `export { paintCardStatus } from './src/renderer/components/cardStatusPaint';
            export { carveInkGlyph } from './src/renderer/ui/inkGlyphCanvas';
            export { ELEMENT_RUNE_PATHS } from './src/renderer/ui/inkGlyphPaths';
            export { ELEMENT_CARD_BACK_RUNE_INK } from './src/renderer/components/elementCardBackPalette';
            export { traceFindableMarkPath } from './src/renderer/components/findableMarkerColor';
            export { TRAIT_MARK_PLATE, traitMarkGlyphLayout } from './src/renderer/components/traitMarkLayout';
            export { TILE_TRAIT_MARKS } from './src/shared/tile-trait-marks';
            export * from './src/renderer/components/seenCardMarkLayout';
            export { getCardFaceOverlayColors } from './src/renderer/cardFace/cardFaceOverlayPalette';
            export * as rings from './src/renderer/components/tileBoardRimGeometry';`,
        resolveDir: process.cwd(), loader: 'ts'
    },
    bundle: true, write: false, format: 'cjs', platform: 'node',
    loader: { '.css': 'empty', '.svg': 'empty', '.webp': 'empty', '.png': 'empty' }
});
const bundle = join(resolve(out), 'game.cjs');
writeFileSync(bundle, outputFiles[0]!.text);
const game = createRequire(import.meta.url)(bundle);
rmSync(bundle);

const font = (pack: string, file: string) => {
    const bytes = readFileSync(`node_modules/@fontsource/${pack}/files/${file}.woff`);
    return opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
};
const sans = font('source-sans-3', 'source-sans-3-latin-700-normal');
const serif = font('lora', 'lora-latin-700-normal');

/** One drawn thing: its SVG, and the words when it is text. */
interface Drawn { svg: string; text?: string }

(globalThis as { Path2D?: unknown }).Path2D ??= class { constructor(readonly d: string) {} };

/** A 2D canvas that writes down each fill and stroke as an SVG path. */
class Recorder {
    readonly drawn: Drawn[] = [];
    fillStyle = '#000'; strokeStyle = '#000'; lineWidth = 1; lineCap = 'butt'; lineJoin = 'miter'; globalAlpha = 1;
    font = ''; textAlign = 'start'; textBaseline = 'alphabetic';
    private path = '';
    private matrix = [1, 0, 0, 1, 0, 0];
    private kept: Array<Record<string, unknown>> = [];

    save() { const { fillStyle, strokeStyle, lineWidth, lineCap, lineJoin, globalAlpha, font: f, textAlign, textBaseline } = this; this.kept.push({ fillStyle, strokeStyle, lineWidth, lineCap, lineJoin, globalAlpha, font: f, textAlign, textBaseline, matrix: [...this.matrix] }); }
    restore() { Object.assign(this, this.kept.pop()); }
    transform(a: number, b: number, c: number, d: number, e: number, f: number) {
        const [A, B, C, D, E, F] = this.matrix as [number, number, number, number, number, number];
        this.matrix = [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, A * e + C * f + E, B * e + D * f + F];
    }
    translate(x: number, y: number) { this.transform(1, 0, 0, 1, x, y); }
    scale(x: number, y: number) { this.transform(x, 0, 0, y, 0, 0); }
    rotate(t: number) { this.transform(Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), 0, 0); }

    beginPath() { this.path = ''; }
    moveTo(x: number, y: number) { this.path += `M${x} ${y}`; }
    lineTo(x: number, y: number) { this.path += `${this.path ? 'L' : 'M'}${x} ${y}`; }
    quadraticCurveTo(a: number, b: number, x: number, y: number) { this.path += `Q${a} ${b} ${x} ${y}`; }
    bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number) { this.path += `C${a} ${b} ${c} ${d} ${x} ${y}`; }
    closePath() { this.path += 'Z'; }
    rect(x: number, y: number, w: number, h: number) { this.path += `M${x} ${y}h${w}v${h}h${-w}Z`; }
    roundRect(x: number, y: number, w: number, h: number, r: number) {
        this.path += `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
    }
    ellipse(x: number, y: number, rx: number, ry: number, _turn: number, from: number, to: number, back = false) {
        const sweep = back ? 0 : 1;
        let span = back ? from - to : to - from;
        if (span <= 0) span += Math.PI * 2;
        const at = (t: number) => `${x + rx * Math.cos(t)} ${y + ry * Math.sin(t)}`;
        // Two halves, so a full circle is not an arc from a point to itself.
        const mid = from + (back ? -span / 2 : span / 2);
        this.lineTo(x + rx * Math.cos(from), y + ry * Math.sin(from));
        this.path += `A${rx} ${ry} 0 0 ${sweep} ${at(mid)}A${rx} ${ry} 0 0 ${sweep} ${at(from + (back ? -span : span))}`;
    }
    arc(x: number, y: number, r: number, from: number, to: number, back = false) { this.ellipse(x, y, r, r, 0, from, to, back); }

    private colour(name: 'fill' | 'stroke', value: string): string {
        const hex = /^#([0-9a-f]{6})([0-9a-f]{2})$/i.exec(value);
        const rgba = /^rgba\(([\d.]+), ?([\d.]+), ?([\d.]+), ?([\d.]+)\)$/.exec(value);
        const [colour, alpha] = hex ? [`#${hex[1]}`, parseInt(hex[2]!, 16) / 255] : rgba ? [`rgb(${rgba[1]},${rgba[2]},${rgba[3]})`, Number(rgba[4])] : [value, 1];
        return `${name}="${colour}" ${name}-opacity="${alpha * this.globalAlpha}"`;
    }
    private put(d: string, paint: string, text?: string) {
        const svg = `<path transform="matrix(${this.matrix.map((n) => +n.toFixed(5)).join(' ')})" d="${d}" ${paint}/>`;
        this.drawn.push(text === undefined ? { svg } : { svg, text });
    }
    fill(what?: { d: string } | string) { this.put(typeof what === 'object' ? what.d : this.path, `${this.colour('fill', this.fillStyle)}${what === 'evenodd' ? ' fill-rule="evenodd"' : ''}`); }
    stroke(what?: { d: string }) { this.put(what?.d ?? this.path, `fill="none" ${this.colour('stroke', this.strokeStyle)} stroke-width="${this.lineWidth}" stroke-linecap="${this.lineCap}" stroke-linejoin="${this.lineJoin}"`); }
    fillRect(x: number, y: number, w: number, h: number) { this.put(`M${x} ${y}h${w}v${h}h${-w}Z`, this.colour('fill', this.fillStyle)); }
    fillText(text: string, x: number, y: number) {
        const size = Number(/(\d+)px/.exec(this.font)![1]);
        const face = this.font.includes('sans') ? sans : serif;
        const width = face.getAdvanceWidth(text, size);
        // `middle` is the middle of the em box.
        const base = y + ((face.ascender + face.descender) / 2 / face.unitsPerEm) * size;
        this.put(face.getPath(text, x - width / 2, base, size).toPathData(3), this.colour('fill', this.fillStyle), text);
    }
}

const W = 256;
const H = 374;
const files: string[] = [];
/**
 * `place` says what the 256 x 374 picture covers: the card itself (`card`), or the mark plane that hangs a little over
 * its edges (`mark`, `RealmTileMarks.tsx`). `scale` is how many texels a unit of the picture gets.
 */
const write = (name: string, drawn: readonly Drawn[], place: 'card' | 'mark' = 'mark', scale = 1): void => {
    if (drawn.length === 0) throw new Error(`${name}: nothing was drawn`);
    writeFileSync(join(out, `${name}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${drawn.map((d) => d.svg).join('')}</svg>`);
    files.push(`${name} ${place} ${scale}`);
};
const record = (draw: (ctx: Recorder) => void): Drawn[] => {
    const ctx = new Recorder();
    draw(ctx);
    return ctx.drawn;
};
const status = (mark: object, faceUp = false): Drawn[] =>
    record((ctx) => game.paintCardStatus(ctx, W, H, { frost: 0, snowed: false, fuse: 0, vined: false, bloom: false, ...mark }, faceUp));
const without = (all: readonly Drawn[], gone: readonly Drawn[]): Drawn[] => {
    const left = gone.map((d) => d.svg);
    return all.filter((d) => {
        const at = left.indexOf(d.svg);
        if (at >= 0) left.splice(at, 1);
        return at < 0;
    });
};
const shapes = (all: readonly Drawn[]): Drawn[] => all.filter((d) => d.text === undefined);
const word = (all: readonly Drawn[], text: string): Drawn[] => {
    const found = all.filter((d) => d.text === text);
    if (found.length !== 1) throw new Error(`"${text}" was drawn ${found.length} times`);
    return found;
};

// Held cards: what all three kinds of hold share (a veil on the back, the lock, the word's plate), then each one's own.
for (const [side, faceUp] of [['back', false], ['face', true]] as const) {
    const [frozen, bound, locked] = [{ frost: 1 }, { vined: true }, { openingLocked: true }].map((mark) => status(mark, faceUp)) as [Drawn[], Drawn[], Drawn[]];
    const shared = without(frozen, without(frozen, bound));
    if (shared.length < 6 || without(shared, locked).length > 0) throw new Error('the three holds no longer share a lock');
    const [veil, lock] = faceUp ? [[], shared] : [shared.slice(0, 1), shared.slice(1)];
    if (veil.length > 0) write('veil', veil);
    write(`lock-${side}`, lock, 'mark', 1.5);
    write(`vines-${side}`, shapes(without(bound, shared)));
    if (side === 'back') {
        write('ice', shapes(without(frozen, shared)));
        write('band', shapes(without(locked, shared)));
        write('word-frozen', word(frozen, 'FROZEN'), 'mark', 1.5);
        write('word-bound', word(bound, 'BOUND'), 'mark', 1.5);
        write('word-wait', word(locked, 'WAIT'), 'mark', 1.5);
    }
}
write('snow', status({ snowed: true }));
write('flames', shapes(status({ fuse: 1 })));
write('flames-beside-ice', shapes(without(status({ fuse: 1, frost: 1 }), status({ frost: 1 }))));
write('rime', status({ rime: true }), 'mark', 1.5);
for (const seeds of [1, 2]) {
    write(`seeds-${seeds}`, status({ seeded: seeds }), 'mark', 1.5);
    write(`seeds-${seeds}-beside-rime`, without(status({ seeded: seeds, rime: true }), status({ rime: true })), 'mark', 1.5);
}
write('bloom', without(status({ vined: true, bloom: true }), status({ vined: true })), 'mark', 1.5);
for (const suit of ['ember', 'tide', 'moss', 'bone']) write(`turncoat-${suit}`, status({ turncoat: suit }, true));
write('footprint', status({ footprint: true }));
write('three', status({ three: true }));
for (const seq of [1, 2, 3]) write(`seq-${seq}`, status({ three: true, seq }));
write('hourglass', shapes(status({ hourglass: 1 })), 'mark', 1.5);

// Counts: white digits in the middle of the picture, moved, scaled and coloured where they are drawn.
const glyph = (face: string, size: number, text: string): Drawn[] => record((ctx) => {
    ctx.fillStyle = '#ffffff'; ctx.font = `bold ${size}px ${face}`;
    ctx.fillText(text, W / 2, H / 2);
});
for (let n = 0; n < 10; n += 1) {
    write(`digit-${n}`, glyph('sans-serif', 48, String(n)), 'mark', 2);
    write(`edition-${n}`, glyph('serif', 40, String(n)), 'card', 2);
}

// Marks laid out in card units (the card is 0.74 x 1.08, y up).
const units = (draw: (ctx: Recorder) => void) => record((ctx) => {
    ctx.translate(W / 2, H / 2);
    ctx.scale(W / 0.74, -H / 1.08);
    draw(ctx);
});
const ring = (ctx: Recorder, { innerRadius, outerRadius, thetaSegments, thetaStart }: { innerRadius: number; outerRadius: number; thetaSegments: number; thetaStart: number }) => {
    ctx.beginPath();
    for (const r of [outerRadius, innerRadius]) {
        for (let i = 0; i < thetaSegments; i += 1) {
            const t = thetaStart + (i / thetaSegments) * Math.PI * 2;
            if (i === 0) ctx.moveTo(r * Math.cos(t), r * Math.sin(t)); else ctx.lineTo(r * Math.cos(t), r * Math.sin(t));
        }
        ctx.closePath();
    }
    ctx.fillStyle = '#ffffff';
    ctx.fill('evenodd');
};
const { getSharedWardTriangleGeometry, getSharedAnchorSquareGeometry, getSharedFindableCornerRingGeometry, getSharedCurseRingGeometry } = game.rings;
write('ring', units((ctx) => ring(ctx, getSharedFindableCornerRingGeometry().parameters)), 'card', 3);
write('ward', units((ctx) => ring(ctx, getSharedWardTriangleGeometry().parameters)), 'card', 3);
write('anchor', units((ctx) => ring(ctx, getSharedAnchorSquareGeometry().parameters)), 'card', 3);
write('curse', units((ctx) => ring(ctx, getSharedCurseRingGeometry().parameters)), 'card');
const disc = (ctx: Recorder, r: number, colour: string) => { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = colour; ctx.fill(); };
const PLATE = 'rgba(7, 6, 11, 0.8)';
write('seen', units((ctx) => {
    disc(ctx, game.SEEN_CARD_MARK_PLATE_RADIUS, PLATE);
    for (const stroke of game.seenCardMarkStrokes()) {
        ctx.save();
        ctx.translate(stroke.x, stroke.y); ctx.rotate(stroke.angle);
        ctx.fillStyle = game.SEEN_CARD_MARK_COLOR;
        ctx.fillRect(-stroke.length / 2, -stroke.thickness / 2, stroke.length, stroke.thickness);
        ctx.restore();
    }
}), 'card', 1.5);
// The head and the point of `PinnedCardMark.tsx`.
write('pin', units((ctx) => {
    disc(ctx, game.SEEN_CARD_MARK_PLATE_RADIUS, PLATE);
    ctx.translate(0, 0.034); disc(ctx, 0.052, '#f2d39d');
    ctx.translate(0, -0.068);
    ctx.beginPath();
    for (let i = 0; i < 3; i += 1) { const t = -Math.PI / 2 + (i * Math.PI * 2) / 3; ctx.lineTo(0.06 * Math.cos(t), 0.06 * Math.sin(t)); }
    ctx.closePath(); ctx.fill();
}), 'card', 1.5);
write('trait-plate', units((ctx) => {
    const { width, height } = game.TRAIT_MARK_PLATE;
    ctx.fillStyle = 'rgba(7, 6, 11, 0.78)';
    ctx.fillRect(-width / 2, -height / 2, width, height);
}), 'card');
for (const [kind, mark] of Object.entries(game.TILE_TRAIT_MARKS)) {
    write(`trait-${kind}`, units((ctx) => {
        ctx.fillStyle = '#ffffff';
        for (const g of game.traitMarkGlyphLayout(mark)) {
            if (g.shape === 'bar') ctx.fillRect(g.x - g.width / 2, -g.height / 2, g.width, g.height);
            else { ctx.beginPath(); ctx.arc(g.x, 0, g.width / 2, 0, Math.PI * 2); ctx.fill(); }
        }
    }), 'card', 1.5);
}
// Pickups: the far card's silhouettes, which say which one it is without colour.
for (const kind of ['score_glint', 'meteor_shard', 'curio']) {
    const r = W * 0.12;
    const trace = (ctx: Recorder) => game.traceFindableMarkPath(ctx, kind, W / 2, H / 2, r);
    write(`pickup-${kind}-edge`, record((ctx) => { trace(ctx); ctx.lineJoin = 'round'; ctx.lineWidth = W * 0.035; ctx.strokeStyle = '#10191f'; ctx.stroke(); }), 'card', 1.5);
    write(`pickup-${kind}`, record((ctx) => { trace(ctx); ctx.fillStyle = '#ffffff'; ctx.fill('evenodd'); }), 'card', 1.5);
}
// A Wanderer's and a Sleeper's face: the sign the legend gives them, two arrows and a moon, on the marks' dark disc.
write('wanderer', units((ctx) => {
    disc(ctx, 0.095, PLATE);
    ctx.fillStyle = '#fff2ce';
    for (const way of [1, -1]) {
        ctx.save(); ctx.scale(way, way);
        ctx.fillRect(-0.062, 0.018, 0.08, 0.016);
        ctx.beginPath(); ctx.moveTo(0.016, 0.052); ctx.lineTo(0.066, 0.026); ctx.lineTo(0.016, 0); ctx.closePath(); ctx.fill();
        ctx.restore();
    }
}), 'card', 2);
write('sleeper', units((ctx) => {
    disc(ctx, 0.095, PLATE);
    ctx.fillStyle = '#fff2ce';
    ctx.beginPath(); ctx.moveTo(0.02, 0.066); ctx.bezierCurveTo(-0.09, 0.07, -0.09, -0.07, 0.02, -0.066); ctx.bezierCurveTo(-0.03, -0.04, -0.03, 0.04, 0.02, 0.066); ctx.closePath(); ctx.fill();
}), 'card', 2);

// The rune of each element's back; `bake-cards` lays it on the painted plate.
for (const suit of ['ember', 'tide', 'moss', 'bone']) {
    writeFileSync(join(out, `rune-${suit}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="467" viewBox="0 0 320 467">${record((ctx) => {
        if (!game.carveInkGlyph(ctx, game.ELEMENT_RUNE_PATHS[suit], 160, 467 * 0.52, 120, game.ELEMENT_CARD_BACK_RUNE_INK[suit], 1.25)) throw new Error('no Path2D');
    }).map((d) => d.svg).join('')}</svg>`);
}

// The dark panel a numbered card's picture sits on (`programmaticCardFace.ts`), and the plate under an edition's number.
const face = game.getCardFaceOverlayColors('active');
const gradient = `<defs><linearGradient id="f" gradientUnits="userSpaceOnUse" x1="0" y1="28" x2="0" y2="532"><stop offset="0" stop-color="${face.frameFillTop}"/><stop offset="0.52" stop-color="${face.frameFillBottom}"/><stop offset="1" stop-color="${face.frameFillBottom}"/></linearGradient></defs>`;
write('face-panel', [{ svg: `${gradient}<g transform="scale(${W / 400} ${H / 560})"><rect x="24" y="28" width="352" height="504" rx="28" fill="url(#f)" stroke="${face.frameStroke}" stroke-width="3"/><rect x="29" y="33" width="342" height="494" rx="20" fill="none" stroke="${face.frameInnerRim}" stroke-width="1.1"/></g>` }], 'card');
write('edition-plate', record((ctx) => { ctx.fillStyle = '#15131eee'; ctx.fillRect(W * 0.16, H * 0.76, W * 0.68, H * 0.16); }), 'card');

writeFileSync(join(out, 'layers.txt'), `${files.join('\n')}\n`);
console.log(`wrote ${files.length} mark layers`);
