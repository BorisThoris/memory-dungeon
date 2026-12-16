import type { RelicId, RunState } from './contracts';
import { descentActForLevel, type DescentActId } from './floor-mutator-schedule';
import { descentLengthFor } from './descent-length-rules';
import { createMulberry32, hashStringToSeed, pickRngIndex } from './rng';
import { runNonNegativeInteger } from './run-number-guards';
import { PRICE_FACTOR_BY_ACT, RELIC_PRICE_SCALE } from './scarce-gold-rules';
import { relicPoolReworks } from './relic-pool-rules';
import { RANK_OF_RARITY } from './rarity-rank-rules';

/**
 * **Every stop a real choice** (rules 113, 2026-11-29; ST-3 of `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`).
 *
 * Up to rules 112 a stop put three relics from the seed on its shelf and the player bought or walked on: a bad
 * shelf decided the stop, a full build was a dead end, and a relic the purse could not pay for was gone. The most
 * common complaint about the genre's shops is that bad offers decide the run (market review G1). From rules 113:
 *
 * - **A rarity shelf.** The three relics are drawn by rarity (`RELIC_RARITY`: common, uncommon, rare, about 70/25/5
 *   at the Gate and the rare share rising by act, `RARITY_WEIGHTS_BY_ACT`), never one the run holds, and when the run
 *   holds a relic, at least one of the three works with it (`RELIC_WORKS_WITH`, a small set of tags) - the "bounded
 *   synergy" rule `docs/gameplay-depth/03-mutators-as-spine-relics-as-build.md` argued for. Build-around relics are
 *   rare (R4 of `docs/product/PLAYER_RESEARCH_2026-11-27.md`). The ranks of a held relic are sold beside it, in the
 *   player's own relics, so a shelf place is never spent on a relic the run already has.
 * - **Reroll** the shelf: the spec's 2 gold and 1 more for every reroll at this stop, scaled the way rules 111 scaled
 *   relic prices (`RELIC_PRICE_SCALE`, by act): 18, 27, 36 at the Gate, a quarter of a relic, then an eighth more.
 *   Drawn from the seed, the floor and the reroll's count, so a replay rerolls into the same shelf.
 * - **Sell** a held relic for half the gold paid for it and its ranks (`relicPaid`), never half the shelf's price
 *   now, which the act multiplier would make a profit; the slot is free and nothing is kept.
 * - **Set aside** one relic on the shelf for the next stop, where it takes one of the three places at that stop's
 *   price. Not Lock, Pin or Hold: the run already uses those words. The Gambler's Purse is offered only on a streak
 *   (`relic-streak-rules.ts`), so it cannot be set aside past one.
 *
 * Every switch reads `stopChoice`, so rules-112 runs replay exactly.
 */
export const STOP_CHOICE_FROM = 113;

export const stopChoice = (run: Partial<Pick<RunState, 'runRulesVersion'>>): boolean => runNonNegativeInteger(run.runRulesVersion) >= STOP_CHOICE_FROM;

export type RelicRarity = 'common' | 'uncommon' | 'rare';
export const RELIC_RARITIES: readonly RelicRarity[] = ['common', 'uncommon', 'rare'];

/** Each shelf relic's rarity, and why. A relic with no entry is common. */
export const RELIC_RARITY: Readonly<Partial<Record<RelicId, { rarity: RelicRarity; why: string }>>> = {
    deep_pockets: { rarity: 'common', why: 'The plain safety net: one more life in the bank, useful in any build.' },
    long_look: { rarity: 'common', why: 'Knowledge every floor asks for, and the start of three evolutions.' },
    gilded_chain: { rarity: 'common', why: 'Gold for the combo the player already plays for.' },
    interest_coin: { rarity: 'common', why: 'A small, steady purse; it changes no decision on the board.' },
    frenzy_dial: { rarity: 'common', why: 'Lives above the cap for a streak; it pays on every floor, but little.' },
    tallow_candle: { rarity: 'uncommon', why: 'Measured dominant for one player (rules 112): strong enough to be found, not bought every run.' },
    second_wind: { rarity: 'uncommon', why: 'Forgives a miss on every floor, whatever the build: a strong general piece.' },
    cinder_heart: { rarity: 'uncommon', why: 'Keyed to the Ember cards: it pays where its element is dealt.' },
    tide_heart: { rarity: 'uncommon', why: 'Keyed to the Tide cards: it pays where its element is dealt.' },
    moss_heart: { rarity: 'uncommon', why: 'Keyed to the Moss cards: it pays where its element is dealt.' },
    bone_heart: { rarity: 'uncommon', why: 'Keyed to the Bone cards: it pays where its element is dealt.' },
    minted_halo: { rarity: 'rare', why: 'A build-around greed piece (R4): it asks the run to hoard.' },
    glass_crown: { rarity: 'rare', why: 'A build-around greed piece (R4): it asks for floor after floor without a miss.' },
    gamblers_purse: { rarity: 'uncommon', why: 'The pool’s one gamble, offered only on a streak (R10): rare on top of that, the shelf showed it a quarter as often as rules 112 did.' },
    // The relic pool (`relic-pool-rules.ts`, rules 114): the roster's rarities. Shelved only once ready.
    heavy_mallet: { rarity: 'common', why: 'Gold for a trait every floor deals: a small, steady reason to remember the Heavy cards.' },
    lead_apron: { rarity: 'common', why: 'Softens one Heavy miss a floor: a narrow safety net, keyed to a trait.' },
    conduit_lens: { rarity: 'uncommon', why: 'Combo links feed the miss bank and the purse: strong in a combo build, so found rather than bought every run.' },
    conduit_coil: { rarity: 'common', why: 'A small light keyed to a trait, like the Candle but only on Conduit matches.' },
    stasis_anchor: { rarity: 'uncommon', why: 'Turns a Stasis lock into knowledge: a card held face up is a strong read.' },
    stasis_seal: { rarity: 'common', why: 'Gold for a trait, as the Heavy Mallet: steady, no decision on the board beyond remembering the marks.' },
    echo_bell: { rarity: 'common', why: 'One lit card on an Echo match: a small, trait-keyed light.' },
    echo_drum: { rarity: 'uncommon', why: 'Saves a combo once a floor: a mercy piece for combo builds.' },
    chalk_mark: { rarity: 'common', why: 'One card’s face kept showing a floor: knowledge every floor asks for, small.' },
    whisper_coin: { rarity: 'common', why: 'A light on the combo’s fifth link: it pays where the Gilded Chain pays.' },
    spyglass: { rarity: 'uncommon', why: 'A pair shown as every floor opens: knowledge on every floor, strong enough to be found.' },
    cartographers_pin: { rarity: 'common', why: 'A light keyed to where the player flips: the edges.' },
    cornerstone: { rarity: 'common', why: 'Two gold for a corner match: small and positional.' },
    keystone: { rarity: 'rare', why: 'Two links for a middle match each floor: a build-around piece for the combo.' },
    hot_streak: { rarity: 'uncommon', why: 'A purse that answers Fever and a cost at Fever: a risk piece for players who hold their combo.' },
    blood_price: { rarity: 'rare', why: 'Gold for misses made with a combo standing: a greed piece that softens a broken combo, never a life.' },
    mend_thread: { rarity: 'common', why: 'A life back after a bad run of misses: a plain recovery piece.' },
    clean_sweep: { rarity: 'common', why: 'Gold for a clean floor: a small purse for careful play.' },
    // Rules 117 (`relic-pool-wayfinding.ts`).
    compass_needle: { rarity: 'common', why: 'A light keyed to where the player opens a turn: the partner, when the board’s lines put it there.' },
    scouts_cord: { rarity: 'common', why: 'Free misses while a floor is being scouted: a plain mercy piece with a choice in it.' },
    // Rules 118 (`relic-pool-wayfinding.ts`).
    plumb_line: { rarity: 'common', why: 'Free misses for a guess made along the first card’s row or column: a mercy piece that asks where to guess.' },
    masons_square: { rarity: 'common', why: 'Two cards shown on every match, where the board’s geometry puts them: a sight piece for the whole floor.' },
    lodestone: { rarity: 'common', why: 'A miss turned into a partner shown for a card the player picks: a sight piece that answers a mistake.' },
    // Rules 119 (`relic-pool-kindling.ts`).
    bellows: { rarity: 'common', why: 'The combo’s perks a stage early: a combo piece that shows cards beside every warm match.' },
    fuse_cord: { rarity: 'common', why: 'A bigger pop on each floor’s opening match: a combo piece that asks which pair to open on.' },
    powder_keg: { rarity: 'common', why: 'Bigger Fever pops for a dearer Fever miss: a gamble for a player who keeps the fire lit.' },
    // Rules 120 (`relic-pool-workshop.ts`).
    jewelers_loupe: { rarity: 'common', why: 'A peek that finds a whole pair: a sight piece that asks which card to spend a peek on.' },
    gravediggers_spade: { rarity: 'common', why: 'A pair taken free for two matches of one element in a row: a combo piece that asks which pair to take next.' },
    almanac: { rarity: 'common', why: 'Partners shown on the floors whose match rule bends the pairs: a sight piece for the rule floors.' },
    // Rules 123 (built as 121) (`relic-pool-loom.ts`): uncommon, since the common bucket is crowded (the redesign doc's "Shelf dilution at 27 relics").
    kinship_knot: { rarity: 'uncommon', why: 'A spent miss back for two matches in a row of one element, once a floor: a recovery piece that asks which known pair to take next.' },
    pendulum: { rarity: 'uncommon', why: 'A partner shown on every third card turned: a sight piece that asks which card to turn on the beat.' },
    surveyors_chain: { rarity: 'uncommon', why: 'A card not turned since the study shown on every match: a sight piece that asks which known pair to take.' },
    // Rules 126 (`relic-pool-harvest.ts`): uncommon, the dilution study's growth rule.
    scythe: { rarity: 'uncommon', why: 'A pair not turned since the study reaped on every second match: a lives piece that asks when to take the known pairs.' },
    sickle: { rarity: 'uncommon', why: 'A pair not turned since the study reaped for a match in line: a lives piece that asks which known pair to take.' },
    gleaners_basket: { rarity: 'uncommon', why: 'A pair not turned since the study reaped for a pair kept from the study: a lives piece for a good study.' },
    // Rules 127 (`relic-pool-forge.ts`): uncommon, the dilution study's growth rule.
    flint: { rarity: 'uncommon', why: 'The widest pair not turned since the study struck for a match the pop left alone: a lives piece for the cold matches.' },
    anvil: { rarity: 'uncommon', why: 'The widest pair not turned since the study struck on every second link of a chain: a lives piece that asks you to hold the chain.' },
    quench_tongs: { rarity: 'uncommon', why: 'The widest pairs not turned since the study struck when the chain climbs a rung: a lives piece that asks you to climb the ladder.' }
};

/**
 * The rarity a relic's rules-114 rework gives it, once the rework is ready (`relicPoolReworks`): the Cinder Heart is the
 * roster's common light. Older rules, and a rework not yet ready, keep `RELIC_RARITY`.
 */
export const RELIC_RARITY_FROM_114: Readonly<Partial<Record<RelicId, RelicRarity>>> = { cinder_heart: 'common' };

export const relicRarity = (id: RelicId, rulesVersion?: number): RelicRarity =>
    (relicPoolReworks({ runRulesVersion: rulesVersion }, id) ? RELIC_RARITY_FROM_114[id] : undefined) ?? RELIC_RARITY[id]?.rarity ?? 'common';

/** The rarity draw by act, in percent: about 70/25/5 at the Gate, the rare share rising by act. */
export const RARITY_WEIGHTS_BY_ACT: Readonly<Record<DescentActId | 'endless', Readonly<Record<RelicRarity, number>>>> = {
    gate: { common: 70, uncommon: 25, rare: 5 },
    living_dungeon: { common: 65, uncommon: 27, rare: 8 },
    deep: { common: 60, uncommon: 28, rare: 12 },
    abyss: { common: 55, uncommon: 30, rare: 15 },
    endless: { common: 50, uncommon: 30, rare: 20 }
};

/**
 * What a relic works with: two relics sharing a tag work together. The tags are what the pool already pairs:
 * - `camp`: the four relics that rank up; any two of them make an evolution (`relic-evolution-rules.ts`).
 * - `element`: the four Hearts, each read off its element's cards (and two Hearts were the Twin Hearts fusion).
 * - `combo`: relics that pay for matches in a row or floors without a miss.
 * - `sight`: relics that light or show face-down cards.
 * - `mercy`: relics that forgive a miss or hold a life past the cap.
 * - `hoard`: relics that pay for gold held or earned.
 * - `heavy`, `conduit`, `stasis`, `echo` (rules 114, `relic-pool-rules.ts`): the trait relics, two to a trait, read off
 *   the cards that wear it (section 4 of the redesign: traits are the build's suits).
 */
export type RelicTag = 'camp' | 'element' | 'combo' | 'sight' | 'mercy' | 'hoard' | 'heavy' | 'conduit' | 'stasis' | 'echo';

export const RELIC_WORKS_WITH: Readonly<Partial<Record<RelicId, readonly RelicTag[]>>> = {
    deep_pockets: ['camp', 'mercy'],
    long_look: ['camp', 'sight'],
    tallow_candle: ['camp', 'sight'],
    gilded_chain: ['camp', 'combo', 'hoard'],
    cinder_heart: ['element', 'sight'],
    tide_heart: ['element', 'sight', 'mercy'],
    moss_heart: ['element', 'mercy'],
    bone_heart: ['element', 'sight'],
    frenzy_dial: ['combo', 'mercy'],
    minted_halo: ['hoard'],
    glass_crown: ['combo'],
    interest_coin: ['hoard'],
    second_wind: ['mercy'],
    gamblers_purse: ['combo', 'mercy'],
    // The relic pool (rules 114): the roster's "works with", as tags (a trait names its tag; a relic, a tag it holds).
    heavy_mallet: ['heavy'],
    lead_apron: ['heavy', 'mercy'],
    conduit_lens: ['conduit', 'combo'],
    conduit_coil: ['conduit', 'sight'],
    stasis_anchor: ['stasis', 'sight'],
    stasis_seal: ['stasis'],
    echo_bell: ['echo', 'sight'],
    echo_drum: ['echo', 'combo'],
    chalk_mark: ['sight'],
    whisper_coin: ['combo', 'sight'],
    spyglass: ['sight'],
    // The roster names nothing; it lights a card, which is what `sight` means.
    cartographers_pin: ['sight'],
    cornerstone: ['hoard'],
    keystone: ['combo'],
    hot_streak: ['combo', 'hoard'],
    blood_price: ['combo'],
    mend_thread: ['mercy'],
    clean_sweep: ['combo', 'hoard'],
    compass_needle: ['sight'],
    scouts_cord: ['mercy'],
    plumb_line: ['mercy'],
    masons_square: ['sight'],
    lodestone: ['sight', 'mercy'],
    bellows: ['combo', 'sight'],
    fuse_cord: ['combo'],
    powder_keg: ['combo'],
    jewelers_loupe: ['sight'],
    gravediggers_spade: ['combo', 'element'],
    almanac: ['sight'],
    kinship_knot: ['element', 'mercy'],
    pendulum: ['sight'],
    surveyors_chain: ['sight'],
    scythe: ['combo'],
    sickle: ['combo'],
    gleaners_basket: ['sight'],
    flint: ['combo'],
    anvil: ['combo'],
    quench_tongs: ['combo']
};

/** The held relic `id` works with first, in the order the run holds them, or null. A held relic works with none: it is not offered. */
export const worksWithHeld = (id: RelicId, held: readonly RelicId[]): RelicId | null => {
    if (held.includes(id)) return null;
    const tags = RELIC_WORKS_WITH[id] ?? [];
    return held.find((other) => (RELIC_WORKS_WITH[other] ?? []).some((tag) => tags.includes(tag))) ?? null;
};

/** How many relics the shelf shows from rules 113: three, as before. */
export const STOP_SHELF_RELICS = 3;

/**
 * Measurement only (2026-12-15, `yarn soak --ablate-store --shelf-draw=unseen-first --shelf-places=4`): two ways to grow the
 * shelf past 30 relics, for the owner to choose between (`docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`, "Shelf growth
 * past 30"). The shipped game never changes this: `places` stays `STOP_SHELF_RELICS` and `unseenFirst` false, and then
 * the draw is the one it always was, die for die.
 *
 * - `places`: how many relics the draw fills (a fourth place). The ban list's legality still reads `STOP_SHELF_RELICS`.
 * - `unseenFirst`: each draw rolls its rarity as before, then takes, from that rarity's bucket, only relics not yet shown
 *   on a shelf this run while any are left (and the works-with swap the same). `seen` is written by the soak player
 *   (`noteStopShelfSeen`: on arriving at a stop and after a reroll) and only read by the draw, so the two draws of one
 *   stop (`rollStoreStock` and `rollStopOfferRanks`) agree. Shipping it would need a run field instead of this set.
 */
export const STOP_SHELF_EXPERIMENT: { places: number; unseenFirst: boolean; seen: Set<RelicId> } = { places: STOP_SHELF_RELICS, unseenFirst: false, seen: new Set() };

/** Measurement only: runs `play` with the shelf experiment set, then puts the shipped draw back (also after a throw). */
export const withStopShelfExperiment = async <T>(settings: { places?: number; unseenFirst?: boolean }, play: () => T | Promise<T>): Promise<T> => {
    const before = { places: STOP_SHELF_EXPERIMENT.places, unseenFirst: STOP_SHELF_EXPERIMENT.unseenFirst };
    STOP_SHELF_EXPERIMENT.places = settings.places ?? before.places;
    STOP_SHELF_EXPERIMENT.unseenFirst = settings.unseenFirst ?? before.unseenFirst;
    STOP_SHELF_EXPERIMENT.seen.clear();
    try {
        return await play();
    } finally {
        STOP_SHELF_EXPERIMENT.places = before.places;
        STOP_SHELF_EXPERIMENT.unseenFirst = before.unseenFirst;
        STOP_SHELF_EXPERIMENT.seen.clear();
    }
};

/** Measurement only: the soak player notes a shelf it was shown (a no-op unless `unseenFirst` is on). */
export const noteStopShelfSeen = (ids: readonly RelicId[]): void => {
    if (STOP_SHELF_EXPERIMENT.unseenFirst) for (const id of ids) STOP_SHELF_EXPERIMENT.seen.add(id);
};

/** Measurement only: a new run has seen no shelf. */
export const resetStopShelfSeen = (): void => STOP_SHELF_EXPERIMENT.seen.clear();

/** The act a stop on `level` belongs to, or Endless past the Warden. */
export const stopActForLevel = (level: number, rulesVersion: number | undefined): DescentActId | 'endless' => {
    const floor = Math.max(1, runNonNegativeInteger(level));
    return floor > descentLengthFor(rulesVersion) ? 'endless' : descentActForLevel(floor, rulesVersion).id;
};

const rollRarity = (rng: () => number, act: DescentActId | 'endless'): RelicRarity => {
    const weights = RARITY_WEIGHTS_BY_ACT[act];
    const total = RELIC_RARITIES.reduce((sum, rarity) => sum + weights[rarity], 0);
    let roll = pickRngIndex(rng, total);
    for (const rarity of RELIC_RARITIES) {
        if (roll < weights[rarity]) return rarity;
        roll -= weights[rarity];
    }
    return 'common';
};

/** The other rarities to fall back on when a draw's bucket is empty: the nearer first, the commoner on a tie. */
const FALLBACK: Readonly<Record<RelicRarity, readonly RelicRarity[]>> = {
    common: ['common', 'uncommon', 'rare'],
    uncommon: ['uncommon', 'common', 'rare'],
    rare: ['rare', 'uncommon', 'common']
};

/**
 * The shelf's relics: `kept` (the relic set aside at the last stop, or on a reroll the one set aside at this stop)
 * first, then draws by rarity from `candidates` up to `STOP_SHELF_RELICS`, never a held relic. When the run holds
 * a relic and none of the shelf works with it, the last draw is swapped for one that does, if any candidate does.
 * `avoid` (the shelf a reroll replaces) is drawn from only when the rest run out.
 */
export const drawStopShelf = (args: StopShelfDraw): RelicId[] => drawStopShelfRanked(args).shelf;

export interface StopShelfDraw {
    rng: () => number;
    candidates: readonly RelicId[];
    held: readonly RelicId[];
    act: DescentActId | 'endless';
    kept?: readonly RelicId[];
    avoid?: readonly RelicId[];
    /** The run's rules, for a rarity a rules-114 rework changed (`relicRarity`). */
    rulesVersion?: number;
    /**
     * Rules 116 (`rarity-rank-rules.ts`): the relics whose rank is the rarity they are drawn at. Each sits in every
     * rarity's bucket, and the bucket it is drawn from is its rank. Empty before rules 116, and the draw is rules 113's.
     */
    ranked?: readonly RelicId[];
    /** Rules 116: the ranks the kept relics were drawn at, at the stop that set them aside. */
    keptRanks?: Readonly<Partial<Record<RelicId, number>>>;
}

/** `drawStopShelf` with the rank each ranked relic was drawn at (rules 116); `ranks` is empty when `ranked` is. */
export const drawStopShelfRanked = ({ rng, candidates, held, act, kept = [], avoid = [], rulesVersion, ranked = [], keptRanks = {} }: StopShelfDraw): { shelf: RelicId[]; ranks: Partial<Record<RelicId, number>> } => {
    const ranks: Partial<Record<RelicId, number>> = {};
    // A ranked relic (rules 116) can be drawn at any rarity; every other relic only at its own.
    const inBucket = (id: RelicId, rarity: RelicRarity): boolean => ranked.includes(id) || relicRarity(id, rulesVersion) === rarity;
    const places = STOP_SHELF_EXPERIMENT.places;
    const shelf: RelicId[] = kept.filter((id) => !held.includes(id)).slice(0, places);
    for (const id of shelf) if (ranked.includes(id)) ranks[id] = keptRanks[id] ?? 1;
    const fresh = candidates.filter((id) => !held.includes(id) && !shelf.includes(id) && !avoid.includes(id));
    const stale = candidates.filter((id) => !held.includes(id) && !shelf.includes(id) && avoid.includes(id));
    const drawn: RelicId[] = [];
    while (shelf.length + drawn.length < places) {
        const left = fresh.filter((id) => !drawn.includes(id));
        const pool = left.length > 0 ? left : stale.filter((id) => !drawn.includes(id));
        if (pool.length === 0) break;
        const wanted = rollRarity(rng, act);
        const rarity = FALLBACK[wanted].find((candidate) => pool.some((id) => inBucket(id, candidate)))!;
        // Rules 116: a ranked relic away from its own rarity sits in the bucket as one place shared by all of them, so the four
        // do not crowd out a bucket's own relics (the rare bucket holds three of its own: four more places would halve each).
        const allHome = pool.filter((id) => relicRarity(id, rulesVersion) === rarity);
        const allAway = pool.filter((id) => ranked.includes(id) && relicRarity(id, rulesVersion) !== rarity);
        // Measurement only (`STOP_SHELF_EXPERIMENT.unseenFirst`): the rolled bucket's unseen relics, while it has any.
        const unseen = (ids: RelicId[]): RelicId[] => ids.filter((id) => !STOP_SHELF_EXPERIMENT.seen.has(id));
        const fresher = STOP_SHELF_EXPERIMENT.unseenFirst && unseen([...allHome, ...allAway]).length > 0;
        const home = fresher ? unseen(allHome) : allHome;
        const away = fresher ? unseen(allAway) : allAway;
        const pick = pickRngIndex(rng, home.length + (away.length > 0 ? 1 : 0));
        const id = pick < home.length ? home[pick]! : away[pickRngIndex(rng, away.length)]!;
        drawn.push(id);
        if (ranked.includes(id)) ranks[id] = RANK_OF_RARITY[rarity];
    }
    if (held.length > 0 && drawn.length > 0 && ![...shelf, ...drawn].some((id) => worksWithHeld(id, held) !== null)) {
        const allPairs = [...fresh, ...stale].filter((id) => !drawn.includes(id) && worksWithHeld(id, held) !== null);
        const unseenPairs = STOP_SHELF_EXPERIMENT.unseenFirst ? allPairs.filter((id) => !STOP_SHELF_EXPERIMENT.seen.has(id)) : [];
        const pairs = unseenPairs.length > 0 ? unseenPairs : allPairs;
        if (pairs.length > 0) {
            const replaced = drawn[drawn.length - 1]!;
            const swapped = pairs[pickRngIndex(rng, pairs.length)]!;
            drawn[drawn.length - 1] = swapped;
            // Rules 116: a ranked relic swapped in takes the rarity of the place it fills, a ranked relic swapped out leaves its rank behind.
            const placeRank = ranks[replaced] ?? RANK_OF_RARITY[relicRarity(replaced, rulesVersion)];
            delete ranks[replaced];
            if (ranked.includes(swapped)) ranks[swapped] = placeRank;
        }
    }
    return { shelf: [...shelf, ...drawn], ranks };
};

/** The die a stop's shelf is drawn with: the seed, the floor and the reroll's count (0 as the stop opens). */
export const stopShelfRng = (runSeed: number, floor: number, reroll: number): (() => number) =>
    createMulberry32(hashStringToSeed(`stop-shelf:${Math.floor(runSeed)}:${Math.floor(floor)}:${runNonNegativeInteger(reroll)}`));

/** A reroll's price before the act: the spec's 2 gold, and 1 more for each reroll already made at this stop. */
export const STOP_REROLL_BASE = 2;
export const STOP_REROLL_STEP = 1;

/** What the next reroll at this stop costs: the spec's figure scaled as rules 111 scaled relic prices, by act. */
export const stopRerollPrice = (rerollsMade: number, act: DescentActId | 'endless'): number =>
    Math.ceil((STOP_REROLL_BASE + STOP_REROLL_STEP * runNonNegativeInteger(rerollsMade)) * RELIC_PRICE_SCALE * PRICE_FACTOR_BY_ACT[act]);

/** What selling a relic pays: half the gold paid for it and its ranks, rounded down; a relic given, nothing. */
export const relicSellValue = (run: Partial<Pick<RunState, 'relicPaid'>>, id: RelicId): number => Math.floor(runNonNegativeInteger(run.relicPaid?.[id]) / 2);

/** Whether the relic may be set aside for the next stop: any relic the shelf shows, but a streak's offer waits for a streak. */
export const canSetAsideRelic = (id: RelicId): boolean => id !== 'gamblers_purse';
