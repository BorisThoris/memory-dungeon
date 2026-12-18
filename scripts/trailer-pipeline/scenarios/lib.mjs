// Shared moves for the trailer's scenarios: start a run from the menu, play a floor as a careful player,
// leave a cleared floor through the store stop and the realm doors. All off camera unless `record` is set.

/** From boot to the first floor's study period, through the game's own menu (Play, then Start run). */
export async function startRun(api, { record = false } = {}) {
    await waitMenu(api);
    console.log('menu up');
    for (let i = 0; i < 600 && !(await api.exists('[data-testid="choose-path-screen"]')); i++) {
        if (i % 20 === 0) await api.page.getByRole('group', { name: /primary actions/i }).getByRole('button', { name: /^play$/i }).first().evaluate((el) => el.click()).catch(() => {});
        await api.skip(0.1);
    }
    await api.skip(0.6);
    if (!(await api.page.getByRole('button', { name: 'Start run', exact: true }).first().evaluate((el) => { el.click(); return true; }).catch(() => false))) { await api.still('debug-no-start'); throw new Error('no Start run button'); }
    console.log('run starting');
    // The run's loading screen waits on every asset; virtual time pauses while a fetch is pending.
    for (let i = 0; i < 1200; i++) {
        const s = await api.run();
        if (s.boardUp && (s.status === 'memorize' || s.status === 'playing')) break;
        await api.hold(0.1, record);
    }
}

export async function waitMenu(api) {
    for (let i = 0; i < 1800; i++) {
        if (await api.exists('[data-testid="startup-intro-overlay"]')) await api.clickText(/Continue to game/);
        const menuUp = await api.page.getByRole('group', { name: /primary actions/i }).getByRole('button', { name: /^play$/i }).count().catch(() => 0);
        if (menuUp && !(await api.exists('[data-testid="startup-intro-overlay"]'))) break;
        await api.skip(0.1);
    }
    await api.skip(1.0);
}

/**
 * Plays the floor to its clear as a player who remembers every card (`wrongEvery` misses on purpose every n-th
 * turn). `onTurn(i, run)` runs before each turn. Returns how it ended and the highest chain tier seen.
 */
export async function clearFloor(api, { record = false, wrongEvery = 0, onTurn, maxTurns = 400, settle = 0.9, gap = 0.35 } = {}) {
    const order = ['none', 'clean', 'sharp', 'fever'];
    let bestTier = 'none';
    let turns = 0;
    let stalls = 0;
    let flippedWait = 0;
    await api.until((r) => r.status === 'playing', 30, record);
    for (let i = 0; i < maxTurns; i++) {
        const s = await api.run();
        if (s.tier && order.indexOf(s.tier) > order.indexOf(bestTier)) bestTier = s.tier;
        if (s.status === 'levelComplete' || s.status === 'gameOver' || s.view !== 'playing') return { cleared: s.status === 'levelComplete', turns, bestTier, status: s.status };
        if (s.status === 'playing' && s.flipped.length === 1) {
            // A card left face up (a turn the rules held open): finish it with its partner, or any card.
            if (++flippedWait === 30) {
                await dumpStall(api, s.level);
                const partner = s.hidden.find((t) => t.k === s.flipped[0].k && t.id !== s.flipped[0].id) ?? s.hidden[0];
                if (partner) { await api.press(partner.id); await api.hold(settle, record); }
                flippedWait = 0;
                continue;
            }
        } else flippedWait = 0;
        if (s.status !== 'playing' || s.flipped.length > 0) { await api.hold(0.1, record); continue; }
        if (onTurn) await onTurn(turns, s);
        const wrong = wrongEvery > 0 && turns > 0 && turns % wrongEvery === 0;
        if (!(await api.playTurn({ wrong, settle, gap, record }))) {
            stalls++;
            if (stalls === 20) await dumpStall(api, s.level);
            if (stalls >= 20 && !(await anyPair(api, { record, gap, settle }))) { await api.hold(0.1, record); }
            else if (stalls < 20) await api.hold(0.1, record);
            continue;
        }
        stalls = 0;
        turns++;
    }
    const s = await api.run();
    return { cleared: s.status === 'levelComplete', turns, bestTier, status: s.status };
}

/** From a cleared floor to the next floor's board: the clear beat, the store stop (Descend), the realm doors. */
export async function descendFromClear(api, { record = false, onStore, onDoors, doorPick = 'calm', storeHold = 0 } = {}) {
    const level = (await api.run()).level;
    for (let i = 0; i < 900; i++) {
        const s = await api.run();
        if (s.level !== level && s.boardUp) break;
        if (s.status === 'gameOver' || s.view === 'gameOver') throw new Error(`run ended on floor ${level}`);
        if (await api.exists('[data-testid="store-leave-anyway"]')) { await api.click('[data-testid="store-leave-anyway"]'); await api.hold(0.4, record); continue; }
        if (await api.exists('[data-testid="store-descend"]')) {
            if (onStore) { await onStore(); onStore = null; await api.hold(storeHold, record); }
            await api.click('[data-testid="store-descend"]');
            await api.hold(0.5, record);
            continue;
        }
        if (await api.exists('[data-testid^="realm-door-"]')) {
            if (onDoors) { await onDoors(); onDoors = null; }
            const picked = (await api.click(`[data-testid^="realm-door-"][data-severity="${doorPick}"]`)) || (await api.click('[data-testid="realm-door-0"]'));
            if (!picked) throw new Error('doors up but none clickable');
            await api.hold(0.6, record);
            continue;
        }
        // The floor-clear beat continues on its own or on a press.
        if (s.status === 'levelComplete') await api.clickText(/^\s*(Continue|Next floor|Onward|Descend into Endless)\s*$/i);
        await api.hold(0.2, record);
    }
}

/** At a store stop: buy the first relic the purse covers (the receipt shows), as a player building a run would. */
export async function buyRelic(api, { record = false } = {}) {
    const bought = await api.page.evaluate(() => {
        const b = [...document.querySelectorAll('[data-testid^="store-buy-"]')].find((x) => !x.disabled);
        if (!b) return null;
        b.scrollIntoView({ block: 'center' });
        b.click();
        return b.getAttribute('data-testid');
    });
    await api.hold(0.2, record);
    return bought;
}

/** What the board holds when the careful player finds no turn: every tile's state and flags, and a still. */
async function dumpStall(api, level) {
    const tiles = await api.storeDo(`(store) => (store.getState().run?.board?.tiles ?? []).map((t) => ({ id: t.id, k: t.pairKey, s: t.state, frost: t.frost, vined: t.vined, seq: t.seq, flipped: (store.getState().run?.board?.flippedTileIds ?? []).includes(t.id) }))`);
    const run = await api.storeDo(`(store) => { const r = store.getState().run; return { status: r?.status, sticky: r?.stickyBlockIndex, mutators: r?.activeMutators, flippedTileIds: r?.board?.flippedTileIds }; }`);
    const fs = await import('node:fs');
    const path = await import('node:path');
    fs.writeFileSync(path.join(api.args.out, `stall-L${level}.json`), JSON.stringify({ run, tiles }, null, 1));
    await api.still(`stall-L${level}`);
    console.log(`  stall on floor ${level}: dumped the board`);
}

/** Fallback turn: any two face-down cards of one kind, frozen or vined or not (the rules refuse what cannot be turned). */
let anyPairCalls = 0;
async function anyPair(api, { record, gap, settle }) {
    const tiles = await api.storeDo(`(store) => (store.getState().run?.board?.tiles ?? []).filter((t) => t.state === 'hidden').map((t) => ({ id: t.id, k: t.pairKey, stuck: t.vined === true || (t.frost ?? 0) > 0 }))`);
    const by = new Map();
    for (const t of tiles) by.set(t.k, [...(by.get(t.k) ?? []), t.id]);
    // Free cards first; a frozen or vined pair last (and a different one each call, so a refused pair cannot loop).
    const pairs = [...by.values()].filter((v) => v.length >= 2);
    const free = pairs.filter((v) => !tiles.find((t) => t.id === v[0]).stuck && !tiles.find((t) => t.id === v[1]).stuck);
    anyPairCalls++;
    const pool = free.length ? free : pairs;
    const pair = pool[anyPairCalls % Math.max(1, pool.length)];
    if (!pair) return false;
    await api.press(pair[0]);
    await api.hold(gap, record);
    await api.press(pair[1]);
    await api.hold(settle, record);
    return true;
}
