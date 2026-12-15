import type { RelicId, RunState } from './contracts';
import { RANKED_RELIC_IDS, rarityRanks } from './rarity-rank-rules';
import { stopShelfPool } from './run-store-rules';
import { RELIC_RARITIES, relicRarity, STOP_CHOICE_FROM, STOP_SHELF_RELICS, type RelicRarity } from './stop-choice-rules';
import { runNonNegativeInteger } from './run-number-guards';

/**
 * The ban list (competitor gap 4 of `docs/product/COMPETITOR_GAPS_2026-12-08.md`; Replicat bans up to 10 items).
 *
 * The player bans store relics in the Collection; a banned relic is never drawn for a stop's shelf. The list is a
 * run input: `createNewRun` holds the profile's list (or a share key's) to these rules and stores what is left on the
 * run (`RunState.relicBans`), so the run replays and a shared seed carries it (`run-share-key.ts`). The store leaves
 * it out of the shelf's candidates in one place (`stopShelfCandidates`), so the opening shelf, its ranks, a reroll and
 * the works-with swap all draw without the banned relics.
 *
 * No rules bump: an empty list is stored as no field at all, filters nothing, and every shelf draws bit for bit as it
 * did. Only a run that bans something draws differently, and no run before this one had a list.
 *
 * The limits, held here and not only in the Collection:
 * - only a relic the run's shelf can offer (at some floor, on a streak too) can be banned;
 * - at most a third of that pool, never more than ten (`RELIC_BAN_LIMIT`): nine of the 27 at rules 120;
 * - each rarity keeps at least three relics the shelf can draw at it off a streak (a ranked relic counts in every
 *   bucket, `rarity-rank-rules.ts`), one of them its own, so three draws of one rarity can still fill the shelf
 *   without falling back to another rarity. At rules 120 that keeps one of the three rares unbannable.
 */

/** The rules a ban list applies from: the shelf drawn by rarity (`stop-choice-rules.ts`, rules 113). Before: no bans. */
export const RELIC_BANS_FROM = STOP_CHOICE_FROM;
/** The most relics a list may ban, however large the pool grows (Replicat's ten). */
export const RELIC_BAN_LIMIT = 10;
/** A list may ban one relic in this many of the pool. */
export const RELIC_BAN_POOL_SHARE = 3;
/** The fewest own-rarity relics a bucket keeps. */
const OWN_RARITY_FLOOR = 1;

export const relicBansOpen = (rulesVersion: number | undefined): boolean => runNonNegativeInteger(rulesVersion) >= RELIC_BANS_FROM;

/**
 * The share key's order (`run-share-key.ts` writes a ban list as a bit per relic in this order). **Append only:** a
 * relic's place is its bit, so moving one would read an old key's bans as other relics. Every relic a current shelf
 * can offer must be here (`relic-ban-rules.test.ts`); the held-back pool relics are here already for when they ship.
 */
export const RELIC_BAN_ORDER: readonly RelicId[] = [
    'deep_pockets', 'gilded_chain', 'long_look', 'tallow_candle',
    'cinder_heart', 'tide_heart', 'moss_heart', 'bone_heart', 'minted_halo', 'frenzy_dial', 'glass_crown', 'interest_coin',
    'second_wind', 'gamblers_purse',
    'heavy_mallet', 'lead_apron', 'conduit_lens', 'conduit_coil', 'stasis_anchor', 'stasis_seal', 'echo_bell', 'echo_drum',
    'chalk_mark', 'whisper_coin', 'spyglass', 'cartographers_pin', 'cornerstone', 'keystone',
    'hot_streak', 'blood_price', 'mend_thread', 'clean_sweep',
    'compass_needle', 'scouts_cord', 'plumb_line', 'masons_square', 'lodestone',
    'bellows', 'fuse_cord', 'powder_keg',
    'jewelers_loupe', 'gravediggers_spade', 'almanac',
    'kinship_knot', 'pendulum', 'surveyors_chain',
    'scythe', 'sickle', 'gleaners_basket',
    'flint', 'anvil', 'quench_tongs'
];

const banOrder = (id: RelicId): number => {
    const at = RELIC_BAN_ORDER.indexOf(id);
    return at < 0 ? RELIC_BAN_ORDER.length : at;
};
const inBanOrder = (ids: readonly RelicId[]): RelicId[] => [...ids].sort((a, b) => banOrder(a) - banOrder(b));

/** Every relic a list may ban on these rules: what a stop's shelf can offer at some floor, a streak's gambles too. */
export const bannableRelics = (rulesVersion: number | undefined): RelicId[] =>
    relicBansOpen(rulesVersion) ? inBanOrder(stopShelfPool(runNonNegativeInteger(rulesVersion), true).filter((id) => RELIC_BAN_ORDER.includes(id))) : [];

/** How many relics a list may ban on these rules: a third of the pool, never more than ten. */
export const relicBanCap = (rulesVersion: number | undefined): number =>
    Math.min(RELIC_BAN_LIMIT, Math.floor(bannableRelics(rulesVersion).length / RELIC_BAN_POOL_SHARE));

/** What each rarity bucket holds off a streak once `bans` are gone: relics drawable at it, and of its own rarity. */
export const relicBanBuckets = (bans: readonly RelicId[], rulesVersion: number): Record<RelicRarity, { drawable: number; own: number }> => {
    const pool = stopShelfPool(rulesVersion, false).filter((id) => !bans.includes(id));
    const ranked = rarityRanks({ runRulesVersion: rulesVersion }) ? RANKED_RELIC_IDS : [];
    const out = {} as Record<RelicRarity, { drawable: number; own: number }>;
    for (const rarity of RELIC_RARITIES) {
        const own = pool.filter((id) => relicRarity(id, rulesVersion) === rarity).length;
        out[rarity] = { own, drawable: own + pool.filter((id) => ranked.includes(id) && relicRarity(id, rulesVersion) !== rarity).length };
    }
    return out;
};

/** Why a relic cannot join the list, or null when it can. */
export type RelicBanRefusal = 'closed' | 'not_shelved' | 'cap' | 'rarity';

/**
 * Whether `id` may join `bans` on these rules. A bucket already under a floor with nothing banned (older rules, a
 * small pool) may not lose more, so the floor is the smaller of the rule's and what the bucket holds unbanned.
 */
export const relicBanRefusal = (bans: readonly RelicId[], id: RelicId, rulesVersion: number | undefined): RelicBanRefusal | null => {
    if (!relicBansOpen(rulesVersion)) return 'closed';
    const rules = runNonNegativeInteger(rulesVersion);
    if (!bannableRelics(rules).includes(id)) return 'not_shelved';
    if (bans.includes(id)) return null;
    if (bans.length >= relicBanCap(rules)) return 'cap';
    const whole = relicBanBuckets([], rules);
    const after = relicBanBuckets([...bans, id], rules);
    const holds = RELIC_RARITIES.every((rarity) =>
        after[rarity].drawable >= Math.min(STOP_SHELF_RELICS, whole[rarity].drawable) && after[rarity].own >= Math.min(OWN_RARITY_FLOOR, whole[rarity].own));
    return holds ? null : 'rarity';
};

/**
 * The list a run keeps: the requested relics in the order asked, each kept while the list stays legal (a relic the
 * shelf cannot offer, a repeat, one past the cap or one that would thin a rarity too far is dropped), then stored in
 * the share key's order. Empty before rules 113.
 */
export const legalRelicBans = (requested: readonly RelicId[] | undefined, rulesVersion: number | undefined): RelicId[] => {
    const kept: RelicId[] = [];
    for (const id of requested ?? []) if (!kept.includes(id) && relicBanRefusal(kept, id, rulesVersion) === null) kept.push(id);
    return inBanOrder(kept);
};

/** The run's ban list as the store reads it: none before rules 113, whatever a hand-built state says. */
export const runRelicBans = (run: Partial<Pick<RunState, 'relicBans' | 'runRulesVersion'>>): readonly RelicId[] =>
    relicBansOpen(run.runRulesVersion) ? (run.relicBans ?? []) : [];

/**
 * The Collection's toggle: a banned relic lifted from the list, or an unbanned one added when the rules allow it (null when
 * they refuse, `relicBanRefusal` says why). The list is first held to the rules, so a list saved under a larger pool reads
 * as what a run would keep.
 */
export const toggleRelicBan = (bans: readonly RelicId[] | undefined, id: RelicId, rulesVersion: number | undefined): RelicId[] | null => {
    const held = legalRelicBans(bans, rulesVersion);
    if (held.includes(id)) return held.filter((other) => other !== id);
    return relicBanRefusal(held, id, rulesVersion) === null ? inBanOrder([...held, id]) : null;
};

/** A ban list as the share key writes it: one bit per relic in `RELIC_BAN_ORDER`, lowest first, in hex. */
export const encodeRelicBans = (bans: readonly RelicId[]): string => {
    const nibbles = Array.from({ length: Math.ceil(RELIC_BAN_ORDER.length / 4) }, () => 0);
    for (const id of bans) {
        const at = RELIC_BAN_ORDER.indexOf(id);
        if (at >= 0) nibbles[at >> 2]! |= 1 << (at & 3);
    }
    while (nibbles.length > 1 && nibbles[nibbles.length - 1] === 0) nibbles.pop();
    return nibbles.map((nibble) => nibble.toString(16)).join('');
};

/** The ban list a share key's hex names, or null when it names a bit this build has no relic for. */
export const decodeRelicBans = (hex: string): RelicId[] | null => {
    if (!/^[0-9a-f]+$/iu.test(hex)) return null;
    const bans: RelicId[] = [];
    for (let index = 0; index < hex.length; index += 1) {
        const nibble = Number.parseInt(hex[index]!, 16);
        for (let bit = 0; bit < 4; bit += 1) {
            if ((nibble & (1 << bit)) === 0) continue;
            const id = RELIC_BAN_ORDER[index * 4 + bit];
            if (!id) return null;
            bans.push(id);
        }
    }
    return bans;
};
