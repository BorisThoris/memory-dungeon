// Which shader programs a phase links, and which it reads for the first time (the read waits for the link).
//
// An init script wraps the WebGL2 context's program calls in the page, so it works on any build: today's,
// and one with a fix. For every program it records when it was linked and when it was first read
// (getProgramInfoLog, or getProgramParameter / getActiveUniform / getUniformLocation, which three's
// onFirstUse calls with checkShaderErrors on or off), the phase each happened in, the time every blocking
// read took, and the JS stack that linked it, mapped back to the source through the build's source maps.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { SourceMapConsumer } from 'source-map-js';

const COMPLETION_STATUS_KHR = 0x91b1;

export const installShaderTrace = (page) => page.addInitScript((completionStatus) => {
    const proto = WebGL2RenderingContext.prototype;
    const sources = new WeakMap(); // shader -> source
    const attached = new WeakMap(); // program -> [shader]
    const info = new WeakMap(); // program -> record
    const trace = { phase: 'boot', programs: [], waitMs: {}, waitCalls: {} };
    window.__shaderTrace = trace;
    Error.stackTraceLimit = 80; // three's render loop alone is a dozen frames deep
    const wrap = (name, after) => {
        const original = proto[name];
        proto[name] = function (...args) {
            const t0 = performance.now();
            const result = original.apply(this, args);
            after.call(this, args, performance.now() - t0, result);
            return result;
        };
    };
    wrap('shaderSource', ([shader, source]) => sources.set(shader, source));
    wrap('attachShader', ([program, shader]) => attached.set(program, [...(attached.get(program) ?? []), shader]));
    wrap('linkProgram', function ([program]) {
        const texts = (attached.get(program) ?? []).map((s) => sources.get(s) ?? '');
        const fragment = texts.find((t) => /gl_FragColor|pc_fragColor|out highp vec4|layout\(location/.test(t)) ?? texts[1] ?? '';
        let hash = 0;
        for (const t of texts) for (let i = 0; i < t.length; i += 1) hash = (hash * 31 + t.charCodeAt(i)) | 0;
        const uniforms = [...fragment.matchAll(/uniform\s+\w+\s+(\w+)/g)].map((m) => m[1])
            .filter((u) => !/^(viewMatrix|cameraPosition|isOrthographic|toneMappingExposure|projectionMatrix|modelMatrix|modelViewMatrix|normalMatrix)$/.test(u));
        const record = {
            id: trace.programs.length, hash: (hash >>> 0).toString(16), name: /#define SHADER_NAME (.*)/.exec(fragment)?.[1] ?? '',
            uniforms: uniforms.slice(0, 6).join(','), linkedIn: trace.phase, linkedAt: Math.round(performance.now()),
            readIn: null, readAt: null, firstReadMs: 0, stack: (new Error().stack ?? '').split('\n').slice(2, 80).join('\n')
        };
        info.set(program, record);
        trace.programs.push(record);
    });
    const blocking = (program, ms) => {
        trace.waitMs[trace.phase] = (trace.waitMs[trace.phase] ?? 0) + ms;
        trace.waitCalls[trace.phase] = (trace.waitCalls[trace.phase] ?? 0) + 1;
        const record = info.get(program);
        if (!record) return;
        if (record.readIn === null) { record.readIn = trace.phase; record.readAt = Math.round(performance.now()); }
        if (record.readIn === trace.phase) record.firstReadMs += ms;
    };
    // Which board object a program draws (the seam build exposes the board's renderer and scene): looked for
    // while a program is fresh, so a departure's material is caught before the effect is over.
    setInterval(() => {
        const board = window.__memoryDungeonBoardGl;
        const now = performance.now();
        if (!board || !trace.programs.some((r) => !r.owner && now - r.linkedAt < 3000)) return;
        board.scene.traverse((object) => {
            if (!object.material) return;
            for (const material of [object.material].flat()) {
                const props = board.gl.properties.get(material);
                for (const program of [props.currentProgram, ...(props.programs?.values() ?? [])]) {
                    const record = program && info.get(program.program);
                    if (!record || record.owner) continue;
                    const path = [];
                    for (let o = object; o && path.length < 4; o = o.parent) if (o.name) path.push(o.name);
                    record.owner = `${path.join(' < ') || '(unnamed)'} | ${object.type} | ${material.type}${material.name ? `:${material.name}` : ''}`;
                }
            }
        });
    }, 30);
    wrap('getProgramInfoLog', function ([program], ms) { blocking(program, ms); });
    wrap('getProgramParameter', function ([program, pname], ms) { if (pname !== completionStatus) blocking(program, ms); });
    wrap('getActiveUniform', function ([program], ms) { blocking(program, ms); });
    wrap('getUniformLocation', function ([program], ms) { blocking(program, ms); });
    wrap('getActiveAttrib', function ([program], ms) { blocking(program, ms); });
}, COMPLETION_STATUS_KHR);

export const setShaderPhase = (page, phase) => page.evaluate((p) => { if (window.__shaderTrace) window.__shaderTrace.phase = p; }, phase);

const mapCache = new Map();
const consumerFor = (dist, file) => {
    const key = `${dist}|${file}`;
    if (!mapCache.has(key)) {
        const path = join(dist, `${file}.map`);
        mapCache.set(key, existsSync(path) ? new SourceMapConsumer(JSON.parse(readFileSync(path, 'utf8'))) : null);
    }
    return mapCache.get(key);
};

/** The first app (src/) frame of a page stack, through the build's source maps. */
export const mapStack = (stack, dist) => {
    const frames = [];
    for (const line of stack.split('\n')) {
        const m = /\/(assets\/[^?#:]+\.js)(?:\?[^:]*)?:(\d+):(\d+)/.exec(line);
        if (!m) continue;
        const consumer = consumerFor(dist, m[1]);
        const pos = consumer?.originalPositionFor({ line: Number(m[2]), column: Number(m[3]) - 1 });
        frames.push(pos?.source ? `${pos.source.replace(/^.*?(node_modules\/|src\/)/, '$1')}:${pos.line}` : `${m[1]}:${m[2]}`);
    }
    return frames.filter((f) => f.startsWith('src/')).slice(0, 4).join(' < ') || frames.slice(0, 2).join(' < ');
};

/** The page's trace for the phases named `<tag>:*`: per phase, what was linked, what was first read, and the blocking time. */
export const takeShaderTrace = async (page, dist, tag) => {
    const raw = await page.evaluate(() => (window.__shaderTrace ? JSON.parse(JSON.stringify(window.__shaderTrace)) : null));
    if (!raw) return null;
    const mine = (phase) => typeof phase === 'string' && phase.startsWith(`${tag}:`);
    const phases = {};
    const at = (phase) => (phases[phase.slice(tag.length + 1)] ??= { linked: 0, firstRead: 0, firstReadMs: 0, waitMs: 0, waitCalls: 0, lateReads: [] });
    for (const [phase, ms] of Object.entries(raw.waitMs)) if (mine(phase)) { at(phase).waitMs = Math.round(ms); at(phase).waitCalls = raw.waitCalls[phase]; }
    for (const p of raw.programs) {
        if (mine(p.linkedIn)) at(p.linkedIn).linked += 1;
        if (!mine(p.readIn)) continue;
        const ph = at(p.readIn);
        ph.firstRead += 1;
        ph.firstReadMs = Math.round(ph.firstReadMs + p.firstReadMs);
        // First read in a play phase: where it came from, and whether it was linked earlier (warmed, read late) or now (never warmed).
        if (/:(idle|flips|cascade)$/.test(p.readIn)) {
            ph.lateReads.push({ ms: Math.round(p.firstReadMs), linkedIn: p.linkedIn, name: p.name, hash: p.hash, uniforms: p.uniforms, owner: p.owner ?? null, from: mapStack(p.stack, dist) });
        }
    }
    for (const ph of Object.values(phases)) ph.lateReads.sort((a, b) => b.ms - a.ms);
    return phases;
};
