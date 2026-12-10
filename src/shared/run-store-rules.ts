import { plural, tr } from './i18n';
import { DEPTH_STORE_PRICE_SHARE, depthHas } from './depth-rules';
import type { ChainTier } from './chain-tier-rules';
import type { RunState } from './contracts';
import { grantMisses, missBankCap, missesLeft } from './miss-bank';
import { giveUpRelic, heldRelicIds, hasRelic, isRelicId, RELICS, usesCampUpgrades, isCampUpgrade, relicRank, campUpgradeBenefit, CAMP_UPGRADE_MAX_RANK, CANDLE_RANKS_FROM, relicSlotsFull, DECIDING_RELICS, STREAK_RELICS, POOL_RELIC_DEFINITIONS, relicText, type RelicId } from './run-relic-rules';
import { clearedOnStreak, relicStreak, streakRelicOffered, tallowCandleMatchesFrom112 } from './relic-streak-rules';
import { canSetAsideRelic, drawStopShelfRanked, relicRarity, relicSellValue, stopActForLevel, stopChoice, stopRerollPrice, stopShelfRng, worksWithHeld, type RelicRarity } from './stop-choice-rules';
import { relicDesign, relicsDecide, RELICS_DECIDE_FROM } from './relic-design-rules';
import { RELIC_POOL_FAMILY, relicPool, relicPoolOffered } from './relic-pool-rules';
import { runNonNegativeInteger } from './run-number-guards';
import { createMulberry32, hashStringToSeed, shuffleWithRng } from './rng';
import { essenceOf, focusOf, FOCUS_EFFECTS, FOCUS_ESSENCE_COST, PRIME_ESSENCE_COST, isElementalStoreId, storeElement, usesElementalLoot, type ElementalStoreId } from './elemental-loot-rules';
import { TILE_SUITS } from './tile-suit-rules';
import { ELEMENT_NAMES } from './element-alchemy-rules';
import { SNOWBALL_RELICS, SNOWBALL_RELICS_FROM } from './snowball-relic-rules';
import { longLookMissesFrom110, relicRework, relicShelvedAt, tallowCandleMatchesFrom110 } from './relic-rework-rules';
import { scarceStorePrice } from './scarce-gold-rules';
import { descentActForLevel, type DescentActId } from './floor-mutator-schedule';
import { descentLengthFor } from './descent-length-rules';
import { TRAIT_CHARGE_STORE_ITEMS } from './trait-charge-rules';
import { traitCharges } from './trait-sighting';
import { isRankedOffer, offerRank, RANKED_RELIC_IDS, rankedOfferListedPrice, rarityOfRank, rarityRanks } from './rarity-rank-rules';

/** Every third clear is a camp reward point. Rules 61 fund one reward automatically.
 * Legacy stores remain deterministic for older replay rules. Shared tables skip the stop. */
export const STORE_STOP_EVERY_FLOORS = 3;

export const isStoreStopFloor = (clearedLevel: number | null | undefined): boolean => {
    const level = runNonNegativeInteger(clearedLevel ?? 0);
    return level > 0 && level % STORE_STOP_EVERY_FLOORS === 0;
};

export const GOLD_FLOOR_CLEAR_BASE = 2;
/** Gold a clear pays per turn under par, and the most it pays that way. */
export const GOLD_PER_TURN_UNDER_PAR = 1;
export const GOLD_UNDER_PAR_CAP = 3;
/** What the rung the floor cleared at adds: the ladder's celebration, in coin. */
export const GOLD_BY_CLEAR_TIER: Readonly<Record<ChainTier, number>> = { none: 0, clean: 1, sharp: 2, fever: 3 };

/** What a floor clear pays into the purse. */
export const floorClearGold = ({ tier, turnsUnderPar }: { tier: ChainTier; turnsUnderPar: number }): number =>
    GOLD_FLOOR_CLEAR_BASE +
    GOLD_BY_CLEAR_TIER[tier] +
    Math.min(GOLD_UNDER_PAR_CAP, runNonNegativeInteger(turnsUnderPar)) * GOLD_PER_TURN_UNDER_PAR;

export type StoreItemId = 'miss' | 'peek' | 'shuffle' | 'bomb' | 'sweep' | 'inscribe' | RelicId | ElementalStoreId;

export interface StoreItemDefinition {
    id: StoreItemId;
    title: string;
    body: string;
    basePrice: number;
    /** Added to the price for every earlier purchase of this item in the run. */
    priceStep: number;
    /** A consumable can be bought again; a relic once, and kept to the end of the run. */
    kind: 'consumable' | 'relic' | 'focus' | 'prime';
}

export const STORE_ITEMS: readonly StoreItemDefinition[] = [
    {
        id: 'miss',
        title: tr.s('Another life'),
        body: tr.s('One more life before the run ends, good for three floors past this one, up to as many as you can hold.'),
        basePrice: 4,
        priceStep: 2,
        kind: 'consumable'
    },
    {
        id: 'peek',
        title: tr.s('A peek'),
        body: tr.s('One peek charge: turn a hidden card over and put it back.'),
        basePrice: 3,
        priceStep: 1,
        kind: 'consumable'
    },
    {
        id: 'shuffle',
        title: tr.s('A shuffle'),
        body: tr.s('One full-board shuffle charge.'),
        basePrice: 3,
        priceStep: 1,
        kind: 'consumable'
    },
    {
        id: 'bomb',
        title: tr.s('A bomb'),
        body: tr.s('Flip a card, then bomb it: its pair leaves the board. No miss, no turn, the chain stands.'),
        basePrice: 4,
        priceStep: 2,
        kind: 'consumable'
    },
    // Relics (2026-09-24, `run-relic-rules.ts`): bought once, kept to the end of the run.
    ...RELICS.filter((relic) => !relic.curio).map(
        (relic): StoreItemDefinition => ({
            id: relic.id,
            title: relic.title,
            body: relic.body,
            basePrice: relic.price,
            priceStep: 0,
            kind: 'relic'
        })
    )
];

/** All four elements are available: the finds constrain the build, not another stock roll. */
export const ELEMENTAL_STORE_ITEMS: readonly StoreItemDefinition[] = TILE_SUITS.flatMap(suit => [
    { id: `focus_${suit}` as const, title: tr`${ELEMENT_NAMES[suit]} focus`,
        body: tr`${FOCUS_EFFECTS[suit]} +1 cast tier for reach and targets. Lasts this run.`,
        basePrice: 6, priceStep: 3, kind: 'focus' as const },
    { id: `prime_${suit}` as const, title: tr`Bottle ${ELEMENT_NAMES[suit]}`,
        body: tr`Prime ${ELEMENT_NAMES[suit]} for the next floor. Match another element to react. A miss breaks it. Replaces your streak; one bottle per stop.`,
        basePrice: 3, priceStep: 1, kind: 'prime' as const }
]);
/** Always available at camp: build a run, or spend on immediate help. */
export const CAMP_ITEMS: readonly StoreItemDefinition[] = [
    { id: 'long_look', title: tr.s('Long Look'), body: tr.s('More time to memorize every board.'), basePrice: 8, priceStep: 6, kind: 'relic' },
    { id: 'deep_pockets', title: tr.s('Deep Pockets'), body: tr.s('Also restores 1 miss now, lasting three floors.'), basePrice: 8, priceStep: 6, kind: 'relic' },
    { id: 'gilded_chain', title: tr.s('Gilded Chain'), body: tr.s('Earn extra gold as you keep matching without a miss.'), basePrice: 6, priceStep: 5, kind: 'relic' },
    ...STORE_ITEMS.filter(item => ['miss', 'peek', 'bomb'].includes(item.id))
];
/** From rules 77 the camp sells the Tallow Candle in ranks too (DGE-014). */
const CANDLE_CAMP_ITEM: StoreItemDefinition = { id: 'tallow_candle', title: tr.s('Tallow Candle'), body: tr.s('Lights the cards beside a floor\u2019s first matches.'), basePrice: 8, priceStep: 6, kind: 'relic' };
export const campItemsFor = (rulesVersion: number | undefined): readonly StoreItemDefinition[] =>
    (rulesVersion ?? 0) >= CANDLE_RANKS_FROM ? [...CAMP_ITEMS.slice(0, 3), CANDLE_CAMP_ITEM, ...CAMP_ITEMS.slice(3)] : CAMP_ITEMS;
const ALL_STORE_ITEMS = [...STORE_ITEMS, ...ELEMENTAL_STORE_ITEMS];

/** The relics that grow (`snowball-relic-rules.ts`), on the stop's shelf from rules 100: bought once, each. */
export const SNOWBALL_STORE_ITEMS: readonly StoreItemDefinition[] = SNOWBALL_RELICS.map((relic) => ({ id: relic.id, title: relic.title, body: relic.body, basePrice: relic.price, priceStep: 0, kind: 'relic' as const }));
/** How many relics a stop puts on its shelf from rules 100, drawn from the seed. */
export const STOP_RELIC_OFFER = 3;
const onStopChoice = (rulesVersion: number | undefined): boolean => (rulesVersion ?? 0) >= SNOWBALL_RELICS_FROM;

/**
 * Relics that decide the run (`relic-decide-rules.ts`, rules 109): the relics that grow say what they do on
 * these rules, and the shelf sells Second Wind too.
 */
const DECIDING_STORE_ITEMS: readonly StoreItemDefinition[] = [
    ...SNOWBALL_STORE_ITEMS.map((item) => (isRelicId(item.id) ? { ...item, body: relicText(item.id, { runRulesVersion: RELICS_DECIDE_FROM }).body } : item)),
    ...DECIDING_RELICS.map((relic) => ({ id: relic.id, title: relic.title, body: relic.body, basePrice: relic.price, priceStep: 0, kind: 'relic' as const }))
];

/** Relics on a streak (`relic-streak-rules.ts`, rules 112): the Gambler's Purse, stocked only on a streak. */
const STREAK_STORE_ITEMS: readonly StoreItemDefinition[] = STREAK_RELICS.map((relic) => ({ id: relic.id, title: relic.title, body: relic.body, basePrice: relic.price, priceStep: 0, kind: 'relic' as const }));

/** The relic pool (`relic-pool-rules.ts`, rules 114): its new relics, each sold once it is ready. */
const POOL_STORE_ITEMS: readonly StoreItemDefinition[] = POOL_RELIC_DEFINITIONS.map((relic) => ({ id: relic.id, title: relic.title, body: relic.body, basePrice: relic.price, priceStep: 0, kind: 'relic' as const }));

/**
 * Whether a rules-114 stop may shelve the pool relic: once ready, and a gamble (`RelicDesign.gamble.offeredOnStreak`)
 * only on a streak, as the Gambler's Purse. Every relic outside the pool: yes.
 */
export const poolRelicShelved = (id: RelicId, rulesVersion: number | undefined, onStreak: boolean): boolean =>
    relicPoolOffered(id, rulesVersion) && (!(id in RELIC_POOL_FAMILY) || !relicDesign(id, rulesVersion)?.gamble?.offeredOnStreak || onStreak);

/** The trait charges (`trait-charge-rules.ts`, rules 115): a Sweep and an Inscription beside the miss, the peek and the bomb. */
const traitChargeItemsFor = (rulesVersion: number | undefined): readonly StoreItemDefinition[] =>
    traitCharges({ runRulesVersion: rulesVersion }) ? TRAIT_CHARGE_STORE_ITEMS : [];

/** Everything a camp-rules stop can sell: from rules 100 the relics that grow too; from rules 114 the pool's ready relics; from rules 115 the trait charges. */
const campShelfFor = (rulesVersion: number | undefined): readonly StoreItemDefinition[] =>
    relicPool({ runRulesVersion: rulesVersion }) ? [...campItemsFor(rulesVersion), ...traitChargeItemsFor(rulesVersion), ...DECIDING_STORE_ITEMS, ...STREAK_STORE_ITEMS, ...POOL_STORE_ITEMS.filter((item) => isRelicId(item.id) && relicPoolOffered(item.id, rulesVersion))]
        : relicStreak({ runRulesVersion: rulesVersion }) ? [...campItemsFor(rulesVersion), ...DECIDING_STORE_ITEMS, ...STREAK_STORE_ITEMS]
        : relicsDecide({ runRulesVersion: rulesVersion }) ? [...campItemsFor(rulesVersion), ...DECIDING_STORE_ITEMS]
        : onStopChoice(rulesVersion) ? [...campItemsFor(rulesVersion), ...SNOWBALL_STORE_ITEMS] : campItemsFor(rulesVersion);

export type StoreRun = Pick<
    RunState,
    'gold' | 'storePurchases' | 'missBank' | 'board' | 'peekCharges' | 'shuffleCharges' | 'bombCharges' | 'relics' | 'storeStock'
    | 'runRulesVersion' | 'elementalEssence' | 'elementalFocus' | 'elementStreak' | 'elementalPrimeFloor'
> & Partial<Pick<RunState, 'sweepCharges' | 'inscribeCharges' | 'depth' | 'storeMercyFloor' | 'stopRerolls' | 'stopSetAside' | 'stopReturned' | 'relicPaid' | 'runSeed' | 'lastLevelResult' | 'awakened' | 'stopOfferRanks' | 'relicBans'>>;

/**
 * **A stop never strands a run** (rules 109, R11 of `docs/product/PLAYER_RESEARCH_2026-11-27.md`). Hidden
 * mercy, kept small: once a stop, when the bank holds under half its cap and the gold held will not pay for a life, the
 * stop sells that life for the gold held, whatever it is - nothing at all on an empty purse. The price climbs
 * for the next one as any purchase does, and a Depth that sells no lives still sells none. Hidden, as R11 asks:
 * the row shows only its lower price, never a line saying why.
 */
export const missMercyOffered = (run: StoreRun, price: number): boolean => {
    if (!relicsDecide(run) || run.storeMercyFloor === (run.board?.level ?? 0)) return false;
    const left = missesLeft(run);
    // Under half the cap: a run low on lives, not a purse spent to nothing on purpose (spending gold never empties the bank).
    return left != null && left * 2 < missBankCap(run) && runGold(run) < price;
};

/**
 * What a stop has on its shelves. Rolled once from the seed and the floor, so a shared run
 * stocks the same shelves for everyone and a replay buys what was there:
 *
 * - a miss is always for sale: the bank is the run's life, and a stop that could not sell one
 *   would be a stop the run could not afford to reach;
 * - the first stop (floor 3) always has a bomb, because the starter bomb is spent by then;
 * - of the other consumables, each is in about two stops of three;
 * - of the relics not yet owned, two.
 *
 * Older rules retain their seeded stock; current camp rewards use the fixed upgrade stock. From rules 112 a stop whose
 * floor was cleared without a miss (`onStreak`) may also draw the Gambler's Purse (`relic-streak-rules.ts`).
 */
export const rollStoreStock = (runSeed: number, floor: number, owned: readonly RelicId[], rulesVersion = 54, onStreak = false, setAside?: RelicId, setAsideRank?: number, bans: readonly RelicId[] = []): StoreItemId[] => {
    if (stopChoice({ runRulesVersion: rulesVersion })) {
        // Rules 113 (`stop-choice-rules.ts`): three relics by rarity, never one held, one that works with the build, and
        // the relic set aside at the last stop in one of the three places.
        // Rules 115 (`trait-charge-rules.ts`): a Sweep and an Inscription always on the shelf, beside the bomb.
        return ['miss', 'peek', 'bomb', ...(traitCharges({ runRulesVersion: rulesVersion }) ? (['sweep', 'inscribe'] as const) : []), ...openingShelf(runSeed, floor, owned, rulesVersion, onStreak, setAside, setAsideRank, bans).shelf];
    }
    if (onStopChoice(rulesVersion)) {
        // Rules 100: misses, peeks and a bomb always; and three relics of the twelve, from the seed - the four that rank up,
        // and the eight that grow and are not yet held. Each stop draws again, so no two runs build alike.
        const rng = createMulberry32(hashStringToSeed(`store-choice:${Math.floor(runSeed)}:${Math.floor(floor)}`));
        // Rules 109 (`relic-decide-rules.ts`): Second Wind joins the draw, after the others so older pools draw as they did.
        // Rules 112: the streak relics after those, so a stop off a streak draws from the same list as rules 111 did.
        const growing = [
            ...SNOWBALL_RELICS,
            ...(relicsDecide({ runRulesVersion: rulesVersion }) ? DECIDING_RELICS : []),
            ...(relicStreak({ runRulesVersion: rulesVersion }) ? STREAK_RELICS.filter((relic) => streakRelicOffered(relic.id, rulesVersion, onStreak)) : [])
        ];
        // Rules 110 (`relic-rework-rules.ts`): a relic waits for the stops where it can pay (the Dial, for the Flurry).
        const relics = [...campItemsFor(rulesVersion).filter((item) => item.kind === 'relic').map((item) => item.id), ...growing.map((relic) => relic.id).filter((id) => !owned.includes(id))]
            .filter((id) => !isRelicId(id) || relicShelvedAt(id, floor, rulesVersion));
        return ['miss', 'peek', 'bomb', ...shuffleWithRng(rng, relics).slice(0, STOP_RELIC_OFFER)];
    }
    if (usesCampUpgrades({ runRulesVersion: rulesVersion })) return campItemsFor(rulesVersion).map(item => item.id);
    if (usesElementalLoot({ runRulesVersion: rulesVersion })) return ELEMENTAL_STORE_ITEMS.map(item => item.id);
    const rng = createMulberry32(hashStringToSeed(`store-stock:${Math.floor(runSeed)}:${Math.floor(floor)}`));
    const stock: StoreItemId[] = ['miss'];
    for (const id of ['peek', 'shuffle', 'bomb'] as const) {
        if ((id === 'bomb' && floor <= STORE_STOP_EVERY_FLOORS) || rng() < 0.67) stock.push(id);
    }
    const relics = RELICS.filter((relic) => !relic.curio).map((relic) => relic.id).filter((id) => !owned.includes(id));
    const picked = shuffleWithRng(rng, [...relics]).slice(0, 2).sort((a, b) => relics.indexOf(a) - relics.indexOf(b));
    return [...stock, ...picked];
};

/** The relics a rules-116 shelf offers at a rarity that sets their rank (`rarity-rank-rules.ts`); none before. */
const rankedFor = (rulesVersion: number | undefined): readonly RelicId[] => (rarityRanks({ runRulesVersion: rulesVersion }) ? RANKED_RELIC_IDS : []);

/** A rules-113 stop's opening shelf, and from rules 116 the rank each ranked relic on it is offered at. */
const openingShelf = (runSeed: number, floor: number, owned: readonly RelicId[], rulesVersion: number, onStreak: boolean, setAside?: RelicId, setAsideRank?: number, bans: readonly RelicId[] = []) =>
    drawStopShelfRanked({
        rng: stopShelfRng(runSeed, floor, 0),
        candidates: stopShelfCandidates(floor, owned, rulesVersion, onStreak, bans),
        held: owned.filter(isRelicId),
        act: stopActForLevel(floor, rulesVersion),
        kept: setAside ? [setAside] : [],
        rulesVersion,
        ranked: rankedFor(rulesVersion),
        keptRanks: setAside && setAsideRank ? { [setAside]: setAsideRank } : {}
    });

/**
 * Rules 116 (`rarity-rank-rules.ts`): the ranks the opening shelf of `rollStoreStock` offers its ranked relics at, drawn by the
 * same die, so the two always agree. Empty before rules 116.
 */
export const rollStopOfferRanks = (runSeed: number, floor: number, owned: readonly RelicId[], rulesVersion: number, onStreak = false, setAside?: RelicId, setAsideRank?: number, bans: readonly RelicId[] = []): Partial<Record<RelicId, number>> =>
    rarityRanks({ runRulesVersion: rulesVersion }) ? openingShelf(runSeed, floor, owned, rulesVersion, onStreak, setAside, setAsideRank, bans).ranks : {};

/**
 * Every relic a rules-113 stop may draw for its shelf: the rules-112 pool, held relics left out (their ranks sit beside them).
 * The run's ban list (`relic-ban-rules.ts`) is left out here and only here, so the opening shelf, its ranks, a reroll and the
 * works-with swap all draw without it. An empty list filters nothing: the draw is the one it was before bans existed.
 */
const stopShelfCandidates = (floor: number, owned: readonly RelicId[], rulesVersion: number, onStreak: boolean, bans: readonly RelicId[] = []): RelicId[] =>
    [
        ...campItemsFor(rulesVersion).filter((item) => item.kind === 'relic').map((item) => item.id).filter(isRelicId),
        ...SNOWBALL_RELICS.map((relic) => relic.id),
        ...DECIDING_RELICS.map((relic) => relic.id),
        ...STREAK_RELICS.filter((relic) => streakRelicOffered(relic.id, rulesVersion, onStreak)).map((relic) => relic.id),
        // Rules 114 (`relic-pool-rules.ts`): the pool's relics, each once ready; none before rules 114.
        ...POOL_RELIC_DEFINITIONS.filter((relic) => poolRelicShelved(relic.id, rulesVersion, onStreak)).map((relic) => relic.id)
    ].filter((id) => !owned.includes(id) && !bans.includes(id) && relicShelvedAt(id, floor, rulesVersion));

/**
 * Every relic a rules-113 stop could put on a shelf on these rules, at some floor, unbanned and held by no one: with
 * `onStreak`, the gambles a streak's stop adds too (`relic-ban-rules.ts` counts what a ban list may take from this).
 */
export const stopShelfPool = (rulesVersion: number, onStreak: boolean): RelicId[] => {
    const late = descentLengthFor(rulesVersion) + 1;
    return [...new Set([...stopShelfCandidates(STORE_STOP_EVERY_FLOORS, [], rulesVersion, onStreak), ...stopShelfCandidates(late, [], rulesVersion, onStreak)])];
};

/** The relics on the stop's shelf (`storeStock`), in shelf order. */
export const stopShelfRelics = (run: Pick<RunState, 'storeStock'>): RelicId[] => (run.storeStock ?? []).filter(isRelicId);

/** Whether the stop sells the item: everything, on a run stocked before stops were rolled. */
export const isStocked = (run: Pick<RunState, 'storeStock'>, id: StoreItemId): boolean =>
    run.storeStock === undefined || run.storeStock.includes(id);

export const runGold = (run: Pick<RunState, 'gold'>): number => runNonNegativeInteger(run.gold ?? 0);

export const storePurchaseCount = (run: Pick<RunState, 'storePurchases'>, id: StoreItemId): number =>
    runNonNegativeInteger(run.storePurchases?.[id] ?? 0);

/** The act a stop on the run's floor belongs to, or Endless past the Warden. */
const stopActOf = (run: Partial<Pick<RunState, 'runRulesVersion' | 'board'>>): DescentActId | 'endless' => {
    const level = Math.max(1, runNonNegativeInteger(run.board?.level ?? 1));
    return level > descentLengthFor(run.runRulesVersion) ? 'endless' : descentActForLevel(level, run.runRulesVersion).id;
};

export const storePrice = (run: Pick<RunState, 'storePurchases'> & Partial<Pick<RunState, 'runRulesVersion' | 'depth' | 'board' | 'relics' | 'stopOfferRanks'>>, id: StoreItemId): number => {
    const item = (usesCampUpgrades(run) ? campShelfFor(run.runRulesVersion) : ALL_STORE_ITEMS).find((candidate) => candidate.id === id)!;
    // Rules 116 (`rarity-rank-rules.ts`): a ranked relic not held costs what the ranks of its offer cost.
    const listed = isRankedOffer(run, id) && !hasRelic({ relics: run.relics ?? [] }, id) ? rankedOfferListedPrice(item.basePrice, item.priceStep, offerRank(run, id))
        : item.basePrice + item.priceStep * storePurchaseCount(run, id);
    // Rules 111 (`scarce-gold-rules.ts`): prices set against the combo's purse, climbing by act.
    const price = scarceStorePrice(run, listed, stopActOf(run), item.kind === 'relic');
    // Depth 6 (`depth-rules.ts`): a quarter more, rounded up.
    return depthHas(run, 'dearer_store') ? Math.ceil(price * DEPTH_STORE_PRICE_SHARE) : price;
};

export interface StoreOfferRow {
    id: StoreItemId;
    title: string;
    body: string;
    price: number;
    /** Why it cannot be bought right now, or `null` when it can. */
    blocked: 'gold' | 'full' | 'no_bank' | 'owned' | 'essence' | 'prepared' | 'max_rank' | 'slots' | null;
    kind: StoreItemDefinition['kind'];
    rank?: number;
    goldShortfall?: number;
    essenceCost?: number;
    essenceHeld?: number;
    /** A life sold at the gold held, once a stop (`missMercyOffered`, rules 109). */
    mercy?: true;
    /** Rules 113 (`stop-choice-rules.ts`): a shelf relic's rarity. */
    rarity?: RelicRarity;
    /** Rules 113: the held relic this one works with, if any. */
    worksWith?: RelicId;
    /** Rules 113: set aside at this stop for the next one. */
    setAside?: true;
    /** Rules 113: set aside at the last stop, and here because of it. */
    returned?: true;
}

const stopShelfNotes = (run: StoreRun, id: RelicId): Pick<StoreOfferRow, 'rarity' | 'worksWith' | 'setAside' | 'returned'> => {
    const worksWith = worksWithHeld(id, heldRelicIds(run));
    return {
        // Rules 116 (`rarity-rank-rules.ts`): a ranked relic is the rarity its offer was drawn at.
        rarity: isRankedOffer(run, id) ? rarityOfRank(offerRank(run, id)) : relicRarity(id, run.runRulesVersion),
        ...(worksWith ? { worksWith } : {}),
        ...(run.stopSetAside === id ? { setAside: true as const } : {}),
        ...(run.stopReturned === id ? { returned: true as const } : {})
    };
};

/** The sheet's rows, priced for this run and marked with why each cannot be bought, if it cannot. */
export const storeOffer = (run: StoreRun): StoreOfferRow[] =>
    (usesCampUpgrades(run) ? campShelfFor(run.runRulesVersion) : usesElementalLoot(run) ? ELEMENTAL_STORE_ITEMS : STORE_ITEMS)
        // Rules 113 (`stop-choice-rules.ts`): a held relic's ranks are sold beside it, never from a shelf place.
        // Rules 116 (`rarity-rank-rules.ts`): no rank is bought, so the row goes.
        .filter((item) => isStocked(run, item.id) || (stopChoice(run) && !rarityRanks(run) && isCampUpgrade(item.id) && hasRelic(run, item.id)))
        // Depth 2 (`depth-rules.ts`): the store sells no misses.
        .filter((item) => !(item.id === 'miss' && depthHas(run, 'no_misses_sold')))
        .map((item) => {
        const listed = storePrice(run, item.id);
        const mercy = item.id === 'miss' && missMercyOffered(run, listed);
        const price = mercy ? runGold(run) : listed;
        let blocked: StoreOfferRow['blocked'] = null;
        let essenceCost: number | undefined;
        let essenceHeld: number | undefined;
        // Rules 110 (`relic-rework-rules.ts`): a relic says what it does on the run's rules.
        let body = relicRework(run) && isRelicId(item.id) ? relicText(item.id, run).body : item.body;
        if (isElementalStoreId(item.id)) {
            const suit = storeElement(item.id);
            essenceCost = item.kind === 'focus' ? FOCUS_ESSENCE_COST : PRIME_ESSENCE_COST;
            essenceHeld = essenceOf(run.elementalEssence, suit);
            if (item.kind === 'prime' && run.elementalPrimeFloor === run.board?.level) blocked = 'prepared';
            else if (essenceHeld < essenceCost) blocked = 'essence';
            if (item.kind === 'focus') body = tr`Rank ${focusOf(run, suit)} → ${focusOf(run, suit) + 1}. ${body}`;
        }
        if (item.id === 'miss') {
            const left = missesLeft(run);
            if (left == null) blocked = 'no_bank';
            else if (left >= missBankCap(run)) blocked = 'full';
        }
        // Rules 116 (`rarity-rank-rules.ts`): a ranked relic on the shelf says what its offer's rank does, and has no rank to buy.
        const rankedOffer = isRankedOffer(run, item.id) && isCampUpgrade(item.id);
        if (rankedOffer && isCampUpgrade(item.id)) {
            const offered = offerRank(run, item.id);
            body = item.id === 'deep_pockets' ? tr`${campUpgradeBenefit(item.id, offered, run)}. Restores ${plural(offered, { one: '{0} miss', other: '{0} misses' })} now, lasting three floors.` : `${campUpgradeBenefit(item.id, offered, run)}.`;
        }
        const rank = usesCampUpgrades(run) && isCampUpgrade(item.id) && !rankedOffer ? relicRank(run, item.id) : undefined;
        if (rank !== undefined && isCampUpgrade(item.id)) {
            const reworked = relicRework(run) && (item.id === 'long_look' || item.id === 'tallow_candle');
            body = rank >= CAMP_UPGRADE_MAX_RANK ? `${campUpgradeBenefit(item.id, rank, run)}. Maximum rank.`
                // Rules 110 (`relic-rework-rules.ts`): a reworked relic not yet held says what it does; a rank says what it adds.
                : reworked && rank === 0 ? relicText(item.id, run).body
                : reworked && item.id === 'long_look' ? tr`Lights the partners after the first ${longLookMissesFrom110(rank)} → ${longLookMissesFrom110(rank + 1)} misses of every floor.`
                : reworked && item.id === 'tallow_candle' && relicStreak(run) ? tr`Lights the cards beside the first ${tallowCandleMatchesFrom112(rank)} → ${tallowCandleMatchesFrom112(rank + 1)} matches of every floor.`
                : reworked ? tr`Lights the cards beside the first ${tallowCandleMatchesFrom110(rank)} → ${tallowCandleMatchesFrom110(rank + 1)} matches of every floor.`
                : item.id === 'long_look' ? tr`Study time: +${rank} → +${rank + 1} seconds on every floor.`
                : item.id === 'deep_pockets' ? tr`Miss capacity: ${4 + rank} → ${5 + rank}. Restores 1 miss now, lasting three floors.`
                : item.id === 'tallow_candle' ? tr`Lights the cards beside the first ${rank} → ${rank + 1} matches of every floor.`
                : tr`Combo payout: ${rank ? rank + 1 : 0} → ${rank + 2} gold every 5 matches in a row.`;
            if (item.id === 'deep_pockets' && missesLeft(run) == null) blocked = 'no_bank';
            if (rank >= CAMP_UPGRADE_MAX_RANK) blocked = 'max_rank';
        } else if (isRelicId(item.id) && hasRelic(run, item.id)) blocked = 'owned';
        // The relic slots (DGE-013): a relic not yet held needs a free slot; ranks of a held one do not.
        if (blocked === null && isRelicId(item.id) && !hasRelic(run, item.id) && relicSlotsFull(run)) blocked = 'slots';
        if (blocked === null && runGold(run) < price) blocked = 'gold';
        // Rules 113: a shelf relic says its rarity, the held relic it works with, and whether it was set aside.
        const shelf = stopChoice(run) && isRelicId(item.id) && !hasRelic(run, item.id) ? stopShelfNotes(run, item.id) : {};
        return { id: item.id, title: item.title, body, price, blocked, kind: item.kind, rank, goldShortfall: Math.max(0, price - runGold(run)), ...(essenceCost === undefined ? {} : { essenceCost, essenceHeld }), ...(mercy ? { mercy: true as const } : {}), ...shelf };
    });

/** The purchase, or `null` when the sheet would have said no. */
export const buyStoreItem = <R extends StoreRun>(run: R, id: StoreItemId): R | null => {
    const row = storeOffer(run).find((candidate) => candidate.id === id);
    if (!row || row.blocked !== null) {
        return null;
    }
    const paid: R = {
        ...run,
        gold: runGold(run) - row.price,
        storePurchases: { ...run.storePurchases, [id]: storePurchaseCount(run, id) + 1 }
    };
    if (isElementalStoreId(id)) {
        const suit = storeElement(id);
        const elementalEssence = { ...run.elementalEssence, [suit]: essenceOf(run.elementalEssence, suit) - row.essenceCost! };
        return row.kind === 'focus'
            ? { ...paid, elementalEssence, elementalFocus: { ...run.elementalFocus, [suit]: focusOf(run, suit) + 1 } }
            : { ...paid, elementalEssence, elementStreak: { suit, links: 2 }, elementalPrimeFloor: run.board?.level ?? 0 };
    }
    switch (id) {
        case 'miss':
            // Bought on this floor, so it lasts as long as a miss earned here would.
            return {
                ...paid,
                missBank: grantMisses(run.missBank ?? [], run.board?.level ?? 1, 1, missBankCap(run)),
                ...(row.mercy ? { storeMercyFloor: run.board?.level ?? 0 } : {})
            };
        case 'peek':
            return { ...paid, peekCharges: runNonNegativeInteger(run.peekCharges) + 1 };
        case 'shuffle':
            return { ...paid, shuffleCharges: runNonNegativeInteger(run.shuffleCharges) + 1 };
        case 'bomb':
            return { ...paid, bombCharges: runNonNegativeInteger(run.bombCharges) + 1 };
        case 'sweep':
            return { ...paid, sweepCharges: runNonNegativeInteger(run.sweepCharges) + 1 };
        case 'inscribe':
            return { ...paid, inscribeCharges: runNonNegativeInteger(run.inscribeCharges) + 1 };
        default: {
            // Rules 116 (`rarity-rank-rules.ts`): a ranked relic holds the rank its offer was drawn at, and Deep Pockets restores a miss for each.
            if (isRankedOffer(run, id)) {
                const rank = offerRank(run, id);
                const ranked: R = {
                    ...paid,
                    relics: [...new Set([...(run.relics ?? []), id])],
                    storePurchases: { ...run.storePurchases, [id]: rank },
                    relicPaid: { ...run.relicPaid, [id]: runNonNegativeInteger(run.relicPaid?.[id]) + row.price },
                    ...(run.stopSetAside === id ? { stopSetAside: undefined } : {})
                };
                return id === 'deep_pockets' && ranked.missBank != null
                    ? { ...ranked, missBank: grantMisses(ranked.missBank, ranked.board?.level ?? 1, rank, 4 + rank) }
                    : ranked;
            }
            const held: R = {
                ...paid, relics: [...new Set([...(run.relics ?? []), id])],
                // Rules 113 (`stop-choice-rules.ts`): what was paid, for the sale; a relic bought is no longer set aside.
                ...(stopChoice(run) && isRelicId(id) ? { relicPaid: { ...run.relicPaid, [id]: runNonNegativeInteger(run.relicPaid?.[id]) + row.price }, ...(run.stopSetAside === id ? { stopSetAside: undefined } : {}) } : {}),
                ...(usesCampUpgrades(run) && id === 'deep_pockets'
                    ? { missBank: grantMisses(run.missBank ?? [], run.board?.level ?? 1, 1, 4 + (row.rank ?? 0) + 1) } : {})
            };
            // A relic that takes a miss from the bank's cap (the Glass Crown, `snowball-relic-rules.ts`) takes one it holds, too.
            return id === 'glass_crown' && held.missBank != null
                ? { ...held, missBank: grantMisses(held.missBank, held.board?.level ?? 1, 0, missBankCap(held)) }
                : held;
        }
    }
};

// ---- Rules 113: every stop a real choice (`stop-choice-rules.ts`) ----

/** What the next reroll at this stop costs: `stopRerollPrice` by the stop's act, and a quarter more at Depth 6. */
export const rerollPrice = (run: StoreRun): number => {
    const price = stopRerollPrice(run.stopRerolls ?? 0, stopActOf(run));
    return depthHas(run, 'dearer_store') ? Math.ceil(price * DEPTH_STORE_PRICE_SHARE) : price;
};

/**
 * The stop with its shelf drawn again, or `null` when the rules or the purse say no. The relic set aside here keeps its
 * place; the others are drawn from the seed, the floor and the reroll's count, and the shelf just shown is drawn from
 * only when the rest of the pool runs out.
 */
export const rerollStopShelf = <R extends StoreRun>(run: R): R | null => {
    if (!stopChoice(run) || run.storeStock === undefined) return null;
    const price = rerollPrice(run);
    const gold = runGold(run);
    if (gold < price) return null;
    const floor = run.board?.level ?? 0;
    const rerolls = runNonNegativeInteger(run.stopRerolls) + 1;
    const shown = stopShelfRelics(run);
    const owned = run.relics ?? [];
    const kept = run.stopSetAside && shown.includes(run.stopSetAside) ? [run.stopSetAside] : [];
    const { shelf, ranks } = drawStopShelfRanked({
        rng: stopShelfRng(run.runSeed ?? 0, floor, rerolls),
        candidates: stopShelfCandidates(floor, owned, run.runRulesVersion ?? 0, clearedOnStreak(run), run.relicBans),
        held: owned.filter(isRelicId),
        act: stopActForLevel(floor, run.runRulesVersion),
        kept,
        avoid: shown,
        rulesVersion: run.runRulesVersion,
        // Rules 116 (`rarity-rank-rules.ts`): the relic kept keeps the rarity it was drawn at.
        ranked: rankedFor(run.runRulesVersion),
        keptRanks: Object.fromEntries(kept.map((id) => [id, offerRank(run, id)]))
    });
    return { ...run, gold: gold - price, stopRerolls: rerolls, storeStock: [...run.storeStock.filter((id) => !isRelicId(id)), ...shelf], ...(rarityRanks(run) ? { stopOfferRanks: ranks } : {}) };
};

/** Whether a held relic can be sold here: from rules 113, any relic the run holds. */
export const canSellRelic = (run: StoreRun, id: RelicId): boolean => stopChoice(run) && hasRelic(run, id);

/** The stop with a held relic sold for half what was paid for it (`relicSellValue`), its slot free and its ranks gone, or `null`. */
export const sellRelic = <R extends StoreRun>(run: R, id: RelicId): R | null => {
    if (!canSellRelic(run, id)) return null;
    const { [id]: _paid, ...relicPaid } = run.relicPaid ?? {};
    // Nothing of it is kept: its ranks, what was paid, and its awakening (`snowball-relic-rules.ts`), so bought again it starts asleep.
    const sold: R = { ...giveUpRelic(run, id), gold: runGold(run) + relicSellValue(run, id), relicPaid, ...(run.awakened?.includes(id) ? { awakened: run.awakened.filter((awake) => awake !== id) } : {}) };
    // A relic that widened the bank (Deep Pockets) takes its slot with it: the bank holds no more than its cap.
    return sold.missBank != null ? { ...sold, missBank: grantMisses(sold.missBank, sold.board?.level ?? 1, 0, missBankCap(sold)) } : sold;
};

/** The stop with `id` set aside for the next one (or no longer, when it already was), or `null` when it cannot be. */
export const setAsideRelic = <R extends StoreRun>(run: R, id: RelicId): R | null => {
    if (!stopChoice(run) || !stopShelfRelics(run).includes(id) || hasRelic(run, id) || !canSetAsideRelic(id)) return null;
    return { ...run, stopSetAside: run.stopSetAside === id ? undefined : id };
};
