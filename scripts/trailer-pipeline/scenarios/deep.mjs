// The trailer's second take: the same kind of run as `descent` (test pace, TEST tag hidden, a player who remembers
// every card), with nothing filmed until the Warden's hall. On camera: the Warden's floor whole, and the floors past
// it (Endless). Off camera: everything before. The descent take already holds the early floors and the act bosses.
import { startRun, clearFloor, descendFromClear } from './lib.mjs';

export async function run(api) {
    await startRun(api);
    let wardenDone = false;
    let pastWarden = 0;
    for (let n = 0; n < 80; n++) {
        const s = await api.run();
        const L = s.level;
        const warden = s.archetype === 'warden_hall';
        const film = warden || wardenDone;
        console.log(`FLOOR ${L} tag=${s.floorTag} arch=${s.archetype} realm=${s.realm}/${s.severity} pairs=${s.pairs} film=${film}`);
        api.mark(`f${L}-board`, { level: L, tag: s.floorTag, archetype: s.archetype, realm: s.realm, severity: s.severity, pairs: s.pairs, recorded: film });
        if (s.status === 'memorize') await api.until((r) => r.status !== 'memorize', 30, film);
        if (film) api.mark(`f${L}-play`);
        let tier = 'none';
        const res = await clearFloor(api, {
            record: film,
            onTurn: async (_i, r) => { if (film && r.tier && r.tier !== tier) { tier = r.tier; api.mark(`f${L}-tier-${tier}`); } }
        });
        console.log(`  cleared=${res.cleared} turns=${res.turns} bestTier=${res.bestTier} status=${res.status}`);
        if (!res.cleared) throw new Error(`floor ${L} not cleared (${res.status})`);
        if (film) { api.mark(`f${L}-clear`); api.mark('fx-clear'); }
        if (warden) { wardenDone = true; api.mark('warden-felled'); }
        if (wardenDone && !warden && ++pastWarden >= 2) {
            await api.hold(3, true);
            api.mark('end');
            return;
        }
        await descendFromClear(api, {
            record: film,
            onDoors: film ? async () => { api.mark(`f${L}-doors`); await api.hold(1.8, true); } : undefined
        });
        if (film) api.mark(`f${L}-left`);
    }
}
