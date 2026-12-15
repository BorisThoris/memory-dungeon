import { tr } from './i18n';
import type { RelicId, RunState, Tile } from './contracts';
import type { RelicPoolHook, PoolMatchContext, PoolMissContext } from './relic-pool-hooks';
import { BOARD_POOL_HOOKS, BOARD_POOL_READY, CINDER_HEART_LIT_FROM_114, CORNERSTONE_GOLD, KEYSTONE_LINKS, WHISPER_COIN_EVERY_LINKS } from './relic-pool-board';
import { RISK_POOL_HOOKS, RISK_POOL_READY } from './relic-pool-risk';
import { CONDUIT_COIL_CARDS, CONDUIT_LENS_LINKS, HEAVY_MALLET_GOLD, STASIS_SEAL_GOLD, TRAIT_POOL_HOOKS, TRAIT_POOL_READY } from './relic-pool-trait';
import { PLUMB_LINE_FREE_MISSES, SCOUTS_CORD_FREE_MISSES, WAYFINDING_118_FROM, WAYFINDING_POOL_FROM, WAYFINDING_POOL_HOOKS, WAYFINDING_POOL_READY } from './relic-pool-wayfinding';
import { KINDLING_POOL_FROM, KINDLING_POOL_HOOKS, KINDLING_POOL_READY, POWDER_KEG_PAIRS } from './relic-pool-kindling';
import { ALMANAC_PER_FLOOR, GRAVEDIGGERS_SPADE_PER_FLOOR, JEWELERS_LOUPE_PER_FLOOR, WORKSHOP_POOL_FROM, WORKSHOP_POOL_HOOKS, WORKSHOP_POOL_READY } from './relic-pool-workshop';
import { LOOM_POOL_FROM, LOOM_POOL_HOOKS, LOOM_POOL_READY, LOOM_RETIED_FROM, PENDULUM_PER_FLOOR } from './relic-pool-loom';
import { GLEANERS_BASKET_PER_FLOOR, HARVEST_POOL_FROM, HARVEST_POOL_HOOKS, HARVEST_POOL_READY, SCYTHE_PER_FLOOR, SICKLE_PER_FLOOR } from './relic-pool-harvest';
import { ANVIL_PER_FLOOR, FLINT_PER_FLOOR, FORGE_POOL_FROM, FORGE_POOL_HOOKS, FORGE_POOL_READY, QUENCH_TONGS_PER_FLOOR } from './relic-pool-forge';
import { runNonNegativeInteger } from './run-number-guards';

export { lightPoolCards, payPoolGold, poolFloorScratch, poolRunScratch, withPoolFloorScratch, withPoolRunScratch } from './relic-pool-hooks';
export type { RelicPoolHook, RelicPoolScratch } from './relic-pool-hooks';

/**
 * **The relic pool rewrite** (rules 114, ST-4 of `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`; the roster is the
 * coordinator's, `D:\agent-work\memory-dungeon\2026-11-29-st4\roster.md`): eighteen new relics and the Cinder and Bone
 * Hearts reworked, about a third keyed to a board mark (a trait or an element), each one trigger, one effect, one
 * number a player reads, and a trigger chip when it acts (`recordRelicTrigger`).
 *
 * This module is the seam. It names the relics (`POOL_RELICS`, `RELIC_POOL_IDS`), gates them, and dispatches the run's
 * events to three family modules that build the effects in parallel: `relic-pool-trait.ts` (the trait relics),
 * `relic-pool-board.ts` (the Hearts, information and position) and `relic-pool-risk.ts` (risk, recovery, greed).
 *
 * - **Readiness.** A new relic is shelved only from rules 114 and only once it is in its family's ready list, the union of
 *   which is `RELIC_POOL_READY`; a reworked Heart acts on its new rule, and says so, only once ready. With nothing ready,
 *   rules 114 plays exactly as rules 113 did.
 * - **Hooks.** One dispatcher per event (`onPoolMatch`, `onPoolMiss`, ...), wired into the real seams; each calls the
 *   hooks of the ready relics the run holds, in registry order, and with none returns the run it was given.
 *
 * Every switch reads `relicPool`, so rules-113 runs replay exactly.
 */
export const RELIC_POOL_FROM = 114;

export const relicPool = (run: Partial<Pick<RunState, 'runRulesVersion'>>): boolean => runNonNegativeInteger(run.runRulesVersion) >= RELIC_POOL_FROM;

/** Every relic that ships from rules 114: each family's ready list, together. Empty when the seam landed. */
export const RELIC_POOL_READY: ReadonlySet<RelicId> = new Set<RelicId>([...TRAIT_POOL_READY, ...BOARD_POOL_READY, ...RISK_POOL_READY, ...WAYFINDING_POOL_READY, ...KINDLING_POOL_READY, ...WORKSHOP_POOL_READY, ...LOOM_POOL_READY, ...HARVEST_POOL_READY, ...FORGE_POOL_READY]);

/** Every relic's hooks, family by family. */
export const RELIC_POOL_HOOKS: readonly RelicPoolHook[] = [...TRAIT_POOL_HOOKS, ...BOARD_POOL_HOOKS, ...RISK_POOL_HOOKS, ...WAYFINDING_POOL_HOOKS, ...KINDLING_POOL_HOOKS, ...WORKSHOP_POOL_HOOKS, ...LOOM_POOL_HOOKS, ...HARVEST_POOL_HOOKS, ...FORGE_POOL_HOOKS];

/**
 * A pool relic added after rules 114, and the rules version it is shelved and acts from (its own gate, beside readiness):
 * the wayfinding family's from rules 117 (`relic-pool-wayfinding.ts`). Every other pool relic: `RELIC_POOL_FROM`.
 */
export const RELIC_POOL_FROM_BY_ID: Readonly<Partial<Record<RelicId, number>>> = {
    compass_needle: WAYFINDING_POOL_FROM,
    scouts_cord: WAYFINDING_POOL_FROM,
    plumb_line: WAYFINDING_118_FROM,
    masons_square: WAYFINDING_118_FROM,
    lodestone: WAYFINDING_118_FROM,
    bellows: KINDLING_POOL_FROM,
    fuse_cord: KINDLING_POOL_FROM,
    powder_keg: KINDLING_POOL_FROM,
    jewelers_loupe: WORKSHOP_POOL_FROM,
    gravediggers_spade: WORKSHOP_POOL_FROM,
    almanac: WORKSHOP_POOL_FROM,
    kinship_knot: LOOM_RETIED_FROM,
    pendulum: LOOM_POOL_FROM,
    surveyors_chain: LOOM_RETIED_FROM,
    scythe: HARVEST_POOL_FROM,
    sickle: HARVEST_POOL_FROM,
    gleaners_basket: HARVEST_POOL_FROM,
    flint: FORGE_POOL_FROM,
    anvil: FORGE_POOL_FROM,
    quench_tongs: FORGE_POOL_FROM
};

/** The rules version a pool relic is shelved and acts from. */
export const relicPoolFromFor = (id: RelicId): number => RELIC_POOL_FROM_BY_ID[id] ?? RELIC_POOL_FROM;

/** The relics the rules-114 roster adds, and their family (the owner who builds it). */
export const RELIC_POOL_FAMILY = {
    heavy_mallet: 'trait',
    lead_apron: 'trait',
    conduit_lens: 'trait',
    conduit_coil: 'trait',
    stasis_anchor: 'trait',
    stasis_seal: 'trait',
    echo_bell: 'trait',
    echo_drum: 'trait',
    chalk_mark: 'board',
    whisper_coin: 'board',
    spyglass: 'board',
    cartographers_pin: 'board',
    cornerstone: 'board',
    keystone: 'board',
    hot_streak: 'risk',
    blood_price: 'risk',
    mend_thread: 'risk',
    clean_sweep: 'risk',
    compass_needle: 'wayfinding',
    scouts_cord: 'wayfinding',
    plumb_line: 'wayfinding',
    masons_square: 'wayfinding',
    lodestone: 'wayfinding',
    bellows: 'kindling',
    fuse_cord: 'kindling',
    powder_keg: 'kindling',
    jewelers_loupe: 'workshop',
    gravediggers_spade: 'workshop',
    almanac: 'workshop',
    kinship_knot: 'loom',
    pendulum: 'loom',
    surveyors_chain: 'loom',
    scythe: 'harvest',
    sickle: 'harvest',
    gleaners_basket: 'harvest',
    flint: 'forge',
    anvil: 'forge',
    quench_tongs: 'forge'
} as const satisfies Partial<Record<RelicId, 'trait' | 'board' | 'risk' | 'wayfinding' | 'kindling' | 'workshop' | 'loom' | 'harvest' | 'forge'>>;

export type RelicPoolId = keyof typeof RELIC_POOL_FAMILY;

/** The relics the pool reworks rather than adds: their old rule stands until the rework is ready. */
export const RELIC_POOL_REWORKS: readonly RelicId[] = ['cinder_heart', 'bone_heart'];

/**
 * A relic's old figure before the rules-111 scale (`scarceStorePrice` multiplies a relic's by `RELIC_PRICE_SCALE` and the
 * act), by rarity: the pool's commons sit with the Interest Coin and the Gilded Chain, its uncommons with the Hearts, its
 * rares a little above the Glass Crown.
 */
export const POOL_PRICE_BY_RARITY = { common: 7, uncommon: 9, rare: 11 } as const;

/** A pool relic's name, words and price (the shape of `RelicDefinition` in `run-relic-rules.ts`). */
export interface PoolRelicDefinition {
    id: RelicPoolId;
    title: string;
    body: string;
    price: number;
}

/** The eighteen new relics, one clause each (R4), in the roster's order. The numbers are the roster's starting points. */
export const POOL_RELICS: readonly PoolRelicDefinition[] = [
    { id: 'heavy_mallet', title: tr.s('Heavy Mallet'), body: tr`Every Heavy pair you match pays ${HEAVY_MALLET_GOLD} gold.`, price: POOL_PRICE_BY_RARITY.common },
    { id: 'lead_apron', title: tr.s('Lead Apron'), body: tr.s('Once a floor, a miss on a Heavy card spends one from the bank, not two.'), price: POOL_PRICE_BY_RARITY.common },
    { id: 'conduit_lens', title: tr.s('Conduit Lens'), body: tr`Every Conduit match counts as ${CONDUIT_LENS_LINKS} links of your combo.`, price: POOL_PRICE_BY_RARITY.uncommon },
    { id: 'conduit_coil', title: tr.s('Conduit Coil'), body: tr`A Conduit match lights up to ${CONDUIT_COIL_CARDS} face-down cards beside it until your next flip.`, price: POOL_PRICE_BY_RARITY.common },
    { id: 'stasis_anchor', title: tr.s('Stasis Anchor'), body: tr.s('A Stasis lock also holds the locked card face up until your next flip.'), price: POOL_PRICE_BY_RARITY.uncommon },
    { id: 'stasis_seal', title: tr.s('Stasis Seal'), body: tr`Every Stasis pair you match pays ${STASIS_SEAL_GOLD} gold.`, price: POOL_PRICE_BY_RARITY.common },
    { id: 'echo_bell', title: tr.s('Echo Bell'), body: tr.s('An Echo match lights one face-down card beside it until your next flip.'), price: POOL_PRICE_BY_RARITY.common },
    { id: 'echo_drum', title: tr.s('Echo Drum'), body: tr.s('Once a floor, an Echo match keeps your combo through your next miss.'), price: POOL_PRICE_BY_RARITY.uncommon },
    { id: 'chalk_mark', title: tr.s('Chalk Mark'), body: tr.s('The first card you flip each floor keeps its face showing for the rest of the floor.'), price: POOL_PRICE_BY_RARITY.common },
    { id: 'whisper_coin', title: tr.s('Whisper Coin'), body: tr`Every ${WHISPER_COIN_EVERY_LINKS} links of a combo light one face-down card until your next flip.`, price: POOL_PRICE_BY_RARITY.common },
    { id: 'spyglass', title: tr.s('Spyglass'), body: tr.s('As each floor opens, one pair’s two cards stay lit until your first flip.'), price: POOL_PRICE_BY_RARITY.uncommon },
    { id: 'cartographers_pin', title: tr.s('Cartographer’s Pin'), body: tr.s('A match on the board’s edge lights the card straight across the board until your next flip.'), price: POOL_PRICE_BY_RARITY.common },
    { id: 'cornerstone', title: tr.s('Cornerstone'), body: tr`Every match in a corner pays ${CORNERSTONE_GOLD} gold.`, price: POOL_PRICE_BY_RARITY.common },
    { id: 'keystone', title: tr.s('Keystone'), body: tr`Your first match in the board’s middle each floor counts as ${KEYSTONE_LINKS} links of your combo.`, price: POOL_PRICE_BY_RARITY.rare },
    { id: 'hot_streak', title: tr.s('Hot Streak'), body: tr.s('At Fever every match pays 1 gold, and a miss at Fever costs 3 gold.'), price: POOL_PRICE_BY_RARITY.uncommon },
    { id: 'blood_price', title: tr.s('Blood Price'), body: tr.s('Once a floor, a miss that breaks your combo pays 3 gold.'), price: POOL_PRICE_BY_RARITY.rare },
    { id: 'mend_thread', title: tr.s('Mend Thread'), body: tr.s('Once a floor, your first match after a miss puts a spent miss back in the bank.'), price: POOL_PRICE_BY_RARITY.common },
    { id: 'clean_sweep', title: tr.s('Clean Sweep'), body: tr.s('A floor cleared without a miss pays 3 gold.'), price: POOL_PRICE_BY_RARITY.common },
    // Rules 117, the wayfinding family (`relic-pool-wayfinding.ts`): kept last, so older shelves draw as they did.
    { id: 'compass_needle', title: tr.s('Compass Needle'), body: tr.s('A turn’s first card lights its partner until your next flip when the two share a row or a column.'), price: POOL_PRICE_BY_RARITY.common },
    { id: 'scouts_cord', title: tr.s('Scout’s Cord'), body: tr`Until your first match after each floor’s study, up to ${SCOUTS_CORD_FREE_MISSES} misses cost nothing.`, price: POOL_PRICE_BY_RARITY.common },
    // Rules 118, the wayfinding family's second batch: kept last, so older shelves draw as they did.
    { id: 'plumb_line', title: tr.s('Plumb Line'), body: tr`Up to ${PLUMB_LINE_FREE_MISSES} misses a floor cost nothing when the two cards share a row or a column.`, price: POOL_PRICE_BY_RARITY.common },
    { id: 'masons_square', title: tr.s('Mason’s Square'), body: tr.s('A match lights the two face-down cards at the other corners of the rectangle its cards make, until your next flip.'), price: POOL_PRICE_BY_RARITY.common },
    { id: 'lodestone', title: tr.s('Lodestone'), body: tr.s('Once a floor, after a miss, the first card of your next turn lights its partner wherever it lies.'), price: POOL_PRICE_BY_RARITY.common },
    // Rules 119, the kindling family (`relic-pool-kindling.ts`): kept last, so older shelves draw as they did.
    { id: 'bellows', title: tr.s('Bellows'), body: tr.s('From Warm, your combo’s heat perks count one stage hotter: more cards lit beside a match, a wider pop.'), price: POOL_PRICE_BY_RARITY.common },
    { id: 'fuse_cord', title: tr.s('Fuse Cord'), body: tr.s('Your first match each floor pops one rung higher, and a reaction it sets off takes one pair more.'), price: POOL_PRICE_BY_RARITY.common },
    { id: 'powder_keg', title: tr.s('Powder Keg'), body: tr`At Fever a pop takes up to ${POWDER_KEG_PAIRS} more pairs, and a miss at Fever costs one more.`, price: POOL_PRICE_BY_RARITY.common },
    // Rules 120, the workshop family (`relic-pool-workshop.ts`): kept last, so older shelves draw as they did.
    { id: 'jewelers_loupe', title: tr.s('Jeweler’s Loupe'), body: tr`Your first ${JEWELERS_LOUPE_PER_FLOOR} peeks each floor also show the peeked card’s partner until your next flip.`, price: POOL_PRICE_BY_RARITY.common },
    { id: 'gravediggers_spade', title: tr.s('Gravedigger’s Spade'), body: tr`Two matches in a row of one element take the nearest face-down pair of that element off the board, up to ${GRAVEDIGGERS_SPADE_PER_FLOOR} times a floor.`, price: POOL_PRICE_BY_RARITY.common },
    { id: 'almanac', title: tr.s('Almanac'), body: tr`On a floor with a match rule, a turn’s first card lights the cards it pairs with until your next flip, ${ALMANAC_PER_FLOOR} times a floor.`, price: POOL_PRICE_BY_RARITY.common },
    // Rules 123 (built as 121), the loom family (`relic-pool-loom.ts`): uncommon (the dilution study's growth rule), kept last, so older shelves draw as they did.
    { id: 'kinship_knot', title: tr.s('Kinship Knot'), body: tr.s('Once a floor, two matches in a row of one element tie a knot: a spent miss goes back in the bank, or, with the bank full, your next miss this floor costs nothing.'), price: POOL_PRICE_BY_RARITY.uncommon },
    { id: 'pendulum', title: tr.s('Pendulum'), body: tr`Every third card you turn on a floor lights its partner until your next flip, up to ${PENDULUM_PER_FLOOR} times a floor.`, price: POOL_PRICE_BY_RARITY.uncommon },
    { id: 'surveyors_chain', title: tr.s('Surveyor’s Chain'), body: tr.s('A match lights the nearest face-down card in its rows and columns that you have not turned since the study, until your next flip.'), price: POOL_PRICE_BY_RARITY.uncommon },
    // Rules 126, the harvest family (`relic-pool-harvest.ts`): uncommon, kept last, so older shelves draw as they did.
    { id: 'scythe', title: tr.s('Scythe'), body: tr`Every second match you make on a floor reaps the nearest pair you have not turned since the study: it leaves the board with no turn, up to ${SCYTHE_PER_FLOOR} times a floor.`, price: POOL_PRICE_BY_RARITY.uncommon },
    { id: 'sickle', title: tr.s('Sickle'), body: tr`A match whose two cards share a row or a column reaps the nearest pair you have not turned since the study: it leaves the board with no turn, up to ${SICKLE_PER_FLOOR} times a floor.`, price: POOL_PRICE_BY_RARITY.uncommon },
    { id: 'gleaners_basket', title: tr.s('Gleaner’s Basket'), body: tr`A match of two cards you had not turned since the study reaps the nearest other pair you have not turned: it leaves the board with no turn, up to ${GLEANERS_BASKET_PER_FLOOR} times a floor.`, price: POOL_PRICE_BY_RARITY.uncommon },
    // Rules 127, the forge family (`relic-pool-forge.ts`): uncommon, kept last, so older shelves draw as they did.
    { id: 'flint', title: tr.s('Flint'), body: tr`A match whose pop takes no other pair strikes the pair lying farthest apart that you have not turned since the study: it leaves the board with no turn, up to ${FLINT_PER_FLOOR} times a floor.`, price: POOL_PRICE_BY_RARITY.uncommon },
    { id: 'anvil', title: tr.s('Anvil'), body: tr`Every second link of an unbroken chain strikes the pair lying farthest apart that you have not turned since the study: it leaves the board with no turn, up to ${ANVIL_PER_FLOOR} times a floor.`, price: POOL_PRICE_BY_RARITY.uncommon },
    { id: 'quench_tongs', title: tr.s('Quench Tongs'), body: tr`A match that lifts your chain a rung strikes the pairs lying farthest apart that you have not turned since the study, two at Clean and three at Sharp or Fever: they leave the board with no turn, up to ${QUENCH_TONGS_PER_FLOOR} a floor.`, price: POOL_PRICE_BY_RARITY.uncommon }
];

export const RELIC_POOL_IDS: readonly RelicPoolId[] = POOL_RELICS.map((relic) => relic.id);

/** What the reworked Hearts say once their rework is ready (`relicPoolBody`). */
export const RELIC_BODIES_FROM_114: Readonly<Partial<Record<RelicId, string>>> = {
    cinder_heart: tr`An Ember match lights up to ${CINDER_HEART_LIT_FROM_114} face-down cards beside it until your next flip.`,
    bone_heart: tr.s('The first Bone card you turn each floor shows every other face-down Bone card until your next flip.')
};

/** Whether a stop on these rules may shelve a pool relic: from rules 114, once ready. Every other relic: yes. */
export const relicPoolOffered = (id: RelicId, rulesVersion: number | undefined, ready: ReadonlySet<RelicId> = RELIC_POOL_READY): boolean =>
    !(id in RELIC_POOL_FAMILY) || (runNonNegativeInteger(rulesVersion) >= relicPoolFromFor(id) && ready.has(id));

/** Whether a reworked relic acts on its rules-114 rule on this run (its old branch then stands aside). */
export const relicPoolReworks = (run: Partial<Pick<RunState, 'runRulesVersion'>>, id: RelicId, ready: ReadonlySet<RelicId> = RELIC_POOL_READY): boolean =>
    RELIC_POOL_REWORKS.includes(id) && relicPool(run) && ready.has(id);

/** A reworked relic's rules-114 words, when its rework is ready on this run; otherwise undefined. */
export const relicPoolBody = (id: RelicId, run: Partial<Pick<RunState, 'runRulesVersion'>>, ready: ReadonlySet<RelicId> = RELIC_POOL_READY): string | undefined =>
    relicPoolReworks(run, id, ready) ? RELIC_BODIES_FROM_114[id] : undefined;

/**
 * The Codex's lines for the pool (`mechanics-encyclopedia.ts`): one `**name**: rule` per ready relic, empty while none
 * is. Read once at load, so the Codex grows as relics ship without anyone editing its paragraph.
 */
export const relicPoolCodexText = (ready: ReadonlySet<RelicId> = RELIC_POOL_READY): string =>
    POOL_RELICS.filter((relic) => ready.has(relic.id)).map((relic) => `**${relic.title}**: ${relic.body} `).join('');

// ---- dispatch ----

/** The dispatchers over a registry and a ready set; the module's own are over the three families (below). */
export const createRelicPoolDispatch = (hooks: readonly RelicPoolHook[], ready: ReadonlySet<RelicId>) => {
    /** The hooks that act on this run: rules 114 or later, the relic ready, and held. */
    const live = (run: Partial<Pick<RunState, 'runRulesVersion' | 'relics'>>): readonly RelicPoolHook[] => {
        if (ready.size === 0 || !relicPool(run)) return [];
        const held = run.relics ?? [];
        const rules = runNonNegativeInteger(run.runRulesVersion);
        return hooks.filter((hook) => ready.has(hook.id) && held.includes(hook.id) && rules >= relicPoolFromFor(hook.id));
    };
    const fold = <C>(before: RunState, run: RunState, pick: (hook: RelicPoolHook) => ((run: RunState, ctx: C) => RunState) | undefined, ctx: C): RunState => {
        let next = run;
        for (const hook of live(before)) {
            const fn = pick(hook);
            if (fn) next = fn(next, ctx);
        }
        return next;
    };
    return {
        live,
        /** Whether the run holds this pool relic and its hooks act (its rules, ready): the soak's players read it to play to a relic. */
        poolRelicLive: (run: Partial<Pick<RunState, 'runRulesVersion' | 'relics'>>, id: RelicId): boolean => live(run).some((hook) => hook.id === id),
        /** After a match resolved (`board-turn-transition.ts`, after `applyRelicMatch`). */
        onPoolMatch: (before: RunState, run: RunState, ctx: Omit<PoolMatchContext, 'before'>): RunState => fold(before, run, (hook) => hook.onMatch, { ...ctx, before }),
        /** Extra combo links a match adds (`board-turn-transition.ts`, beside the Anchor Chain's). 0 when no relic adds any. */
        poolComboLinks: (before: RunState, tiles: readonly [Tile, Tile]): number =>
            live(before).reduce((sum, hook) => sum + runNonNegativeInteger(hook.comboLinks?.(before, { before, tiles }) ?? 0), 0),
        /** On a missed turn, before a relic forgives it and the bank charges it (`miss-bank.ts`). */
        onPoolMiss: (before: RunState, run: RunState, ctx: Omit<PoolMissContext, 'before'>): RunState => fold(before, run, (hook) => hook.onMiss, { ...ctx, before }),
        /** A miss a held pool relic forgives whole (`waiveMiss`, Scout's Cord), asked before the rules-109 relics: the run, or null. */
        poolMissWaiver: (before: RunState, after: RunState): RunState | null => {
            for (const hook of live(before)) {
                const waived = hook.waiveMiss?.(before, after);
                if (waived) return waived;
            }
            return null;
        },
        /** What a miss charges after the pool (`miss-bank.ts`): `charged` unchanged when no relic changes it, never under 1. */
        poolMissCost: (before: RunState, after: RunState, charged: number): number =>
            live(before).reduce((cost, hook) => (hook.missCost ? Math.max(1, Math.floor(hook.missCost(before, after, cost))) : cost), charged),
        /** A miss about to break the combo (`turn-mismatch-rules.ts`): the run that keeps it standing, or null to let it break. */
        poolComboShield: (before: RunState, tiles: readonly Tile[]): RunState | null => {
            const streak = runNonNegativeInteger(before.stats?.currentStreak);
            if (streak <= 0) return null;
            for (const hook of live(before)) {
                const kept = hook.onComboBreak?.(before, { before, tiles, streak });
                if (kept) return kept;
            }
            return null;
        },
        /** After a card was turned (`flip-tile-transition.ts`). */
        onPoolFlip: (before: RunState, run: RunState, tileId: string): RunState => fold(before, run, (hook) => hook.onFlip, { before, tileId }),
        /** After a peek showed a card (`board-power-actions.ts` `applyPeek`, rules 120). */
        onPoolPeek: (before: RunState, run: RunState, tileId: string): RunState => fold(before, run, (hook) => hook.onPeek, { before, tileId }),
        /** After a resolved turn grew the chain, before the bank pays its rung (`miss-bank.ts`). */
        onPoolChainLink: (before: RunState, run: RunState): RunState => {
            const linksBefore = runNonNegativeInteger(before.stats?.currentStreak);
            const linksAfter = runNonNegativeInteger(run.stats?.currentStreak);
            return linksAfter > linksBefore ? fold(before, run, (hook) => hook.onChainLink, { before, linksBefore, linksAfter }) : run;
        },
        /** After a match set a Stasis lock (`board-turn-transition.ts`). */
        onPoolStasisLock: (before: RunState, run: RunState, lockedIndex: number): RunState => fold(before, run, (hook) => hook.onStasisLock, { before, lockedIndex }),
        /** As the next floor opens (`next-floor-run-state-rules.ts`). */
        onPoolFloorStart: (before: RunState, run: RunState): RunState => fold(before, run, (hook) => hook.onFloorStart, { before }),
        /** On a floor clear, with `lastLevelResult` written (`floor-clear-transition.ts`). */
        onPoolFloorClear: (before: RunState, run: RunState): RunState => fold(before, run, (hook) => hook.onFloorClear, { before }),
        /** Each held, ready relic's once-a-floor limit, for the soak's allowance invariant (`run-soak.ts`). */
        poolFloorLimits: (run: RunState): Partial<Record<RelicId, number>> =>
            Object.fromEntries(live(run).filter((hook) => hook.maxUsesPerFloor).map((hook) => [hook.id, hook.maxUsesPerFloor!(run)]))
    };
};

const dispatch = createRelicPoolDispatch(RELIC_POOL_HOOKS, RELIC_POOL_READY);

export const onPoolMatch = dispatch.onPoolMatch;
export const poolComboLinks = dispatch.poolComboLinks;
export const onPoolMiss = dispatch.onPoolMiss;
export const poolMissCost = dispatch.poolMissCost;
export const poolMissWaiver = dispatch.poolMissWaiver;
export const poolRelicLive = dispatch.poolRelicLive;
export const poolComboShield = dispatch.poolComboShield;
export const onPoolFlip = dispatch.onPoolFlip;
export const onPoolPeek = dispatch.onPoolPeek;
export const onPoolChainLink = dispatch.onPoolChainLink;
export const onPoolStasisLock = dispatch.onPoolStasisLock;
export const onPoolFloorStart = dispatch.onPoolFloorStart;
export const onPoolFloorClear = dispatch.onPoolFloorClear;
export const poolFloorLimits = dispatch.poolFloorLimits;
