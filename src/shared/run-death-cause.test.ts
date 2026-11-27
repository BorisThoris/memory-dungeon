import { describe, expect, it } from 'vitest';

import type { RunEndReason, RunState } from './contracts';
import { flipTile, resolveBoardTurn } from './game';
import { endlessRentForFloor } from './endless-rent-rules';
import { parTurnsForRun } from './floor-par';
import { RELICS_DECIDE_FROM } from './relic-design-rules';
import { runDeathCause, runDeathCauseText } from './run-death-cause';
import { storePrice } from './run-store-rules';
import { makeRun, makeTile } from './test/game-fixtures';

/*
 * R12 (`docs/product/PLAYER_RESEARCH_2026-11-27.md`): a dead run names its cause and, only when it is true of
 * the run, what in reach would have helped. The miss-bank deaths walk the game's own turn path.
 */
describe('run death cause', () => {
    const twoPairRun = (overrides: Partial<RunState> = {}): RunState =>
        makeRun([makeTile('a-1', 'a', 'A'), makeTile('a-2', 'a', 'A'), makeTile('b-1', 'b', 'B'), makeTile('b-2', 'b', 'B')], {
            missBank: [{ floor: 1, misses: 2 }],
            peekCharges: 0,
            bombCharges: 0,
            ...overrides
        });
    const miss = (run: RunState): RunState => resolveBoardTurn(flipTile(flipTile(run, 'a-1'), 'b-1'));
    const dieOfMisses = (overrides: Partial<RunState> = {}): RunState => {
        let run = twoPairRun(overrides);
        for (let turn = 0; turn < 3; turn += 1) run = miss(run);
        expect(run.status).toBe('gameOver');
        expect(run.runEndReason).toBe('miss_budget');
        return run;
    };
    const ended = (reason: RunEndReason, overrides: Partial<RunState> = {}): RunState => ({ ...twoPairRun(overrides), status: 'gameOver', runEndReason: reason });

    it('names a miss-bank death by its floor, the misses it charged and the bank, with nothing in reach', () => {
        const cause = runDeathCause(dieOfMisses())!;
        expect(cause).toMatchObject({ kind: 'miss_bank', floor: 1, pairs: 2, floorMisses: 3, wouldHaveHelped: null });
        expect(cause.livesCap).toBeGreaterThan(0);
        const text = runDeathCauseText(cause);
        expect(text.cause).toBe('You ran out of misses on floor 1: its 2 pairs charged 3 misses.');
        expect(text.help).toBeNull();
        // The cap is named only when the floor charged past it.
        const past = runDeathCause({ ...dieOfMisses(), stats: { ...dieOfMisses().stats, tries: cause.livesCap! + 2 } })!;
        expect(runDeathCauseText(past).cause).toBe(`You ran out of misses on floor 1: its 2 pairs charged ${cause.livesCap! + 2} misses, more than the ${cause.livesCap} your bank can hold.`);
    });

    it('names the peeks and bombs still in hand', () => {
        const peeks = runDeathCause(dieOfMisses({ peekCharges: 2 }))!;
        expect(peeks.wouldHaveHelped).toEqual({ kind: 'tools', peeks: 2, bombs: 0 });
        expect(runDeathCauseText(peeks).help).toMatch(/^You ended with 2 peeks unused/);
        const bomb = runDeathCause(dieOfMisses({ bombCharges: 1 }))!;
        expect(runDeathCauseText(bomb).help).toMatch(/^You ended with 1 bomb unused: it takes a pair/);
        const both = runDeathCause(dieOfMisses({ peekCharges: 1, bombCharges: 2 }))!;
        expect(runDeathCauseText(both).help).toBe('You ended with 1 peek and 2 bombs unused, and neither costs a miss.');
    });

    it('names a relic from the last stop that acts on lives, with its price, and the gold the run died holding', () => {
        const run = dieOfMisses({ storeStock: ['miss', 'peek', 'bomb', 'gilded_chain', 'deep_pockets'], gold: 30 });
        const cause = runDeathCause(run)!;
        expect(cause.wouldHaveHelped).toEqual({ kind: 'relic', relicId: 'deep_pockets', actsOn: 'lives', price: storePrice(run, 'deep_pockets'), goldAtDeath: 30 });
        expect(runDeathCauseText(cause).help).toBe(`The last stop had Deep Pockets on its shelf for ${storePrice(run, 'deep_pockets')} gold, and it gives you more misses to spend. The run ended with 30 gold in the purse.`);
        const poor = runDeathCause(dieOfMisses({ storeStock: ['deep_pockets'], gold: 0 }))!;
        expect(runDeathCauseText(poor).help).not.toContain('in the purse');
    });

    it('prefers tools in hand over a shelf', () => {
        expect(runDeathCause(dieOfMisses({ storeStock: ['deep_pockets'], peekCharges: 1 }))!.wouldHaveHelped?.kind).toBe('tools');
    });

    it('names no shelf before the first stop, nor a relic held, nor one with no slot free, nor one that does not act on the cause', () => {
        expect(runDeathCause(dieOfMisses({ storeStock: undefined }))!.wouldHaveHelped).toBeNull();
        expect(runDeathCause(dieOfMisses({ storeStock: ['deep_pockets'], relics: ['deep_pockets'] }))!.wouldHaveHelped).toBeNull();
        const full = dieOfMisses({ runRulesVersion: 105, storeStock: ['deep_pockets'], relics: ['gilded_chain', 'cinder_heart', 'minted_halo', 'interest_coin'] });
        expect(runDeathCause(full)!.wouldHaveHelped).toBeNull();
        expect(runDeathCause(dieOfMisses({ storeStock: ['gilded_chain', 'interest_coin', 'glass_crown'] }))!.wouldHaveHelped).toBeNull();
    });

    it('reads what a relic acts on in the run’s own rules: a Heart pays score before rules 109', () => {
        const before = dieOfMisses({ runRulesVersion: RELICS_DECIDE_FROM - 1, storeStock: ['tide_heart'] });
        expect(runDeathCause(before)!.wouldHaveHelped).toBeNull();
        const after = { ...before, runRulesVersion: RELICS_DECIDE_FROM };
        expect(runDeathCause(after)!.wouldHaveHelped).toMatchObject({ kind: 'relic', relicId: 'tide_heart', actsOn: 'mistakes' });
    });

    it('names a death past the Warden’s par as that', () => {
        const run = ended('miss_budget', { turnsThisFloor: 99 });
        const warden = { ...run, board: { ...run.board!, floorArchetypeId: 'warden_hall' as const } };
        const cause = runDeathCause(warden)!;
        expect(cause).toMatchObject({ kind: 'warden_par', turns: 99, parTurns: parTurnsForRun(warden) });
        expect(runDeathCauseText(cause).cause).toContain('turn 99');
    });

    it('names a contract death by its limit, and suggests no lives relic for it', () => {
        const run = ended('contract', { activeContract: { maxMismatches: 2 } as RunState['activeContract'], storeStock: ['deep_pockets', 'long_look'] });
        const cause = runDeathCause({ ...run, stats: { ...run.stats, tries: 3 } })!;
        expect(cause).toMatchObject({ kind: 'contract_limit', contractLimit: 2, floorMisses: 3 });
        expect(cause.wouldHaveHelped).toMatchObject({ kind: 'relic', relicId: 'long_look', actsOn: 'knowledge' });
        expect(runDeathCauseText(cause).cause).toBe('The contract allowed 2 misses a floor, and floor 1 reached 3.');
    });

    it('names unpaid rent by what was owed and paid, with no suggestion', () => {
        const run = ended('rent_unpaid', { endless: true, peekCharges: 3 });
        const cause = runDeathCause(run)!;
        expect(cause).toMatchObject({ kind: 'rent_unpaid', rent: endlessRentForFloor(1, run.runRulesVersion), wouldHaveHelped: null });
    });

    it('keeps the old reasons, with nothing to suggest', () => {
        for (const reason of ['slain', 'turn_ceiling'] as const) {
            const cause = runDeathCause(ended(reason, { peekCharges: 2, storeStock: ['deep_pockets'] }))!;
            expect(cause.kind).toBe(reason);
            expect(cause.wouldHaveHelped).toBeNull();
            expect(runDeathCauseText(cause).cause).toContain('floor 1');
        }
    });

    it('keeps the results screen’s words: misses, never lives, death or failure', () => {
        const texts = [
            runDeathCause(dieOfMisses())!,
            runDeathCause(dieOfMisses({ peekCharges: 1 }))!,
            runDeathCause(dieOfMisses({ bombCharges: 2 }))!,
            runDeathCause(dieOfMisses({ peekCharges: 1, bombCharges: 1 }))!,
            runDeathCause(dieOfMisses({ storeStock: ['deep_pockets'], gold: 40 }))!
        ].map(runDeathCauseText);
        for (const { cause, help } of texts) expect(`${cause} ${help ?? ''}`).not.toMatch(/life|lives|lost|fail|died|death/i);
    });

    it('has no cause for a run that did not die', () => {
        for (const reason of ['quit', 'warden_cleared', 'pass_and_play_final_floor'] as const) {
            expect(runDeathCause(ended(reason, { peekCharges: 2 }))).toBeNull();
        }
        expect(runDeathCause(twoPairRun())).toBeNull();
        const table = ended('miss_budget');
        expect(runDeathCause({ ...table, passAndPlay: { seats: [], activeSeatIndex: 0, handoffPending: false, handoffChainLost: 0 } })).toBeNull();
    });
});
