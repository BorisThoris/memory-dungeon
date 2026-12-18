// Scouting, not a take: plays a run from the menu as a careful player with nothing recorded, and saves one
// still per floor (study, mid-floor, clear) with a log line naming the floor, its tag, archetype and realm.
// Used to choose the seeds and floors the takes are cut from. --floors N stops after floor N.
import { startRun, clearFloor, descendFromClear } from './lib.mjs';

export async function run(api) {
    await startRun(api);
    const maxFloor = Number(api.args.floors ?? 12);
    for (let n = 0; n < 40; n++) {
        const s = await api.run();
        console.log(`FLOOR ${s.level} tag=${s.floorTag} arch=${s.archetype} realm=${s.realm}/${s.severity} pairs=${s.pairs} mut=${s.mutators.join(',')}`);
        await api.until((r) => r.status === 'playing', 20, false);
        await api.skip(0.4);
        await api.still(`L${String(s.level).padStart(2, '0')}-a-start`);
        const res = await clearFloor(api, { onTurn: async (i, r) => { if (i === 8) await api.still(`L${String(r.level).padStart(2, '0')}-b-mid-${r.tier}`); } });
        console.log(`  cleared=${res.cleared} turns=${res.turns} bestTier=${res.bestTier} status=${res.status}`);
        await api.still(`L${String(s.level).padStart(2, '0')}-c-clear`);
        if (!res.cleared || s.level >= maxFloor) break;
        await descendFromClear(api, { onStore: () => api.still(`L${String(s.level).padStart(2, '0')}-d-store`), onDoors: () => api.still(`L${String(s.level).padStart(2, '0')}-e-doors`) });
    }
}
