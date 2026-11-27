import { plural, tr } from './i18n';
import type { RelicId, RunState } from './contracts';
import { parTurnsForRun } from './floor-par';
import { endlessRentForFloor } from './endless-rent-rules';
import { missBankCap } from './miss-bank';
import { RELIC_DESIGN, relicsDecide, type RelicActsOn } from './relic-design-rules';
import { hasRelic, isRelicId, relicDefinition, relicSlotsFull } from './run-relic-rules';
import { storePrice } from './run-store-rules';
import { isWardenFloor } from './warden-rules';
import { runNonNegativeInteger } from './run-number-guards';

/**
 * **Death names the cause, and what in reach would have helped** (R12, `docs/product/PLAYER_RESEARCH_2026-11-27.md`).
 *
 * Failure the player owns is valued (Juul 2009; Allison 2015; Petralito 2017), and the store should be
 * remembered at the moment it mattered. When a run dies, the results screen says in one sentence what ended
 * it, on which floor and with the run's own numbers, and in one more what the run held or was offered that
 * acts on that cause.
 *
 * Every claim is read off the dead run and is true of it:
 * - tools are named only when they are still in hand (`peekCharges`, `bombCharges`);
 * - a relic is named only when it was on the last stop's shelf (`storeStock`, set as a stop opens and kept
 *   until the next one), is not held, there was a free slot for it, and it acts on the cause. The run does not
 *   record the gold it held at the stop, so the line never says the player could have afforded it; it says
 *   what the shelf had and, separately, the gold the run ended with.
 *
 * The words keep the results screen's vocabulary: misses, never lives, death or failure (the end-reason line's
 * test holds the same).
 *
 * A run that did not die (the Warden won, the player stopped, a shared table's last floor) has no cause.
 */

export type RunDeathCauseKind = 'miss_bank' | 'warden_par' | 'contract_limit' | 'rent_unpaid' | 'turn_ceiling' | 'slain';

export type RunDeathHelp =
    | { kind: 'tools'; peeks: number; bombs: number }
    | { kind: 'relic'; relicId: RelicId; actsOn: HelpActsOn; price: number; goldAtDeath: number };

/** What a relic must act on to answer a death: gold and score never stop the run ending. */
type HelpActsOn = Extract<RelicActsOn, 'lives' | 'mistakes' | 'knowledge'>;

export interface RunDeathCause {
    kind: RunDeathCauseKind;
    floor: number;
    /** The final floor's pairs; null when the board is gone. */
    pairs: number | null;
    /** What misses charged on the final floor, in tries (two on a Heavy card or a failed Gambit). */
    floorMisses: number;
    /** The most lives the bank could hold on that floor; null on a run without a bank. */
    livesCap: number | null;
    /** The Warden's par and the turn the run ended on (`warden_par`). */
    parTurns?: number;
    turns?: number;
    /** The contract's misses a floor (`contract_limit`). */
    contractLimit?: number;
    /** The rent the floor owed and what it paid (`rent_unpaid`). */
    rent?: number;
    paid?: number;
    goldAtDeath: number;
    wouldHaveHelped: RunDeathHelp | null;
}

/** What each cause is answered by, best first: a life lost to misses wants lives, then cheaper misses, then sight. */
const HELPS_WITH: Readonly<Record<RunDeathCauseKind, readonly HelpActsOn[]>> = {
    miss_bank: ['lives', 'mistakes', 'knowledge'],
    // A turn past par is charged whether or not it missed: more lives, or fewer wasted turns.
    warden_par: ['lives', 'knowledge'],
    // The contract counts misses, not lives: only seeing more lowers the count.
    contract_limit: ['knowledge'],
    rent_unpaid: [],
    turn_ceiling: [],
    slain: []
};

/** Tools in hand answer the same causes: a peek turns a card with no turn, a bomb takes a pair with no miss or turn. */
const TOOLS_HELP: Readonly<Record<RunDeathCauseKind, boolean>> = {
    miss_bank: true,
    warden_par: true,
    contract_limit: true,
    rent_unpaid: false,
    turn_ceiling: false,
    slain: false
};

/**
 * What a relic acts on in the run's own rules. From rules 109 the design table (`relic-design-rules.ts`); before
 * it the Hearts and the rest paid score, and only these three acted on lives or sight.
 */
const LEGACY_ACTS_ON: Readonly<Partial<Record<RelicId, RelicActsOn>>> = {
    deep_pockets: 'lives',
    long_look: 'knowledge',
    tallow_candle: 'knowledge'
};

const relicActsOn = (run: Pick<RunState, 'runRulesVersion'>, id: RelicId): RelicActsOn | undefined =>
    relicsDecide(run) ? RELIC_DESIGN[id]?.actsOn : LEGACY_ACTS_ON[id];

const causeKind = (run: RunState): RunDeathCauseKind | null => {
    switch (run.runEndReason) {
        case 'miss_budget':
            return isWardenFloor(run.board) && runNonNegativeInteger(run.turnsThisFloor) > parTurnsForRun(run) ? 'warden_par' : 'miss_bank';
        case 'contract':
            return 'contract_limit';
        case 'rent_unpaid':
            return 'rent_unpaid';
        case 'turn_ceiling':
            return 'turn_ceiling';
        case 'slain':
            return 'slain';
        case 'quit':
        case 'warden_cleared':
        case 'pass_and_play_final_floor':
        case null:
            return null;
    }
};

const shelfRelic = (run: RunState, kind: RunDeathCauseKind, goldAtDeath: number): RunDeathHelp | null => {
    // No stop yet: `storeStock` absent reads as "everything stocked" to the store, so it says nothing here.
    if (!run.storeStock || run.storeStock.length === 0 || relicSlotsFull(run)) return null;
    for (const wanted of HELPS_WITH[kind]) {
        for (const id of run.storeStock) {
            if (!isRelicId(id) || hasRelic(run, id) || relicActsOn(run, id) !== wanted) continue;
            return { kind: 'relic', relicId: id, actsOn: wanted, price: storePrice(run, id), goldAtDeath };
        }
    }
    return null;
};

/** The cause of a dead run, read off its final state, or null for a run that did not die. */
export const runDeathCause = (run: RunState): RunDeathCause | null => {
    if (run.status !== 'gameOver' || run.passAndPlay) return null;
    const kind = causeKind(run);
    if (!kind) return null;
    const floor = Math.max(1, runNonNegativeInteger(run.board?.level ?? run.stats.highestLevel));
    const goldAtDeath = runNonNegativeInteger(run.gold ?? 0);
    const peeks = runNonNegativeInteger(run.peekCharges);
    const bombs = runNonNegativeInteger(run.bombCharges);
    const tools: RunDeathHelp | null = TOOLS_HELP[kind] && peeks + bombs > 0 ? { kind: 'tools', peeks, bombs } : null;
    const rent = kind === 'rent_unpaid' ? endlessRentForFloor(floor, run.runRulesVersion) : 0;
    return {
        kind,
        floor,
        pairs: run.board ? runNonNegativeInteger(run.board.pairCount) : null,
        floorMisses: runNonNegativeInteger(run.stats.tries),
        livesCap: run.missBank == null ? null : missBankCap(run),
        ...(kind === 'warden_par' ? { parTurns: parTurnsForRun(run), turns: runNonNegativeInteger(run.turnsThisFloor) } : {}),
        ...(kind === 'contract_limit' && run.activeContract?.maxMismatches != null ? { contractLimit: run.activeContract.maxMismatches } : {}),
        // The clear's own score, which is what the rent was settled against (`settleEndlessRent`).
        ...(kind === 'rent_unpaid'
            ? { rent, paid: runNonNegativeInteger(run.lastLevelResult?.level === floor ? run.lastLevelResult.scoreGained : run.stats.currentLevelScore) }
            : {}),
        goldAtDeath,
        // What was in hand beats what was on a shelf: the player could have used it on the floor that ended the run.
        wouldHaveHelped: tools ?? shelfRelic(run, kind, goldAtDeath)
    };
};

const misses = (count: number): string => plural(count, { one: '{0} miss', other: '{0} misses' });

const causeSentence = (cause: RunDeathCause): string => {
    const { floor } = cause;
    switch (cause.kind) {
        case 'miss_bank':
            if (cause.pairs == null || cause.floorMisses <= 0) return tr`You ran out of misses on floor ${floor}.`;
            // The bank's cap is named only when the floor charged past it: a full bank could not have carried it.
            return cause.livesCap != null && cause.floorMisses > cause.livesCap
                ? tr`You ran out of misses on floor ${floor}: its ${cause.pairs} pairs charged ${misses(cause.floorMisses)}, more than the ${cause.livesCap} your bank can hold.`
                : tr`You ran out of misses on floor ${floor}: its ${cause.pairs} pairs charged ${misses(cause.floorMisses)}.`;
        case 'warden_par':
            return tr`The Warden's floor charges a miss for every turn past its par of ${cause.parTurns ?? 0}, and the run ended on turn ${cause.turns ?? 0} of floor ${floor}.`;
        case 'contract_limit':
            return cause.contractLimit != null
                ? tr`The contract allowed ${misses(cause.contractLimit)} a floor, and floor ${floor} reached ${cause.floorMisses}.`
                : tr`The contract's mismatch limit ended the run on floor ${floor}.`;
        case 'rent_unpaid':
            return tr`Floor ${floor} owed ${(cause.rent ?? 0).toLocaleString()} score in rent and paid ${(cause.paid ?? 0).toLocaleString()}.`;
        case 'turn_ceiling':
            return tr`Your turns ran out on floor ${floor}.`;
        case 'slain':
            return tr`The monsters of floor ${floor} brought you down.`;
    }
};

const ACTS_ON_CLAUSE: Readonly<Record<HelpActsOn, () => string>> = {
    lives: () => tr.s('it gives you more misses to spend'),
    mistakes: () => tr.s('it softens what a miss costs'),
    knowledge: () => tr.s('it shows you more of the board')
};

const helpSentence = (help: RunDeathHelp): string => {
    if (help.kind === 'tools') {
        if (help.peeks > 0 && help.bombs > 0) {
            return tr`You ended with ${plural(help.peeks, { one: '{0} peek', other: '{0} peeks' })} and ${plural(help.bombs, { one: '{0} bomb', other: '{0} bombs' })} unused, and neither costs a miss.`;
        }
        if (help.peeks > 0) {
            return plural(help.peeks, {
                one: 'You ended with {0} peek unused: it shows a hidden card without spending a turn or a miss.',
                other: 'You ended with {0} peeks unused: each shows a hidden card without spending a turn or a miss.'
            });
        }
        return plural(help.bombs, {
            one: 'You ended with {0} bomb unused: it takes a pair off the board with no miss and no turn.',
            other: 'You ended with {0} bombs unused: each takes a pair off the board with no miss and no turn.'
        });
    }
    const title = relicDefinition(help.relicId).title;
    const clause = ACTS_ON_CLAUSE[help.actsOn]();
    return help.goldAtDeath >= help.price
        ? tr`The last stop had ${title} on its shelf for ${help.price} gold, and ${clause}. The run ended with ${help.goldAtDeath} gold in the purse.`
        : tr`The last stop had ${title} on its shelf for ${help.price} gold, and ${clause}.`;
};

/** The words for a dead run: what ended it, and what in reach would have helped, or null when nothing did. */
export const runDeathCauseText = (cause: RunDeathCause): { cause: string; help: string | null } => ({
    cause: causeSentence(cause),
    help: cause.wouldHaveHelped ? helpSentence(cause.wouldHaveHelped) : null
});
