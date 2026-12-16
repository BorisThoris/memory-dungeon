// Buckets a CPU profile's self time by the original source file (through the build's source maps).
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { SourceMapConsumer } from 'source-map-js';

const GAME_DIST = process.env.GAME_DIST ?? 'dist-e2e-perf';
const mapCache = new Map();
const consumerFor = (url) => {
    if (mapCache.has(url)) return mapCache.get(url);
    let consumer = null;
    const m = /\/(assets\/[^?#]+\.js)/.exec(url);
    if (m) {
        const file = join(GAME_DIST, `${m[1]}.map`);
        if (existsSync(file)) consumer = new SourceMapConsumer(JSON.parse(readFileSync(file, 'utf8')));
    }
    mapCache.set(url, consumer);
    return consumer;
};

/** Self time of a CPU profile, bucketed by the original source file each frame maps back to. */
export const bucketProfile = (profile) => {
    const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
    const self = new Map();
    profile.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0)));
    const buckets = {}, files = {};
    let total = 0;
    for (const [id, us] of self) {
        const { callFrame } = nodes.get(id);
        let source = callFrame.functionName && !callFrame.url ? `(${callFrame.functionName.replace(/[()]/g, '')})` : callFrame.url || '(native)';
        const consumer = callFrame.url ? consumerFor(callFrame.url) : null;
        if (consumer) {
            const pos = consumer.originalPositionFor({ line: callFrame.lineNumber + 1, column: callFrame.columnNumber });
            if (pos.source) source = pos.source.replace(/^.*?(node_modules\/|src\/)/, '$1');
        }
        const bucket =
            /^\((idle|program|garbage collector)\)$/.test(source) ? source :
            /node_modules\/(react-dom|react|scheduler)\//.test(source) ? 'react' :
            /node_modules\/@react-three\//.test(source) ? 'r3f' :
            /node_modules\/three\//.test(source) ? 'three' :
            /node_modules\/zustand\//.test(source) ? 'zustand' :
            /^src\/shared\//.test(source) ? 'rules (src/shared)' :
            /^src\/mechanics\//.test(source) ? 'rules (src/mechanics)' :
            /^src\/renderer\/store\//.test(source) ? 'store (src/renderer/store)' :
            /^src\/renderer\/components\/(TileBoard|tileBoard|DistantCards|distantCard|card|tile|board)/.test(source) ? 'board renderer code' :
            /^src\/renderer\/components\/(GameplayScene|SceneCanvas|scene|realm|elementScene|ElementScene|gold|roomSpill|cathedral)/.test(source) ? 'scene painting code' :
            /^src\/renderer\//.test(source) ? 'other renderer code' :
            /node_modules\//.test(source) ? 'other libraries' : source.startsWith('(') ? source : 'unmapped/native';
        buckets[bucket] = (buckets[bucket] ?? 0) + us;
        if (bucket !== '(idle)') files[source] = (files[source] ?? 0) + us;
        total += us;
    }
    const busy = total - (buckets['(idle)'] ?? 0);
    const pct = (us) => +(100 * us / busy).toFixed(1);
    return {
        wallMs: Math.round(total / 1000), busyMs: Math.round(busy / 1000), mainThreadBusyPct: +(100 * busy / total).toFixed(1),
        bucketsPctOfBusy: Object.fromEntries(Object.entries(buckets).filter(([k]) => k !== '(idle)').sort((a, b) => b[1] - a[1]).map(([k, us]) => [k, pct(us)])),
        topFiles: Object.entries(files).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([f, us]) => `${pct(us)}% ${f}`)
    };
};


if (process.argv[1]?.endsWith('profileBuckets.mjs')) {
    console.log(JSON.stringify(bucketProfile(JSON.parse(readFileSync(process.argv[2], 'utf8'))), null, 1));
}
