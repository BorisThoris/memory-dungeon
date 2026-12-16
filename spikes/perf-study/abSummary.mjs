// Summarises interleaved A/B result files from measure.mjs (named <prefix>-<variant>-r<round>.json):
// frames, the play phases' shader waits (shaderTrace.mjs) and the link-wait share of the profiles.
//   node spikes/perf-study/abSummary.mjs <dir> [prefix]
import { readFileSync, readdirSync } from 'node:fs';
const W = process.argv[2];
const PREFIX = process.argv[3] ?? 'ab';
const wait = (s, ph) => s?.[ph]?.waitMs ?? 0;
const late = (s, ph) => s?.[ph]?.lateReads?.length ?? 0;
const linkBuckets = ['(getProgramInfoLog)', '(getShaderInfoLog)', '(getProgramParameter)', '(getActiveUniform)', '(getUniformLocation)'];
const linkPct = (prof) => prof ? +linkBuckets.reduce((a, k) => a + (prof.bucketsPctOfBusy[k] ?? 0), 0).toFixed(1) : '-';
console.log('| variant | round | pairs | flips p50 / p95 / max ms | cascade p50 / p95 / max ms | turns (flips, cascade) | shader wait in play ms (idle+flips+cascade) | programs first read in play | link-wait share of busy, flips / cascade profile | load |');
console.log('|---|---|---|---|---|---|---|---|---|---|');
const files = readdirSync(W).filter((f) => new RegExp(`^${PREFIX}-\\w+-r\\d+\\.json$`).test(f)).sort();
for (const f of files) {
    const [, v, r] = new RegExp(`^${PREFIX}-(\\w+)-r(\\d+)\\.json$`).exec(f);
    const res = JSON.parse(readFileSync(`${W}/${f}`, 'utf8'));
    for (const x of res.rows) {
        if (!x.idle) { if (x.error || x.pageErrors) console.log(`| ${v} | ${r} | ${x.level} | error: ${(x.error ?? x.pageErrors?.join(' ; ') ?? '').slice(0, 120)} |`); continue; }
        const s = x.shaders;
        const w = wait(s, 'idle') + wait(s, 'flips') + wait(s, 'cascade');
        const l = late(s, 'idle') + late(s, 'flips') + late(s, 'cascade');
        console.log(`| ${v} | ${r} | ${x.pairs} | ${x.flips.p50} / ${x.flips.p95} / ${x.flips.max} | ${x.cascade.p50} / ${x.cascade.p95} / ${x.cascade.max} | ${x.flips.driver?.turns}, ${x.cascade.driver?.turns} | ${w} | ${l} | ${linkPct(x.flipsProfile)} / ${linkPct(x.cascadeProfile)} | ${x.cascade.load} |`);
    }
}
