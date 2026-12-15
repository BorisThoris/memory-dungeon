import { describe, expect, it } from 'vitest';
import type { RelicId, RunState } from './contracts';
import { createNewRun, finishMemorizePhase, flipTile, resolveBoardTurn } from './game';
import type { RelicPoolHook } from './relic-pool-hooks';
import {
    createRelicPoolDispatch,
    onPoolChainLink,
    onPoolFlip,
    onPoolFloorClear,
    onPoolFloorStart,
    onPoolMatch,
    onPoolMiss,
    onPoolStasisLock,
    POOL_PRICE_BY_RARITY,
    POOL_RELICS,
    poolComboLinks,
    poolComboShield,
    poolFloorLimits,
    poolMissCost,
    RELIC_POOL_FAMILY,
    RELIC_POOL_FROM,
    RELIC_POOL_HOOKS,
    RELIC_POOL_IDS,
    RELIC_POOL_READY,
    relicPoolFromFor,
    RELIC_POOL_REWORKS,
    relicPool,
    relicPoolBody,
    relicPoolCodexText,
    relicPoolOffered,
    relicPoolReworks
} from './relic-pool-rules';
import { KINDLING_POOL_FROM } from './relic-pool-kindling';
import { WORKSHOP_POOL_FROM } from './relic-pool-workshop';
import { HARVEST_POOL_FROM, HARVEST_POOL_READY } from './relic-pool-harvest';
import { FORGE_POOL_FROM, FORGE_POOL_READY } from './relic-pool-forge';
import { LOOM_POOL_FROM, LOOM_POOL_READY, LOOM_RETIED_FROM } from './relic-pool-loom';
import { WAYFINDING_118_FROM, WAYFINDING_POOL_FROM } from './relic-pool-wayfinding';
import { relicDesign } from './relic-design-rules';
import { isRelicId, relicText } from './run-relic-rules';
import { rollStoreStock } from './run-store-rules';
import { storeRelicPool } from './run-soak';
import { RELIC_RARITY, RELIC_WORKS_WITH, relicRarity, worksWithHeld } from './stop-choice-rules';

const at113 = { runRulesVersion: RELIC_POOL_FROM - 1 };
const at114 = { runRulesVersion: RELIC_POOL_FROM };

/**
 * A run on the board at `rulesVersion`, holding `relics` (by default all eighteen roster relics), so a hook that
 * should not act has every chance to. What each ready relic does is its own family's tests' business.
 */
const poolRun = (rulesVersion: number, relics: readonly RelicId[] = RELIC_POOL_IDS): RunState => {
    const run = finishMemorizePhase(createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless', runSeed: 114_001 }));
    return { ...run, runRulesVersion: rulesVersion, relics: [...relics] };
};

/** The roster's "works with" column, as pairs of a pool relic and a relic it names (traits are tags, not relics). */
const ROSTER_PAIRS: ReadonlyArray<readonly [RelicId, RelicId]> = [
    ['lead_apron', 'deep_pockets'],
    ['conduit_lens', 'frenzy_dial'],
    ['conduit_lens', 'gilded_chain'],
    ['conduit_coil', 'tallow_candle'],
    ['stasis_anchor', 'long_look'],
    ['echo_bell', 'tallow_candle'],
    ['echo_drum', 'frenzy_dial'],
    ['bone_heart', 'long_look'],
    ['chalk_mark', 'long_look'],
    ['whisper_coin', 'gilded_chain'],
    ['spyglass', 'tallow_candle'],
    ['cornerstone', 'interest_coin'],
    ['keystone', 'gilded_chain'],
    ['hot_streak', 'frenzy_dial'],
    ['hot_streak', 'gamblers_purse'],
    ['blood_price', 'gamblers_purse'],
    ['mend_thread', 'deep_pockets'],
    ['mend_thread', 'second_wind'],
    ['clean_sweep', 'interest_coin'],
    // Two relics of one trait work together.
    ['heavy_mallet', 'lead_apron'],
    ['conduit_lens', 'conduit_coil'],
    ['stasis_anchor', 'stasis_seal'],
    ['echo_bell', 'echo_drum']
];

describe('the relic pool seam (rules 114)', () => {
    it('starts at rules 114, and readies only roster relics', () => {
        expect(relicPool(at113)).toBe(false);
        expect(relicPool(at114)).toBe(true);
        for (const id of RELIC_POOL_READY) expect(id in RELIC_POOL_FAMILY || RELIC_POOL_REWORKS.includes(id), id).toBe(true);
    });

    it('ships exactly the rules-114 set: nine of the twenty, frozen', () => {
        /*
         * `RELIC_POOL_READY` is not gated by a rules version: every rules-114 run (and its replay, its seed's shelves, the
         * soak's baselines) reads today's list. So this set is frozen for rules 114. A held-back relic that ships later
         * needs its own rules-version gate (a `RELIC_POOL_READY_FROM_<n>` list read through `relicPoolOffered` and the
         * dispatcher), not a line added here: adding it here would change rules-114 shelves and runs after the fact.
         * The eleven held back (built, hall-walked, not offered) were measured useless or negative by the R7 flags, or
         * diluting the store's gain (200-seed store ablations, `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`).
         */
        expect([...RELIC_POOL_READY].filter((id) => relicPoolFromFor(id) === RELIC_POOL_FROM).sort()).toEqual(['blood_price', 'bone_heart', 'cartographers_pin', 'cinder_heart', 'conduit_coil', 'hot_streak', 'lead_apron', 'mend_thread', 'stasis_anchor']);
        // Rules 117 (`relic-pool-wayfinding.ts`): the Compass Needle, behind its own gate; the Scout's Cord is held back.
        expect([...RELIC_POOL_READY].filter((id) => relicPoolFromFor(id) === WAYFINDING_POOL_FROM).sort()).toEqual(['compass_needle']);
        for (const id of ['compass_needle', 'scouts_cord'] as const) expect(relicPoolFromFor(id), id).toBe(WAYFINDING_POOL_FROM);
        // Rules 118: Mason's Square and the Lodestone, behind their own gate; the Plumb Line is held back.
        expect([...RELIC_POOL_READY].filter((id) => relicPoolFromFor(id) === WAYFINDING_118_FROM).sort()).toEqual(['lodestone', 'masons_square']);
        for (const id of ['plumb_line', 'masons_square', 'lodestone'] as const) expect(relicPoolFromFor(id), id).toBe(WAYFINDING_118_FROM);
        // Rules 119 (`relic-pool-kindling.ts`): the Bellows, behind its own gate; the Fuse Cord and the Powder Keg are held back.
        expect([...RELIC_POOL_READY].filter((id) => relicPoolFromFor(id) === KINDLING_POOL_FROM).sort()).toEqual(['bellows']);
        for (const id of ['bellows', 'fuse_cord', 'powder_keg'] as const) expect(relicPoolFromFor(id), id).toBe(KINDLING_POOL_FROM);
        // Rules 120 (`relic-pool-workshop.ts`): the Jeweler's Loupe and the Gravedigger's Spade, behind their own gate; the Almanac is held back.
        expect([...RELIC_POOL_READY].filter((id) => relicPoolFromFor(id) === WORKSHOP_POOL_FROM).sort()).toEqual(['gravediggers_spade', 'jewelers_loupe']);
        for (const id of ['jewelers_loupe', 'gravediggers_spade', 'almanac'] as const) expect(relicPoolFromFor(id), id).toBe(WORKSHOP_POOL_FROM);
        // Rules 123 (built as 121) (`relic-pool-loom.ts`): what the loom family ships, behind its own gate.
        expect([...RELIC_POOL_READY].filter((id) => relicPoolFromFor(id) === LOOM_POOL_FROM).sort()).toEqual(['pendulum']);
        expect(relicPoolFromFor('pendulum')).toBe(LOOM_POOL_FROM);
        // Rules 125: the Knot and the Chain redesigned, behind their own gate; both are held back.
        expect([...RELIC_POOL_READY].filter((id) => relicPoolFromFor(id) === LOOM_RETIED_FROM)).toEqual([]);
        expect([...LOOM_POOL_READY]).toEqual(['pendulum']);
        for (const id of ['kinship_knot', 'surveyors_chain'] as const) expect(relicPoolFromFor(id), id).toBe(LOOM_RETIED_FROM);
        // Rules 126 (`relic-pool-harvest.ts`): the Scythe, behind its own gate; the Sickle and the Gleaner's Basket are held back.
        expect([...RELIC_POOL_READY].filter((id) => relicPoolFromFor(id) === HARVEST_POOL_FROM)).toEqual(['scythe']);
        expect([...HARVEST_POOL_READY]).toEqual(['scythe']);
        for (const id of ['scythe', 'sickle', 'gleaners_basket'] as const) expect(relicPoolFromFor(id), id).toBe(HARVEST_POOL_FROM);
        // Rules 127 (`relic-pool-forge.ts`): the Flint, behind its own gate; the Anvil and the Quench Tongs are held back.
        expect([...RELIC_POOL_READY].filter((id) => relicPoolFromFor(id) === FORGE_POOL_FROM)).toEqual([...FORGE_POOL_READY]);
        expect([...FORGE_POOL_READY]).toEqual(['flint']);
        for (const id of ['flint', 'anvil', 'quench_tongs'] as const) expect(relicPoolFromFor(id), id).toBe(FORGE_POOL_FROM);
        const hooked = RELIC_POOL_HOOKS.map((hook) => hook.id);
        expect(new Set(hooked).size, 'one hook per relic').toBe(hooked.length);
        expect(hooked.sort()).toEqual([...RELIC_POOL_IDS, ...RELIC_POOL_REWORKS].sort());
        for (const id of RELIC_POOL_READY) expect(hooked.includes(id), id).toBe(true);
    });

    it('reserves all eighteen roster relics, the two of rules 117, the three of rules 118, the three of rules 119, the three of rules 120 and the three of rules 123 (built as 121), the three of rules 126 and the three of rules 127, each a relic id with a family, a rarity, tags and a design', () => {
        expect(RELIC_POOL_IDS).toHaveLength(38);
        expect(Object.keys(RELIC_POOL_FAMILY).sort()).toEqual([...RELIC_POOL_IDS].sort());
        for (const id of RELIC_POOL_IDS) {
            expect(isRelicId(id), id).toBe(true);
            expect(RELIC_RARITY[id], id).toBeDefined();
            expect(RELIC_WORKS_WITH[id]?.length ?? 0, id).toBeGreaterThan(0);
            expect(relicDesign(id, RELIC_POOL_FROM), id).toBeDefined();
            expect(relicDesign(id, RELIC_POOL_FROM - 1), id).toBeUndefined();
        }
        const families = Object.values(RELIC_POOL_FAMILY);
        expect(families.filter((family) => family === 'trait')).toHaveLength(8);
        expect(families.filter((family) => family === 'board')).toHaveLength(6);
        expect(families.filter((family) => family === 'risk')).toHaveLength(4);
        expect(families.filter((family) => family === 'wayfinding')).toHaveLength(5);
        expect(families.filter((family) => family === 'kindling')).toHaveLength(3);
        expect(families.filter((family) => family === 'workshop')).toHaveLength(3);
        expect(families.filter((family) => family === 'loom')).toHaveLength(3);
        expect(families.filter((family) => family === 'harvest')).toHaveLength(3);
        expect(families.filter((family) => family === 'forge')).toHaveLength(3);
    });

    it('prices each by its rarity and says it in one clause (R4)', () => {
        for (const relic of POOL_RELICS) {
            expect(relic.price, relic.id).toBe(POOL_PRICE_BY_RARITY[RELIC_RARITY[relic.id]!.rarity]);
            expect((relic.body.match(/\./g) ?? []).length, relic.id).toBe(1);
            expect(relicText(relic.id, at114)).toEqual({ title: relic.title, body: relic.body });
        }
    });

    it('makes every pairing the roster names a works-with pairing', () => {
        for (const [id, other] of ROSTER_PAIRS) expect(worksWithHeld(id, [other]), `${id} with ${other}`).toBe(other);
    });

    it('shelves exactly the ready pool relics at rules 114 and none at rules 113, and offers one only once ready', () => {
        expect(storeRelicPool(RELIC_POOL_FROM - 1).filter((id) => id in RELIC_POOL_FAMILY)).toEqual([]);
        expect(storeRelicPool(RELIC_POOL_FROM).filter((id) => id in RELIC_POOL_FAMILY).sort()).toEqual(RELIC_POOL_IDS.filter((id) => RELIC_POOL_READY.has(id) && relicPoolFromFor(id) === RELIC_POOL_FROM).sort());
        expect(storeRelicPool(WAYFINDING_POOL_FROM).filter((id) => id in RELIC_POOL_FAMILY).sort()).toEqual(RELIC_POOL_IDS.filter((id) => RELIC_POOL_READY.has(id) && relicPoolFromFor(id) <= WAYFINDING_POOL_FROM).sort());
        expect(storeRelicPool(WAYFINDING_118_FROM).filter((id) => id in RELIC_POOL_FAMILY).sort()).toEqual(RELIC_POOL_IDS.filter((id) => RELIC_POOL_READY.has(id) && relicPoolFromFor(id) <= WAYFINDING_118_FROM).sort());
        expect(storeRelicPool(KINDLING_POOL_FROM).filter((id) => id in RELIC_POOL_FAMILY).sort()).toEqual(RELIC_POOL_IDS.filter((id) => RELIC_POOL_READY.has(id) && relicPoolFromFor(id) <= KINDLING_POOL_FROM).sort());
        expect(storeRelicPool(WORKSHOP_POOL_FROM).filter((id) => id in RELIC_POOL_FAMILY).sort()).toEqual(RELIC_POOL_IDS.filter((id) => RELIC_POOL_READY.has(id) && relicPoolFromFor(id) <= WORKSHOP_POOL_FROM).sort());
        expect(storeRelicPool(LOOM_POOL_FROM).filter((id) => id in RELIC_POOL_FAMILY).sort()).toEqual(RELIC_POOL_IDS.filter((id) => RELIC_POOL_READY.has(id) && relicPoolFromFor(id) <= LOOM_POOL_FROM).sort());
        expect(storeRelicPool(LOOM_RETIED_FROM).filter((id) => id in RELIC_POOL_FAMILY).sort()).toEqual(RELIC_POOL_IDS.filter((id) => RELIC_POOL_READY.has(id) && relicPoolFromFor(id) <= LOOM_RETIED_FROM).sort());
        expect(storeRelicPool(HARVEST_POOL_FROM).filter((id) => id in RELIC_POOL_FAMILY).sort()).toEqual(RELIC_POOL_IDS.filter((id) => RELIC_POOL_READY.has(id) && relicPoolFromFor(id) <= HARVEST_POOL_FROM).sort());
        expect(storeRelicPool(FORGE_POOL_FROM).filter((id) => id in RELIC_POOL_FAMILY).sort()).toEqual(RELIC_POOL_IDS.filter((id) => RELIC_POOL_READY.has(id)).sort());
        const ready = new Set<RelicId>(['heavy_mallet']);
        expect(relicPoolOffered('heavy_mallet', RELIC_POOL_FROM, new Set<RelicId>())).toBe(false);
        expect(relicPoolOffered('heavy_mallet', RELIC_POOL_FROM, ready)).toBe(true);
        expect(relicPoolOffered('heavy_mallet', RELIC_POOL_FROM - 1, ready)).toBe(false);
        expect(relicPoolOffered('second_wind', RELIC_POOL_FROM - 1)).toBe(true);
    });

    it('puts no pool relic on any rules-113 shelf, and only ready ones on a rules-114 shelf, streak or not, relics held or not', () => {
        for (let seed = 1; seed <= 80; seed += 1) {
            const floor = 3 * (1 + (seed % 13));
            for (const onStreak of [false, true]) {
                for (const held of [[], ['long_look', 'moss_heart']] as RelicId[][]) {
                    const pool = (rulesVersion: number) => rollStoreStock(seed * 7_919, floor, held, rulesVersion, onStreak).filter((item) => item in RELIC_POOL_FAMILY);
                    expect(pool(RELIC_POOL_FROM - 1)).toEqual([]);
                    for (const id of pool(RELIC_POOL_FROM)) expect(RELIC_POOL_READY.has(id as RelicId), id).toBe(true);
                }
            }
        }
    });

    it('keeps the Hearts on their old rule, words and rarity until their rework is ready', () => {
        const none = new Set<RelicId>();
        expect(relicPoolReworks(at114, 'cinder_heart', none)).toBe(false);
        expect(relicPoolBody('bone_heart', at114, none)).toBeUndefined();
        expect(relicRarity('cinder_heart', RELIC_POOL_FROM - 1)).toBe('uncommon');
        expect(relicText('bone_heart', at113)).toEqual(relicText('bone_heart', { runRulesVersion: RELIC_POOL_FROM - 2 }));
        const ready = new Set<RelicId>(['cinder_heart', 'bone_heart']);
        expect(relicPoolReworks(at114, 'cinder_heart', ready)).toBe(true);
        expect(relicPoolReworks(at113, 'cinder_heart', ready)).toBe(false);
        expect(relicPoolBody('bone_heart', at114, ready)).toMatch(/Bone/);
        expect(relicPoolReworks(at114, 'heavy_mallet', new Set<RelicId>(['heavy_mallet']))).toBe(false);
    });

    it('adds nothing to the Codex until a relic ships, then its line', () => {
        expect(relicPoolCodexText(new Set<RelicId>())).toBe('');
        expect(relicPoolCodexText(new Set<RelicId>(['spyglass']))).toContain('**Spyglass**');
        for (const relic of POOL_RELICS) expect(relicPoolCodexText().includes(`**${relic.title}**`), relic.id).toBe(RELIC_POOL_READY.has(relic.id));
    });

    it('returns the very run it was given from every real hook when it may not act: rules 113, or nothing ready, every pool relic held', () => {
        const unready = createRelicPoolDispatch(RELIC_POOL_HOOKS, new Set<RelicId>());
        const cases = [
            { name: 'rules 113, the shipped ready set', run: poolRun(RELIC_POOL_FROM - 1, [...RELIC_POOL_IDS, ...RELIC_POOL_REWORKS]), seam: { onPoolMatch, onPoolMiss, onPoolFlip, onPoolChainLink, onPoolStasisLock, onPoolFloorStart, onPoolFloorClear, poolComboLinks, poolMissCost, poolComboShield, poolFloorLimits } },
            { name: 'rules 114, nothing ready', run: poolRun(RELIC_POOL_FROM, [...RELIC_POOL_IDS, ...RELIC_POOL_REWORKS]), seam: unready }
        ];
        for (const { name, run, seam } of cases) {
            const tiles = run.board!.tiles;
            const next = { ...run, turnsThisFloor: 1 };
            expect(seam.onPoolMatch(run, next, { tiles: [tiles[0]!, tiles[1]!], clears: false, extraLinks: 0 }), name).toBe(next);
            expect(seam.onPoolMiss(run, next, { chargedBase: 2, charged: 2 }), name).toBe(next);
            expect(seam.onPoolFlip(run, next, tiles[0]!.id), name).toBe(next);
            const linked = { ...next, stats: { ...next.stats, currentStreak: 9 } };
            expect(seam.onPoolChainLink(run, linked), name).toBe(linked);
            expect(seam.onPoolStasisLock(run, next, 0), name).toBe(next);
            expect(seam.onPoolFloorStart(run, next), name).toBe(next);
            expect(seam.onPoolFloorClear(run, next), name).toBe(next);
            expect(seam.poolComboLinks(run, [tiles[0]!, tiles[1]!]), name).toBe(0);
            expect(seam.poolMissCost(run, next, 2), name).toBe(2);
            expect(seam.poolComboShield({ ...run, stats: { ...run.stats, currentStreak: 7 } }, [tiles[0]!]), name).toBeNull();
            expect(seam.poolFloorLimits(run), name).toEqual({});
        }
    });

    it('plays a rules-113 floor turn for turn the same holding all eighteen roster relics as holding none', () => {
        // The reworked Hearts are left out: at rules 113 they act on their old rule, as they always have.
        const play = (relics: readonly RelicId[]): RunState[] => {
            let run: RunState = poolRun(RELIC_POOL_FROM - 1, relics);
            const seen: RunState[] = [];
            const hidden = () => run.board!.tiles.filter((tile) => tile.state === 'hidden');
            for (let turn = 0; turn < 12 && run.status === 'playing' && hidden().length >= 2; turn += 1) {
                const [a, b] = turn % 2 === 0 ? [hidden()[0]!, hidden().find((tile) => tile.pairKey === hidden()[0]!.pairKey && tile.id !== hidden()[0]!.id) ?? hidden()[1]!] : [hidden()[0]!, hidden().find((tile) => tile.pairKey !== hidden()[0]!.pairKey) ?? hidden()[1]!];
                run = resolveBoardTurn(flipTile(flipTile(run, a.id), b.id));
                seen.push({ ...run, relics: [] });
            }
            return seen;
        };
        const bare = play([]);
        expect(bare.length).toBeGreaterThan(4);
        expect(play(RELIC_POOL_IDS)).toEqual(bare);
    });
});

describe('the pool dispatch, given hooks', () => {
    const calls: string[] = [];
    const hook: RelicPoolHook = {
        id: 'heavy_mallet',
        maxUsesPerFloor: () => 1,
        onMatch: (run) => {
            calls.push('match');
            return { ...run, gold: (run.gold ?? 0) + 2 };
        },
        comboLinks: () => 1,
        missCost: (_before, _after, charged) => charged - 1,
        onComboBreak: (run) => ({ ...run, turnsThisFloor: 99 })
    };
    const ready = new Set<RelicId>(['heavy_mallet']);
    const dispatch = createRelicPoolDispatch([hook], ready);
    const base = poolRun(RELIC_POOL_FROM, ['heavy_mallet']);
    const tiles = base.board!.tiles;
    const ctx = { tiles: [tiles[0]!, tiles[1]!] as const, clears: false, extraLinks: 0 };

    it('calls a hook only on rules 114, for a ready relic the run holds', () => {
        const gold = base.gold ?? 0;
        expect(dispatch.onPoolMatch(base, base, ctx).gold).toBe(gold + 2);
        expect(dispatch.onPoolMatch({ ...base, runRulesVersion: RELIC_POOL_FROM - 1 }, base, ctx)).toBe(base);
        expect(dispatch.onPoolMatch({ ...base, relics: ['second_wind'] }, base, ctx)).toBe(base);
        expect(createRelicPoolDispatch([hook], new Set()).onPoolMatch(base, base, ctx)).toBe(base);
        expect(calls).toEqual(['match']);
    });

    it('sums links, folds miss costs never under one, and asks for a shield only with a combo standing', () => {
        expect(dispatch.poolComboLinks(base, ctx.tiles)).toBe(1);
        expect(dispatch.poolMissCost(base, base, 2)).toBe(1);
        expect(dispatch.poolMissCost(base, base, 1)).toBe(1);
        expect(dispatch.poolComboShield({ ...base, stats: { ...base.stats, currentStreak: 0 } }, [])).toBeNull();
        expect(dispatch.poolComboShield({ ...base, stats: { ...base.stats, currentStreak: 4 } }, [])?.turnsThisFloor).toBe(99);
        expect(dispatch.poolFloorLimits(base)).toEqual({ heavy_mallet: 1 });
    });
});
