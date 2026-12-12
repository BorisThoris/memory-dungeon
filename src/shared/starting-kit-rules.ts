import { tr } from './i18n';
import type { RelicId, RunState } from './contracts';
import { missBankCap } from './miss-bank';
import { runNonNegativeInteger } from './run-number-guards';

/**
 * Starting kits (owner ruling 2026-12-11, overturning thesis Appendix C.8's "starting loadouts NEVER" for kits that change
 * variety, not power; `docs/product/STARTING_KITS_2026-12-11.md`).
 *
 * A kit is chosen on the setup sheet. It **swaps** the run's starting shape rather than adding to it: every kit gives up
 * something the plain start has (a peek, the bomb, an opening miss) for something else (a second peek, a second bomb,
 * gold, a relic, a fourth opening miss). Each kit was measured against No kit on paired seeds (`yarn soak --ablate-store
 * --kits`), and only a kit whose floors-reached difference stayed within the bar ships.
 *
 * A run input like the ban list: `createNewRun` holds the kit to the run's rules and stores it on the run
 * (`RunState.startingKit`), a share key carries it (`run-share-key.ts`), and the results screen names it. No kit is no
 * field, so every run without one is bit for bit the run it was. No rules bump: kits apply from the rules they were built
 * on (`STARTING_KITS_FROM`); a share key naming a kit on older rules is refused, never replayed without it.
 */

/** The rules kits apply from: the rules they were built and measured on. Before: no kit. */
export const STARTING_KITS_FROM = 123;

/** Every kit, in share-key order. **Append only**: a kit's index is its code in a share key (`k<index>`). */
export const STARTING_KIT_ORDER = ['seer', 'sapper', 'purse', 'lamplighter', 'gilded', 'spare'] as const;
export type StartingKitId = typeof STARTING_KIT_ORDER[number];

/** What a kit changes against the plain start: tool charges and opening misses added (negative: given up), gold, a relic. */
export interface StartingKitShape {
    readonly peeks: number;
    readonly bombs: number;
    readonly misses: number;
    readonly gold: number;
    readonly relic: RelicId | null;
}

export interface StartingKitDefinition {
    readonly id: StartingKitId;
    readonly title: string;
    /** One line: what the kit starts with and what it gives up. */
    readonly body: string;
    readonly shape: StartingKitShape;
    /** Art the sheet shows beside it: a relic's, or a tool's. */
    readonly art: RelicId | 'peek' | 'bomb' | 'miss';
}

/**
 * The kits that ship: each passed the paired-seed bar (`docs/product/STARTING_KITS_2026-12-11.md`, "Measured").
 * A kit that failed is left out of this list but keeps its slot in `STARTING_KIT_ORDER`, so codes never move: the
 * Lamplighter's Pack (code 3: the Tallow Candle for the peek, the bomb and an opening miss, retuned to two misses) reached
 * deeper than No kit for the average informed player both times and was dropped.
 */
export const STARTING_KITS: readonly StartingKitDefinition[] = [
    {
        id: 'seer', title: tr.s('Seer’s Satchel'), body: tr.s('Start with two peeks and no bomb.'),
        shape: { peeks: 1, bombs: -1, misses: 0, gold: 0, relic: null }, art: 'peek'
    },
    {
        id: 'sapper', title: tr.s('Sapper’s Pouch'), body: tr.s('Start with two bombs and no peek.'),
        shape: { peeks: -1, bombs: 1, misses: 0, gold: 0, relic: null }, art: 'bomb'
    },
    {
        id: 'purse', title: tr.s('Coin Purse'), body: tr.s('Start with 30 gold for the first stop, and no peek or bomb.'),
        shape: { peeks: -1, bombs: -1, misses: 0, gold: 30, relic: null }, art: 'misers_purse'
    },
    {
        id: 'gilded', title: tr.s('Gilded Satchel'), body: tr.s('Start holding the Gilded Chain, with no bomb.'),
        shape: { peeks: 0, bombs: -1, misses: 0, gold: 0, relic: 'gilded_chain' }, art: 'gilded_chain'
    },
    {
        id: 'spare', title: tr.s('Reserve Pouch'), body: tr.s('Start with one life more, and no peek or bomb.'),
        shape: { peeks: -1, bombs: -1, misses: 1, gold: 0, relic: null }, art: 'miss'
    }
];

const KITS_BY_ID: ReadonlyMap<string, StartingKitDefinition> = new Map(STARTING_KITS.map((kit) => [kit.id, kit]));

export const isStartingKitId = (value: unknown): value is StartingKitId =>
    typeof value === 'string' && KITS_BY_ID.has(value);

export const startingKit = (id: StartingKitId | null | undefined): StartingKitDefinition | null => (id ? KITS_BY_ID.get(id) ?? null : null);

/** The kit a run of these rules may start with: a shipped kit on rules from `STARTING_KITS_FROM`, else none. */
export const legalStartingKit = (id: unknown, rulesVersion: number): StartingKitId | null =>
    isStartingKitId(id) && rulesVersion >= STARTING_KITS_FROM ? id : null;

/** The share key's code for a kit: its index in `STARTING_KIT_ORDER`. */
export const encodeStartingKit = (id: StartingKitId): string => String(STARTING_KIT_ORDER.indexOf(id));

/** A share key's kit code read back; null for a code this build does not ship (the key is then refused). */
export const decodeStartingKit = (code: string): StartingKitId | null => {
    const index = Number.parseInt(code, 10);
    const id = Number.isSafeInteger(index) ? STARTING_KIT_ORDER[index] : undefined;
    return id && isStartingKitId(id) ? id : null;
};

type KitRun = Pick<RunState, 'peekCharges' | 'bombCharges' | 'missBank' | 'gold' | 'relics' | 'board' | 'runRulesVersion' | 'storePurchases' | 'depth'>;

/**
 * Whether a kit can be paid for on this start: every tool or miss it gives up must be there to give up. A start that
 * cannot pay (no peek in hand, a bank of one) would make the kit a gift, so the kit is refused there and the run starts plain.
 */
export const startingKitPayable = (run: KitRun, id: StartingKitId): boolean => {
    const kit = startingKit(id);
    if (!kit) return false;
    const opening = (run.missBank ?? []).reduce((sum, grant) => sum + runNonNegativeInteger(grant.misses), 0);
    return (kit.shape.peeks >= 0 || runNonNegativeInteger(run.peekCharges) >= -kit.shape.peeks) &&
        (kit.shape.bombs >= 0 || runNonNegativeInteger(run.bombCharges) >= -kit.shape.bombs) &&
        (kit.shape.misses >= 0 || opening - 1 >= -kit.shape.misses) &&
        // A kit's extra life must fit under the opening floor's cap, or it would give up tools for nothing.
        (kit.shape.misses <= 0 || opening + kit.shape.misses <= missBankCap(run));
};

/**
 * The plain start with the kit's swap applied: tools and opening misses moved by its shape, its gold in the purse, its
 * relic held at rank 1 with nothing paid for it (so a sale returns nothing). `null` when the start cannot pay for it.
 */
export const applyStartingKit = <R extends KitRun>(run: R, id: StartingKitId): (R & { startingKit: StartingKitId }) | null => {
    const kit = startingKit(id);
    if (!kit || !startingKitPayable(run, id)) return null;
    const [first, ...rest] = run.missBank ?? [];
    const missBank = first ? [{ ...first, misses: runNonNegativeInteger(first.misses) + kit.shape.misses }, ...rest] : run.missBank;
    return {
        ...run,
        startingKit: id,
        peekCharges: runNonNegativeInteger(run.peekCharges) + kit.shape.peeks,
        bombCharges: runNonNegativeInteger(run.bombCharges) + kit.shape.bombs,
        missBank,
        gold: runNonNegativeInteger(run.gold) + kit.shape.gold,
        relics: kit.shape.relic ? [...new Set([...(run.relics ?? []), kit.shape.relic])] : run.relics
    };
};

/**
 * The kits a profile has cleared a floor with (`PlayerStatsPersisted.startingKitsCleared`, read by `ACH_KIT_EVERY`), read back
 * whole: a kit this build does not ship (the dropped Lamplighter's Pack, an unknown id) or a repeat is dropped, in share-key order.
 */
export const normalizeStartingKitsCleared = (input: unknown): StartingKitId[] => {
    const kept = new Set(Array.isArray(input) ? input.filter(isStartingKitId) : []);
    return STARTING_KIT_ORDER.filter((id) => kept.has(id));
};

/** The kit a run started with, for the results screen and the share key; null for a plain start. */
export const runStartingKit = (run: Partial<Pick<RunState, 'startingKit'>>): StartingKitId | null =>
    isStartingKitId(run.startingKit) ? run.startingKit : null;
