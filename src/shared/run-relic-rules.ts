import { plural, tr } from './i18n';
import type { RelicId, RunState } from './contracts';
import { GLASS_CROWN_BODY_FROM_110, INTEREST_COIN_BODY_FROM_111, SNOWBALL_RELICS } from './snowball-relic-rules';
import { scarceGold } from './scarce-gold-rules';
import { longLookMissesFrom110, RELIC_BODIES_FROM_110, relicRework, tallowCandleMatchesFrom110 } from './relic-rework-rules';
import { RELIC_BODIES_FROM_109, SECOND_WIND_RELIC } from './relic-decide-rules';
import { relicsDecide } from './relic-design-rules';
import { GAMBLERS_PURSE_RELIC, RELIC_BODIES_FROM_112, relicStreak, tallowCandleMatchesFrom112 } from './relic-streak-rules';
import { POOL_RELICS, relicPoolBody } from './relic-pool-rules';

/**
 * Relics, back - bought, not drafted.
 *
 * Gen 175 removed the milestone relic draft with the starting loadouts, because the draft was a
 * door between floors and the loadouts were decided before the player knew the run
 * (`docs/REMOVED_DUNGEON_LAYER.md`). The store came back on 2026-09-23 as a sheet on the pause
 * menu; relics come back the same way on 2026-09-24: bought with the gold a run earns at its floor
 * clears, once each, and kept for the rest of the run. Nothing stops for them.
 *
 * Each one acts on a clock the player winds - the miss bank, the chain, the study window - rather
 * than rewriting the board at generation, which is the kind of change this player asked for
 * (`in-play mutators`, 2026-09-24).
 */
export type { RelicId };

export interface RelicDefinition {
    id: RelicId;
    title: string;
    body: string;
    price: number;
    /** Found in a Curio (`curio-rules.ts`), never sold: the store and its historical stock never see it. */
    curio?: true;
}

/** Gold Gilded Chain pays on every rung of the chain that earns a miss. */
export const GILDED_CHAIN_GOLD = 2;
/** Milliseconds Long Look adds to every floor's study window. */
export const LONG_LOOK_MS = 1000;

export const RELICS: readonly RelicDefinition[] = [
    {
        id: 'deep_pockets',
        title: tr.s('Deep Pockets'),
        body: tr.s('You can hold one more life on every floor.'),
        price: 9
    },
    {
        id: 'gilded_chain',
        title: tr.s('Gilded Chain'),
        body: tr`Every fifth match in a row - the rung that earns a miss - also pays ${GILDED_CHAIN_GOLD} gold.`,
        price: 8
    },
    {
        id: 'long_look',
        title: tr.s('Long Look'),
        body: tr`Every floor's study window lasts a second longer.`,
        price: 10
    },
    {
        /*
         * The lantern hall's light, once a floor, on every floor (`lantern-light-rules.ts`): the
         * first match lights the face-down cards beside it until the next flip. It rewards choosing
         * where to open a floor - in the unread middle, not at the edge.
         */
        id: 'tallow_candle',
        title: tr.s('Tallow Candle'),
        body: tr.s('Your first match on every floor lights the face-down cards beside it until your next flip.'),
        price: 8
    },
    {
        /*
         * The owner's pros-and-cons relic (2026-10-18), found in a Curio from rules 68: every floor
         * clear pays twice the gold, so the camps buy their ranks sooner, and the miss bank holds one
         * fewer. A run that plays it is richer and has less room to be wrong.
         */
        id: 'misers_purse',
        title: tr.s("Miser's Purse"),
        body: tr.s('Every floor clear pays twice the gold. You can hold one life fewer.'),
        price: 0,
        curio: true
    }
];

/** What a floor clear's gold is multiplied by while the Miser's Purse is held. */
export const MISERS_PURSE_GOLD_MULTIPLIER = 2;

/**
 * The relic slots (DGE-013, rules 76): a run holds four relics. The camp never buys a fifth - it grows the
 * ranks of what is held instead - and a relic offered beyond the four (the Miser's Purse, from a Curio)
 * asks which to give up, ranks and all. A ceiling is what turns more relics into a decision: a build
 * that has to be planned (the Vampire Survivors finding, `tasks/deep-game-epic/01-research-findings.md`).
 */
export const RELIC_SLOTS = 4;
export const RELIC_SLOTS_FROM = 76;

/** The relics a run holds, each once. */
export const heldRelicIds = (run: Pick<RunState, 'relics'>): RelicId[] => [...new Set((run.relics ?? []).filter(isRelicId))];

/** True when the run holds all the relics it may: a new one must replace one. */
export const relicSlotsFull = (run: Pick<RunState, 'relics'> & Partial<Pick<RunState, 'runRulesVersion'>>): boolean =>
    (run.runRulesVersion ?? 0) >= RELIC_SLOTS_FROM && heldRelicIds(run).length >= RELIC_SLOTS;

/** The run with a relic given up, its ranks gone with it. */
export const giveUpRelic = <R extends Pick<RunState, 'relics'> & Partial<Pick<RunState, 'storePurchases'>>>(run: R, id: RelicId): R => {
    const { [id]: _ranks, ...storePurchases } = run.storePurchases ?? {};
    return { ...run, relics: (run.relics ?? []).filter((held) => held !== id), storePurchases };
};

/** The relics only a Curio holds. */
export const CURIO_RELIC_IDS: readonly RelicId[] = ['misers_purse'];

/** A floor clear's gold after the Miser's Purse. */
export const misersPurseGold = (run: Pick<RunState, 'relics'>, gold: number): number =>
    (run.relics ?? []).includes('misers_purse') ? gold * MISERS_PURSE_GOLD_MULTIPLIER : gold;

/** Relics only the rules-109 shelf sells (`relic-decide-rules.ts`): kept out of every older list so older shelves draw as they did. */
export const DECIDING_RELICS: readonly RelicDefinition[] = [SECOND_WIND_RELIC];

/** Relics only the rules-112 shelf sells, and only on a streak (`relic-streak-rules.ts`): kept last, so older lists draw as they did. */
export const STREAK_RELICS: readonly RelicDefinition[] = [GAMBLERS_PURSE_RELIC];

/** The relic pool's new relics (`relic-pool-rules.ts`, rules 114): shelved only once ready, kept last so older lists draw as they did. */
export const POOL_RELIC_DEFINITIONS: readonly RelicDefinition[] = POOL_RELICS;

// The relics that grow (rules 100) are relics too: held, slotted and given up the same way. The legacy shelves never see them.
export const RELIC_IDS: readonly RelicId[] = [
    ...RELICS.map((relic) => relic.id),
    ...SNOWBALL_RELICS.map((relic) => relic.id),
    ...DECIDING_RELICS.map((relic) => relic.id),
    ...STREAK_RELICS.map((relic) => relic.id),
    ...POOL_RELIC_DEFINITIONS.map((relic) => relic.id)
];

export const isRelicId = (value: unknown): value is RelicId => RELIC_IDS.includes(value as RelicId);

export const hasRelic = (run: Pick<RunState, 'relics'>, id: RelicId): boolean => (run.relics ?? []).includes(id);

export const relicDefinition = (id: RelicId): RelicDefinition =>
    RELICS.find((relic) => relic.id === id) ?? SNOWBALL_RELICS.find((relic) => relic.id === id) ?? DECIDING_RELICS.find((relic) => relic.id === id) ?? STREAK_RELICS.find((relic) => relic.id === id) ?? POOL_RELIC_DEFINITIONS.find((relic) => relic.id === id)!;

/**
 * A relic's name and words as the run's rules have it: from rules 109 the Hearts and the Frenzy Dial act on
 * the floor rather than the score (`relic-decide-rules.ts`), and say so in one clause each (R4); from rules 110
 * the reworked relics say what they do now (`relic-rework-rules.ts`); from rules 112 the relics recast on a streak (`relic-streak-rules.ts`).
 */
export const relicText = (id: RelicId, run: Partial<Pick<RunState, 'runRulesVersion'>>): { title: string; body: string } => {
    const definition = relicDefinition(id);
    const from110 = relicRework(run) ? (id === 'glass_crown' ? GLASS_CROWN_BODY_FROM_110 : RELIC_BODIES_FROM_110[id]) : undefined;
    // Rules 111 (scarce-gold-rules.ts): the Interest Coin pays the stop's interest on every floor.
    const from111 = scarceGold(run) && id === 'interest_coin' ? INTEREST_COIN_BODY_FROM_111 : undefined;
    const from112 = relicStreak(run) ? RELIC_BODIES_FROM_112[id] : undefined;
    // Rules 114 (`relic-pool-rules.ts`): a reworked Heart says what it does once its rework is ready.
    const from114 = relicPoolBody(id, run);
    return { title: definition.title, body: from114 ?? from112 ?? from111 ?? from110 ?? (relicsDecide(run) ? RELIC_BODIES_FROM_109[id] : undefined) ?? definition.body };
};

/** Rules 58: camp upgrades have three ranks, bought with gold and kept for this run. */
export const CAMP_RULES_VERSION = 58;
export const CAMP_UPGRADE_MAX_RANK = 3;
export const CAMP_UPGRADE_IDS = ['long_look', 'deep_pockets', 'gilded_chain'] as const;
/** From rules 77 the Tallow Candle is a fourth camp upgrade with ranks: four of the six evolutions need it at rank 3 (DGE-014). */
export const CANDLE_RANKS_FROM = 77;
export const CAMP_UPGRADE_IDS_WITH_CANDLE = [...CAMP_UPGRADE_IDS, 'tallow_candle'] as const;
export type CampUpgradeId = typeof CAMP_UPGRADE_IDS_WITH_CANDLE[number];
/** The camp upgrades a run's rules sell. */
export const campUpgradeIdsFor = (run: Partial<Pick<RunState, 'runRulesVersion'>>): readonly CampUpgradeId[] =>
    (run.runRulesVersion ?? 0) >= CANDLE_RANKS_FROM ? CAMP_UPGRADE_IDS_WITH_CANDLE : CAMP_UPGRADE_IDS;
type RelicRun = Pick<RunState, 'relics'> & Partial<Pick<RunState, 'storePurchases' | 'runRulesVersion'>>;
export const usesCampUpgrades = (run: Partial<Pick<RunState, 'runRulesVersion'>>): boolean =>
    (run.runRulesVersion ?? 0) >= CAMP_RULES_VERSION;
export const isCampUpgrade = (id: string): id is CampUpgradeId =>
    (CAMP_UPGRADE_IDS_WITH_CANDLE as readonly string[]).includes(id);
export const relicRank = (run: RelicRun, id: RelicId): number => {
    if (!hasRelic(run, id)) return 0;
    const bought = run.storePurchases?.[id] ?? 1;
    return usesCampUpgrades(run) && isCampUpgrade(id)
        ? Math.min(CAMP_UPGRADE_MAX_RANK, Math.max(1, Number.isFinite(bought) ? Math.floor(bought) : 1)) : 1;
};
export const gildedChainGold = (run: RelicRun): number => {
    const rank = relicRank(run, 'gilded_chain');
    return rank > 0 ? GILDED_CHAIN_GOLD + rank - 1 : 0;
};
export const campUpgradeBenefit = (id: CampUpgradeId, rank: number, run: Partial<Pick<RunState, 'runRulesVersion'>> = {}): string => {
    // Rules 110 (`relic-rework-rules.ts`): Long Look answers misses, and the Candle lights two more matches.
    if (relicRework(run) && id === 'long_look') return tr`Lights the partners after the first ${plural(longLookMissesFrom110(rank), { one: '{0} miss', other: '{0} misses' })} of every floor`;
    // Rules 112 (`relic-streak-rules.ts`): the Candle lights one match fewer at every rank.
    if (relicStreak(run) && id === 'tallow_candle') return tr`Lights the first ${plural(tallowCandleMatchesFrom112(rank), { one: '{0} match', other: '{0} matches' })} of every floor`;
    if (relicRework(run) && id === 'tallow_candle') return tr`Lights the first ${plural(tallowCandleMatchesFrom110(rank), { one: '{0} match', other: '{0} matches' })} of every floor`;
    if (id === 'long_look') return tr`+${rank} sec to study every floor`;
    if (id === 'deep_pockets') return tr`${4 + rank} miss capacity`;
    if (id === 'tallow_candle') return tr`Lights the first ${plural(rank, { one: '{0} match', other: '{0} matches' })} of every floor`;
    return tr`${rank ? GILDED_CHAIN_GOLD + rank - 1 : 0} gold per 5 matches in a row`;
};
