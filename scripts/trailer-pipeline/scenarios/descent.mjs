// The trailer's one long take: a whole run from the menu, played by a player who remembers every card, on the
// test pace (`--query pace=fast`; the TEST tag is hidden by the capture) so it meets the Colossus on floor 7 and
// the Warden at the bottom in one sitting. On camera: floors 1, 2, 4 and 7 whole (study, play, clear, doors),
// the first store stop with a relic bought, every boss floor whole, and the first floors past the Warden.
// Off camera: the floors in between. Marks name every beat the edit cuts on (marks.json).
import { startRun, clearFloor, descendFromClear, buyRelic } from './lib.mjs';

export async function run(api) {
    await startRun(api);
    const onCamera = new Set([1, 2, 4, 7]);
    let storesFilmed = 0;
    let wardenDone = false;
    let pastWarden = 0;
    for (let n = 0; n < 60; n++) {
        const s = await api.run();
        const L = s.level;
        const boss = s.floorTag === 'boss' || s.archetype === 'warden_hall';
        const film = onCamera.has(L) || boss || wardenDone;
        console.log(`FLOOR ${L} tag=${s.floorTag} arch=${s.archetype} realm=${s.realm}/${s.severity} pairs=${s.pairs} film=${film}`);
        api.mark(`f${L}-board`, { level: L, tag: s.floorTag, archetype: s.archetype, realm: s.realm, severity: s.severity, pairs: s.pairs, recorded: film });
        if (s.status === 'memorize') {
            await api.until((r) => r.status !== 'memorize', 30, film);
        }
        if (film) api.mark(`f${L}-play`);
        let tier = 'none';
        const res = await clearFloor(api, {
            record: film,
            onTurn: async (_i, r) => { if (film && r.tier && r.tier !== tier) { tier = r.tier; api.mark(`f${L}-tier-${tier}`); } }
        });
        console.log(`  cleared=${res.cleared} turns=${res.turns} bestTier=${res.bestTier} status=${res.status}`);
        if (!res.cleared) throw new Error(`floor ${L} not cleared (${res.status})`);
        if (film) { api.mark(`f${L}-clear`); api.mark('fx-clear'); }
        if (s.archetype === 'warden_hall') { wardenDone = true; api.mark('warden-felled'); }
        if (wardenDone && L > 0 && s.archetype !== 'warden_hall' && ++pastWarden >= 2) {
            await api.hold(3, true);
            api.mark('end');
            return;
        }
        const filmStore = storesFilmed === 0;
        await descendFromClear(api, {
            record: film,
            onStore: async () => {
                if (!filmStore) return;
                storesFilmed++;
                api.mark('store');
                await api.hold(1.6, true);
                const bought = await buyRelic(api, { record: true });
                api.mark('store-buy', { bought });
                await api.hold(2.4, true);
                api.mark('store-leave');
            },
            onDoors: film ? async () => { api.mark(`f${L}-doors`); await api.hold(1.8, true); } : undefined
        });
        if (film) api.mark(`f${L}-left`);
    }
}
