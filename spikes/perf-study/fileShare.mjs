// Share of busy main-thread time a source file takes in a CPU profile, through the build's source maps.
// node spikes/perf-study/fileShare.mjs <dist> <file substring> <profile...>
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { SourceMapConsumer } from 'source-map-js';
const [dist, needle, ...profiles] = process.argv.slice(2);
const maps = new Map();
const consumer = (url) => {
    const m = /\/(assets\/[^?#]+\.js)/.exec(url); if (!m) return null;
    if (!maps.has(m[1])) { const f = join(dist, `${m[1]}.map`); maps.set(m[1], existsSync(f) ? new SourceMapConsumer(JSON.parse(readFileSync(f, 'utf8'))) : null); }
    return maps.get(m[1]);
};
for (const file of profiles) {
    const p = JSON.parse(readFileSync(file, 'utf8'));
    const nodes = new Map(p.nodes.map((n) => [n.id, n]));
    const self = new Map(); p.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (p.timeDeltas[i] ?? 0)));
    let busy = 0, hit = 0;
    for (const [id, us] of self) {
        const cf = nodes.get(id).callFrame;
        if (cf.functionName === '(idle)') continue;
        busy += us;
        const c = cf.url ? consumer(cf.url) : null;
        const src = c?.originalPositionFor({ line: cf.lineNumber + 1, column: cf.columnNumber })?.source ?? '';
        if (src.includes(needle)) hit += us;
    }
    console.log(`${file.split('/').pop()}: ${needle} ${(100 * hit / busy).toFixed(2)}% of ${Math.round(busy / 1000)} ms busy`);
}
