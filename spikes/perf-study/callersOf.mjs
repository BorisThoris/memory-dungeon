// Which app source files call a hot native function (e.g. getProgramInfoLog): node callersOf.mjs <cpuprofile> <name>
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { SourceMapConsumer } from 'source-map-js';
const prof = JSON.parse(readFileSync(process.argv[2], 'utf8')); const target = process.argv[3];
const nodes = new Map(prof.nodes.map((n) => [n.id, n])); const parent = new Map();
for (const n of prof.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const self = new Map(); prof.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (prof.timeDeltas[i] ?? 0)));
const maps = new Map();
const where = (cf) => {
    const m = /\/(assets\/[^?#]+\.js)/.exec(cf.url); if (!m) return null;
    if (!maps.has(m[1])) { const f = join(process.env.GAME_DIST ?? 'dist-e2e-perf', `${m[1]}.map`); maps.set(m[1], existsSync(f) ? new SourceMapConsumer(JSON.parse(readFileSync(f, 'utf8'))) : null); }
    const c = maps.get(m[1]); if (!c) return null;
    const p = c.originalPositionFor({ line: cf.lineNumber + 1, column: cf.columnNumber });
    return p.source ? `${p.source.replace(/^.*?(node_modules\/|src\/)/, '$1')}:${p.line} ${p.name ?? cf.functionName}` : null;
};
const agg = new Map(); let total = 0;
for (const [id, us] of self) {
    if (nodes.get(id).callFrame.functionName !== target) continue;
    total += us;
    const chain = []; let cur = parent.get(id);
    while (cur != null && chain.length < 40) { const w = where(nodes.get(cur).callFrame); if (w) chain.push(w); cur = parent.get(cur); }
    const app = chain.filter((w) => w.startsWith("src/")).slice(0, Number(process.env.DEPTH ?? 3)).join(' <- ') || chain.slice(0, 3).join(' <- ');
    agg.set(app, (agg.get(app) ?? 0) + us);
}
console.log(`${target}: ${(total / 1000).toFixed(0)} ms`);
for (const [k, us] of [...agg].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`${(us / 1000).toFixed(0).padStart(6)} ms  ${k}`);
