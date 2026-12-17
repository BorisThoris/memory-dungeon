// Which texture uploads a phase makes, how long each call blocked the main thread, and which app code made it.
//
// An init script wraps texImage2D, texSubImage2D, texStorage2D, compressedTexImage2D and generateMipmap on both
// WebGL contexts. Every call records the phase it ran in (shaderTrace.mjs's phase when that trace is installed,
// else this trace's own), the time it took, the size it uploaded, and the JS stack, mapped back to the source
// through the build's source maps. `takeUploadTrace` sums the play phases (idle, flips, cascade) by caller.
import { mapStack } from './shaderTrace.mjs';

export const installUploadTrace = (page) => page.addInitScript(() => {
    const trace = { phase: 'boot', calls: [] };
    window.__uploadTrace = trace;
    Error.stackTraceLimit = Math.max(Error.stackTraceLimit, 80);
    const phase = () => window.__shaderTrace?.phase ?? trace.phase;
    // Where each canvas was made: an upload from the render loop has only three's frames on its stack, so the
    // source canvas's own birthplace says whose texture it is.
    const born = new WeakMap();
    const stamp = (canvas) => { born.set(canvas, (new Error().stack ?? '').split('\n').slice(3, 60).join('\n')); return canvas; };
    const createElement = Document.prototype.createElement;
    Document.prototype.createElement = function (tag, ...rest) {
        const el = createElement.call(this, tag, ...rest);
        if (String(tag).toLowerCase() === 'canvas') stamp(el);
        return el;
    };
    if (window.OffscreenCanvas) {
        const Native = window.OffscreenCanvas;
        window.OffscreenCanvas = class extends Native { constructor(...a) { super(...a); stamp(this); } };
    }
    const describe = (src) => {
        if (!src || typeof src !== 'object') return '';
        if (born.has(src)) return born.get(src);
        if (src.currentSrc || src.src) return `url ${String(src.currentSrc || src.src).replace(/^.*\/assets\//, 'assets/').slice(0, 120)}`;
        return src.constructor?.name ?? '';
    };
    for (const proto of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype]) {
        for (const name of ['texImage2D', 'texSubImage2D', 'texStorage2D', 'compressedTexImage2D', 'generateMipmap']) {
            const original = proto[name];
            proto[name] = function (...args) {
                const t0 = performance.now();
                const result = original.apply(this, args);
                const ms = performance.now() - t0;
                const src = args.find((a) => a && typeof a === 'object' && !ArrayBuffer.isView(a) && ('width' in a || 'videoWidth' in a));
                let w = 0; let h = 0;
                if (name === 'texStorage2D') { w = args[3]; h = args[4]; }
                else if (name === 'texImage2D' || name === 'texSubImage2D') {
                    if (src) { w = src.videoWidth || src.width || 0; h = src.videoHeight || src.height || 0; }
                    else if (name === 'texImage2D' && args.length >= 8) { w = args[3]; h = args[4]; }
                    else if (name === 'texSubImage2D' && args.length >= 8) { w = args[4]; h = args[5]; }
                }
                trace.calls.push({ phase: phase(), name, ms, w, h, at: t0, stack: (new Error().stack ?? '').split('\n').slice(2, 80).join('\n'), source: describe(src) });
                return result;
            };
        }
    }
});

export const setUploadPhase = (page, p) => page.evaluate((x) => { if (window.__uploadTrace) window.__uploadTrace.phase = x; }, p);

/**
 * The trace for the phases named `<tag>:*`: per phase, the calls, their total blocking time, and the callers
 * (mapped through `dist`'s source maps) ranked by time. Clears what it read, so the page does not grow.
 */
export const takeUploadTrace = async (page, dist, tag) => {
    const calls = await page.evaluate((t) => {
        const tr = window.__uploadTrace;
        if (!tr) return null;
        const mine = tr.calls.filter((c) => typeof c.phase === 'string' && c.phase.startsWith(`${t}:`));
        tr.calls = tr.calls.filter((c) => !(typeof c.phase === 'string' && c.phase.startsWith(`${t}:`)));
        return mine;
    }, tag);
    if (!calls) return null;
    const phases = {};
    for (const c of calls) {
        const ph = (phases[c.phase.slice(tag.length + 1)] ??= { calls: 0, ms: 0, maxMs: 0, megapixels: 0, by: {} });
        ph.calls += 1; ph.ms += c.ms; ph.maxMs = Math.max(ph.maxMs, c.ms); ph.megapixels += (c.w * c.h) / 1e6;
        const source = c.source && c.source.includes('\n') ? `canvas from ${mapStack(c.source, dist)}` : c.source || 'data';
        const from = `${c.name} ${c.w}x${c.h} | ${source} | call < ${mapStack(c.stack, dist)}`;
        const b = (ph.by[from] ??= { calls: 0, ms: 0 });
        b.calls += 1; b.ms += c.ms;
    }
    for (const ph of Object.values(phases)) {
        ph.ms = Math.round(ph.ms); ph.maxMs = Math.round(ph.maxMs); ph.megapixels = +ph.megapixels.toFixed(2);
        ph.top = Object.entries(ph.by).map(([from, b]) => ({ from, calls: b.calls, ms: Math.round(b.ms) })).sort((a, b) => b.ms - a.ms).slice(0, 15);
        delete ph.by;
    }
    return phases;
};
