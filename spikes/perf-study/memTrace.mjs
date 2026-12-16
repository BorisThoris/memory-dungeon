// What a board holds in GPU textures and 2D canvases, and the browser processes' resident memory.
//
// An init script counts every WebGL texture the page allocates (level 0 and its mips, at 4 bytes a texel: an
// RGBA8 estimate, which is what three gives a canvas or an image) and frees, and every 2D canvas it creates (its
// backing store at 4 bytes a pixel, counted while the canvas is alive, after a forced GC). The process sizes are
// VmRSS of the renderer and GPU processes (CDP SystemInfo.getProcessInfo); on WSL the GPU process's RSS includes
// mapped driver memory, so it moves with texture allocations but is not a VRAM figure.
import { readFileSync } from 'node:fs';

export const installMemTrace = (page) => page.addInitScript(() => {
    const textures = new Map(); // texture -> bytes
    const bound = new WeakMap(); // context -> Map(unit -> texture)
    const unit = new WeakMap(); // context -> active unit
    const canvases = [];
    const trace = { textures, canvases };
    window.__memTrace = trace;
    for (const proto of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype]) {
        const wrap = (name, after) => {
            const original = proto[name];
            proto[name] = function (...args) { const result = original.apply(this, args); after.call(this, args, result); return result; };
        };
        const current = (gl) => bound.get(gl)?.get(unit.get(gl) ?? 0);
        wrap('createTexture', (_, texture) => { if (texture) textures.set(texture, 0); });
        wrap('deleteTexture', ([texture]) => textures.delete(texture));
        wrap('activeTexture', function ([u]) { unit.set(this, u); });
        wrap('bindTexture', function ([, texture]) {
            if (!bound.has(this)) bound.set(this, new Map());
            bound.get(this).set(unit.get(this) ?? 0, texture);
        });
        wrap('texStorage2D', function ([, levels, , w, h]) {
            const t = current(this); if (!t) return;
            let bytes = 0; for (let l = 0, lw = w, lh = h; l < levels; l += 1, lw = Math.max(1, lw >> 1), lh = Math.max(1, lh >> 1)) bytes += lw * lh * 4;
            textures.set(t, (textures.get(t) ?? 0) + bytes);
        });
        wrap('texImage2D', function (args) {
            const t = current(this); if (!t || args[1] !== 0) return;
            const w = args.length >= 8 ? args[3] : args[5]?.width ?? args[5]?.videoWidth ?? 0;
            const h = args.length >= 8 ? args[4] : args[5]?.height ?? args[5]?.videoHeight ?? 0;
            textures.set(t, Math.max(textures.get(t) ?? 0, w * h * 4));
        });
        wrap('generateMipmap', function () { const t = current(this); if (t) textures.set(t, Math.round((textures.get(t) ?? 0) * 4 / 3)); });
    }
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        const context = getContext.call(this, type, ...rest);
        if (type === '2d' && context && !this.__memTraced) { this.__memTraced = true; canvases.push(new WeakRef(this)); }
        return context;
    };
});

const rss = (pid) => {
    try { return +(Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))[1]) / 1024).toFixed(1); } catch { return null; }
};

/** A snapshot after a forced GC: texture count and MB, live 2D canvases and their MB, the look cache, process RSS. */
export const takeMemTrace = async (page, cdp, browserCdp) => {
    await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
    const inPage = await page.evaluate(() => {
        const trace = window.__memTrace;
        if (!trace) return null;
        let textureBytes = 0; for (const b of trace.textures.values()) textureBytes += b;
        let canvasBytes = 0, live = 0;
        for (let i = trace.canvases.length - 1; i >= 0; i -= 1) {
            const canvas = trace.canvases[i].deref();
            if (!canvas) { trace.canvases.splice(i, 1); continue; }
            live += 1; canvasBytes += canvas.width * canvas.height * 4;
        }
        const looks = window.__memoryDungeonPerf?.distantCardLooks?.() ?? null;
        const mb = (b) => +(b / 2 ** 20).toFixed(1);
        return { textures: trace.textures.size, textureMB: mb(textureBytes), canvases2d: live, canvas2dMB: mb(canvasBytes),
            looks: looks && { ...looks, MB: mb(looks.bytes), peakMB: mb(looks.peakBytes) } };
    });
    const out = { ...inPage };
    if (browserCdp) {
        const { processInfo } = await browserCdp.send('SystemInfo.getProcessInfo').catch(() => ({ processInfo: [] }));
        for (const p of processInfo) if (p.type === 'GPU' || p.type === 'gpu-process') out.gpuProcessRssMB = rss(p.id);
        // The page's renderer: the one renderer whose RSS is largest (the harness runs one page at a time).
        const renderers = processInfo.filter((p) => p.type === 'renderer').map((p) => rss(p.id)).filter((x) => x != null);
        if (renderers.length) out.rendererRssMB = Math.max(...renderers);
    }
    return out;
};
