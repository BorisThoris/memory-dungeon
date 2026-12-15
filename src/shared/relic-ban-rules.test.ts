import { describe, expect, it } from 'vitest';
import { GAME_RULES_VERSION, type RelicId } from './contracts';
import {
    bannableRelics,
    decodeRelicBans,
    encodeRelicBans,
    legalRelicBans,
    RELIC_BAN_LIMIT,
    RELIC_BAN_ORDER,
    relicBanBuckets,
    relicBanCap,
    relicBanRefusal,
    RELIC_BANS_FROM,
    toggleRelicBan
} from './relic-ban-rules';
import { createNewRun } from './run-creation-rules';
import { rerollStopShelf, rollStopOfferRanks, rollStoreStock, stopShelfRelics, type StoreRun } from './run-store-rules';
import { isRelicId } from './run-relic-rules';
import { soakRelicBans } from './run-soak';
import { createRunFromShareKey } from './run-from-share-key';
import { describeRunShareKey, encodeRunShareKey, parseRunShareKey } from './run-share-key';

const NINE_COMMONS: readonly RelicId[] = ['compass_needle', 'masons_square', 'lodestone', 'bellows', 'jewelers_loupe', 'gravediggers_spade', 'mend_thread', 'cartographers_pin', 'lead_apron'];

describe('relic-ban-rules', () => {
    it('bans a third of the shelf’s pool, never more than ten: nine of 27 at rules 120, none before rules 113', () => {
        expect(bannableRelics(120)).toHaveLength(27);
        expect(relicBanCap(120)).toBe(9);
        // Rules 125: the redesigned Knot and Chain stay held back, so the shelf stays at twenty-eight and the cap at nine.
        expect(bannableRelics(125)).toHaveLength(28);
        expect(relicBanCap(125)).toBe(9);
        expect(bannableRelics(126)).toHaveLength(29);
        expect(relicBanCap(126)).toBe(9);
        // Rules 127: the Flint joins the shelf, thirty relics, so the cap (a third of the shelf) rises to ten.
        expect(bannableRelics(127)).toHaveLength(30);
        expect(relicBanCap(127)).toBe(10);
        expect(relicBanCap(GAME_RULES_VERSION)).toBeLessThanOrEqual(RELIC_BAN_LIMIT);
        expect(bannableRelics(RELIC_BANS_FROM - 1)).toEqual([]);
        expect(legalRelicBans(NINE_COMMONS, RELIC_BANS_FROM - 1)).toEqual([]);
        expect(relicBanRefusal([], 'compass_needle', RELIC_BANS_FROM - 1)).toBe('closed');
    });

    it('keeps the share key’s order append-only and holds every relic a shelf can offer', () => {
        // Pinned: a relic's place is its bit in a share key. Append new relics; never move one.
        expect(RELIC_BAN_ORDER.slice(0, 46).join(',')).toBe(
            'deep_pockets,gilded_chain,long_look,tallow_candle,cinder_heart,tide_heart,moss_heart,bone_heart,minted_halo,frenzy_dial,glass_crown,interest_coin,second_wind,gamblers_purse,heavy_mallet,lead_apron,conduit_lens,conduit_coil,stasis_anchor,stasis_seal,echo_bell,echo_drum,chalk_mark,whisper_coin,spyglass,cartographers_pin,cornerstone,keystone,hot_streak,blood_price,mend_thread,clean_sweep,compass_needle,scouts_cord,plumb_line,masons_square,lodestone,bellows,fuse_cord,powder_keg,jewelers_loupe,gravediggers_spade,almanac,kinship_knot,pendulum,surveyors_chain'
        );
        for (let rules = RELIC_BANS_FROM; rules <= GAME_RULES_VERSION; rules += 1) {
            for (const id of bannableRelics(rules)) expect(RELIC_BAN_ORDER).toContain(id);
        }
        expect(new Set(RELIC_BAN_ORDER).size).toBe(RELIC_BAN_ORDER.length);
    });

    it('drops what the rules refuse: an unknown or held-back relic, a repeat, one past the cap, the last own relic of a rarity', () => {
        expect(legalRelicBans(['almanac', 'misers_purse', 'compass_needle', 'compass_needle'], 120)).toEqual(['compass_needle']);
        expect(legalRelicBans([...NINE_COMMONS, 'conduit_coil'], 120)).toEqual(legalRelicBans(NINE_COMMONS, 120));
        expect(legalRelicBans(NINE_COMMONS, 120)).toHaveLength(9);
        expect(relicBanRefusal(NINE_COMMONS, 'conduit_coil', 120)).toBe('cap');
        // The three rares: two may go, the third keeps its rarity's own place.
        expect(legalRelicBans(['minted_halo', 'blood_price', 'glass_crown'], 120)).toEqual(['minted_halo', 'blood_price']);
        expect(relicBanRefusal(['minted_halo', 'blood_price'], 'glass_crown', 120)).toBe('rarity');
        for (const list of [legalRelicBans(['minted_halo', 'blood_price', 'tide_heart', 'moss_heart', 'bone_heart', 'second_wind', 'stasis_anchor', 'tallow_candle', 'long_look'], 120)]) {
            const buckets = relicBanBuckets(list, 120);
            for (const bucket of Object.values(buckets)) {
                expect(bucket.drawable).toBeGreaterThanOrEqual(3);
                expect(bucket.own).toBeGreaterThanOrEqual(1);
            }
        }
    });

    it('toggles a ban on and off, and refuses a press the rules would drop', () => {
        expect(toggleRelicBan(undefined, 'bellows', 120)).toEqual(['bellows']);
        expect(toggleRelicBan(['bellows'], 'bellows', 120)).toEqual([]);
        expect(toggleRelicBan(NINE_COMMONS, 'conduit_coil', 120)).toBeNull();
        expect(toggleRelicBan(['minted_halo', 'blood_price'], 'glass_crown', 120)).toBeNull();
        expect(toggleRelicBan(['bellows'], 'almanac', 120)).toBeNull();
    });

    it('stores a list on a run only when it bans something, held to the run’s rules; a table never bans', () => {
        expect('relicBans' in createNewRun(0, { runSeed: 5 })).toBe(false);
        expect('relicBans' in createNewRun(0, { runSeed: 5, relicBans: [] })).toBe(false);
        expect('relicBans' in createNewRun(0, { runSeed: 5, relicBans: ['almanac'] })).toBe(false);
        // Held at rules 126, whose cap is nine (rules 127's thirty relics lift it to ten).
        expect(createNewRun(0, { runSeed: 5, relicBans: [...NINE_COMMONS, 'conduit_coil'], runRulesVersionOverride: 126 }).relicBans).toEqual(legalRelicBans(NINE_COMMONS, 126));
        expect(createNewRun(0, { runSeed: 5, relicBans: [...NINE_COMMONS, 'conduit_coil', 'stasis_anchor'] }).relicBans).toEqual(legalRelicBans([...NINE_COMMONS, 'conduit_coil'], GAME_RULES_VERSION));
        expect('relicBans' in createNewRun(0, { runSeed: 5, relicBans: NINE_COMMONS, passAndPlaySeats: 2 })).toBe(false);
        expect('relicBans' in createNewRun(0, { runSeed: 5, relicBans: NINE_COMMONS, runRulesVersionOverride: RELIC_BANS_FROM - 1 })).toBe(false);
    });

    it('never shelves a banned relic, where the same stops without the list do', () => {
        const bans = legalRelicBans(NINE_COMMONS, 120);
        let shownUnbanned = 0;
        for (let seed = 1; seed <= 300; seed += 1) {
            for (const floor of [3, 21, 45]) {
                const owned: RelicId[] = seed % 2 === 0 ? ['long_look'] : [];
                const stock = rollStoreStock(seed * 7_919, floor, owned, 120, seed % 3 === 0, undefined, undefined, bans);
                expect(stock.filter((id) => isRelicId(id) && bans.includes(id))).toEqual([]);
                expect(stock.filter(isRelicId)).toHaveLength(3);
                expect(Object.keys(rollStopOfferRanks(seed * 7_919, floor, owned, 120, false, undefined, undefined, bans)).filter((id) => bans.includes(id as RelicId))).toEqual([]);
                shownUnbanned += rollStoreStock(seed * 7_919, floor, owned, 120, seed % 3 === 0).filter((id) => isRelicId(id) && bans.includes(id)).length;
                let run: StoreRun | null = { gold: 500, storePurchases: {}, missBank: [], board: { level: floor } as StoreRun['board'], peekCharges: 0, shuffleCharges: 0, bombCharges: 0, relics: owned, storeStock: stock, runRulesVersion: 120, runSeed: seed * 7_919, relicBans: bans };
                for (let reroll = 0; reroll < 3 && run; reroll += 1) {
                    run = rerollStopShelf(run);
                    if (run) expect(stopShelfRelics(run).filter((id) => bans.includes(id))).toEqual([]);
                }
            }
        }
        // Not vacuous: without the list these stops put the banned relics on their shelves hundreds of times.
        expect(shownUnbanned).toBeGreaterThan(300);
    });

    it('draws an empty list exactly as no list', () => {
        for (let seed = 1; seed <= 100; seed += 1) {
            for (const rules of [100, 113, 116, 120]) {
                expect(rollStoreStock(seed, 6, [], rules, false, undefined, undefined, [])).toEqual(rollStoreStock(seed, 6, [], rules, false));
            }
        }
    });

    it('writes the list in a share key before the seed, which an older build’s pattern refuses, and reads it back', () => {
        expect(decodeRelicBans(encodeRelicBans(NINE_COMMONS))?.sort()).toEqual([...NINE_COMMONS].sort());
        expect(encodeRelicBans([])).toBe('0');
        // A bit past the last relic in the order names nothing this build has (52 relics at rules 127 fill thirteen nibbles exactly).
        expect(decodeRelicBans('f'.repeat(Math.ceil(RELIC_BAN_ORDER.length / 4) + 1))).toBeNull();
        const run = createNewRun(0, { runSeed: 4242, relicBans: NINE_COMMONS });
        const described = describeRunShareKey(run);
        if ('refusal' in described) throw new Error(described.refusal);
        const key = encodeRunShareKey(described.key);
        expect(key).toMatch(/^md1:classic:\d+:b[0-9a-f]+:4242$/u);
        // The pattern every build before the ban list used, copied literally: it finds no key in a banned run's.
        expect(/md1:([a-z_]+):(\d+):(\d+)(?::(survive|study|score|evolve))?(?::d(\d+))?/iu.exec(key)).toBeNull();
        const parsed = parseRunShareKey(`Play my run: ${key}`);
        expect(parsed?.relicBans).toEqual(run.relicBans);
        expect(createRunFromShareKey(parsed!, 0).relicBans).toEqual(run.relicBans);
        // A run without a list writes the key it always did, and its shared run bans nothing.
        const plain = describeRunShareKey(createNewRun(0, { runSeed: 4242 }));
        if ('refusal' in plain) throw new Error(plain.refusal);
        expect(encodeRunShareKey(plain.key)).toBe(`md1:classic:${GAME_RULES_VERSION}:4242`);
        expect('relicBans' in createRunFromShareKey(parseRunShareKey(encodeRunShareKey(plain.key))!, 0)).toBe(false);
    });

    it('gives the soak a random legal list on its own die', () => {
        const list = soakRelicBans(31_337, 10);
        expect(list).toHaveLength(relicBanCap(GAME_RULES_VERSION));
        expect(legalRelicBans(list, GAME_RULES_VERSION)).toEqual(list);
        expect(soakRelicBans(31_337, 10)).toEqual(list);
        expect(soakRelicBans(1_000_003, 10)).not.toEqual(list);
    });
});
