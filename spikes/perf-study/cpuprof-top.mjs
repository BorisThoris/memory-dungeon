// Self and inclusive time per function from a .cpuprofile (Node or Chrome).
import { readFileSync } from 'node:fs';
const prof = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const nodes = new Map(prof.nodes.map((n) => [n.id, n]));
const dt = new Map(); // node id -> self microseconds
for (let i = 0; i < prof.samples.length; i += 1) dt.set(prof.samples[i], (dt.get(prof.samples[i]) ?? 0) + (prof.timeDeltas[i] ?? 0));
const parent = new Map(); for (const n of prof.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
const label = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').slice(-1)[0]}:${n.callFrame.lineNumber + 1}`;
const self = new Map(), incl = new Map();
for (const [id, us] of dt) {
    const n = nodes.get(id); self.set(label(n), (self.get(label(n)) ?? 0) + us);
    const seen = new Set(); let cur = id;
    while (cur != null) { const l = label(nodes.get(cur)); if (!seen.has(l)) { seen.add(l); incl.set(l, (incl.get(l) ?? 0) + us); } cur = parent.get(cur); }
}
const total = [...dt.values()].reduce((a, b) => a + b, 0);
const top = (m, k) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([l, us]) => `${(us / 1000).toFixed(0).padStart(7)}ms ${(100 * us / total).toFixed(1).padStart(5)}%  ${l}`).join('\n');
console.log(`total ${(total / 1000).toFixed(0)}ms\n-- self --\n${top(self, +(process.argv[3] ?? 25))}\n-- inclusive --\n${top(incl, +(process.argv[4] ?? 40))}`);
