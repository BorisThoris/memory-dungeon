// Markdown tables from measure.mjs result files: node summarize.mjs a.json b.json ...
import { readFileSync } from 'node:fs';
const rows = [], cold = [];
for (const f of process.argv.slice(2)) { const r = JSON.parse(readFileSync(f, 'utf8')); rows.push(...r.rows.map((x) => ({ ...x, file: f.split('/').pop() }))); cold.push(...r.cold); }
const ph = (p) => p ? `${p.p50} / ${p.p95} / ${p.max}` : '-';
console.log('| target | run | pairs | idle p50/p95/max ms | flips p50/p95/max ms | cascade p50/p95/max ms | turns (cascade) | top tier | heap MB | load |');
console.log('|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows.filter((x) => x.idle).sort((a, b) => (a.target > b.target ? 1 : a.target < b.target ? -1 : (a.pairs ?? 0) - (b.pairs ?? 0)))) {
    console.log(`| ${r.target} | ${r.file.replace('.json', '')}#${r.run} | ${r.pairs} | ${ph(r.idle)} | ${ph(r.flips)} | ${ph(r.cascade)} | ${r.cascade?.driver?.turns ?? r.state?.pops ?? '-'} | ${r.cascade?.driver?.maxTier ?? (r.state ? `combo ${r.state.combo}` : '-')} | ${r.memory?.jsHeapMB ?? '-'} | ${r.cascade?.load ?? '-'} |`);
}
console.log('\n| cold run | DOMContentLoaded ms | FCP ms | menu Play enabled ms | JS decoded KB | all decoded KB | requests | load |\n|---|---|---|---|---|---|---|---|');
for (const c of cold) console.log(`| ${c.run} | ${c.domMs} | ${c['first-contentful-paint'] ?? '-'} | ${c.menuMs} | ${c.jsDecodedKB} | ${c.allDecodedKB} | ${c.requests} | ${c.load} |`);
const spikes = rows.filter((x) => x.work === undefined && x.firstFrameMs);
console.log('\n| spike | run | first frame ms (nav to frame) | JS work/frame p50/p95 ms idle | flips | cascade |\n|---|---|---|---|---|---|');
for (const s of spikes) console.log(`| ${s.target} | ${s.file.replace('.json', '')}#${s.run} | ${s.firstFrameMs} | ${s.idle.work.p50}/${s.idle.work.p95} | ${s.flips.work.p50}/${s.flips.work.p95} | ${s.cascade.work.p50}/${s.cascade.work.p95} |`);
