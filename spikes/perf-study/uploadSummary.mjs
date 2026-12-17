// The texture uploads of measure.mjs result files run with UPLOAD_TRACE=1 (uploadTrace.mjs): per board and phase,
// the calls, the time they blocked, and the top callers.   node spikes/perf-study/uploadSummary.mjs <file.json>... [--top=N]
import { readFileSync } from 'node:fs';
const top = Number(process.argv.find((a) => a.startsWith('--top='))?.slice(6) ?? 6);
for (const file of process.argv.slice(2).filter((a) => !a.startsWith('--'))) {
    for (const row of JSON.parse(readFileSync(file, 'utf8')).rows) {
        if (!row.uploads) continue;
        console.log(`\n${file.replace(/^.*\//, '')} | ${row.pairs} pairs | flips max ${row.flips?.max} ms | cascade p50 ${row.cascade?.p50} / max ${row.cascade?.max} ms, ${row.cascade?.driver?.turns} turns | load ${row.cascade?.load}`);
        for (const [phase, p] of Object.entries(row.uploads)) {
            console.log(`  ${phase}: ${p.calls} calls, ${p.ms} ms (longest ${p.maxMs} ms), ${p.megapixels} MP`);
            for (const t of p.top.filter((x) => x.ms > 0).slice(0, top)) console.log(`    ${String(t.ms).padStart(5)} ms ${String(t.calls).padStart(4)}x ${t.from}`);
            if (process.argv.includes('--long')) {
                for (const l of p.long ?? []) console.log(`      long: ${l.ms} ms at ${l.at} ${l.size} texture #${l.tex} source #${l.src} ${l.source}`);
                for (const d of p.bigDeletes ?? []) console.log(`      freed: texture #${d.tex} at ${d.at} < ${d.from}`);
            }
        }
    }
}
