import { describe, expect, it } from 'vitest';
import type { RunState, TileTraitKind } from './contracts';
import { applyPeek } from './board-power-actions';
import { flipTile } from './game';
import { reduceGameplayCommand } from './gameplay-core';
import { createGameplayInscribeCommand, createGameplaySweepCommand } from './gameplay-core-contracts';
import { buyStoreItem, rollStoreStock, storeOffer, storePrice } from './run-store-rules';
import { SOAK_PLAYERS, soakRun } from './run-soak';
import { playerVisibleTile } from './player-visible-board';
import { testHallRoom } from './test-hall-rooms';
import {
    applyInscribe,
    applySweep,
    INSCRIBE_TRAITS,
    inscribableTileIds,
    inscribeBlocked,
    sweepableTraits,
    sweepBlocked,
    sweepTargetPair,
    traitChargeFloorReset
} from './trait-charge-rules';
import { recordSighting, sightedTileIds, TRAIT_CHARGES_FROM } from './trait-sighting';

/** The trait relics' floor from the hall: eight pairs, a-h, in a checkerboard of two elements. */
const floor = (traits: Partial<Record<string, TileTraitKind>> = {}, extra: Partial<RunState> = {}): RunState => {
    const run = testHallRoom('sweep-no-pair').build();
    return {
        ...run,
        runRulesVersion: TRAIT_CHARGES_FROM,
        ...extra,
        board: { ...run.board!, tiles: run.board!.tiles.map(({ tileTraitKind: _trait, ...tile }) => (traits[tile.pairKey] ? { ...tile, tileTraitKind: traits[tile.pairKey] } : tile)) }
    };
};
const gone = (run: RunState, pairKey: string): boolean => run.board!.tiles.filter((tile) => tile.pairKey === pairKey).every((tile) => tile.state === 'removed');

describe('the trait charges are gated at rules 115', () => {
    it('keeps no sighting before rules 115, and records a flip and a peek from it', () => {
        // A rules-114 run as created: no charge fields at all (the hall room is built at today's rules, so they are dropped).
        const { sightedTileIds: _s, sweepCharges: _w, inscribeCharges: _i, sweepsThisFloor: _f, inscriptionsThisFloor: _n, ...old } = floor({}, { runRulesVersion: TRAIT_CHARGES_FROM - 1, peekCharges: 1 });
        expect(recordSighting(old, ['a-1'])).toBe(old);
        expect(flipTile(old, 'a-1').sightedTileIds).toBeUndefined();
        expect(applyPeek(old, 'a-1').sightedTileIds).toBeUndefined();
        const now = floor({}, { peekCharges: 1 });
        expect(sightedTileIds(flipTile(now, 'a-1'))).toEqual(['a-1']);
        expect(sightedTileIds(applyPeek(now, 'b-1'))).toEqual(['b-1']);
        expect(traitChargeFloorReset(old)).toEqual({});
        expect(traitChargeFloorReset(now)).toEqual({ sightedTileIds: [], sweepsThisFloor: 0, inscriptionsThisFloor: 0 });
    });

    it('shelves a Sweep and an Inscription at every rules-115 stop and at no rules-114 stop, with the rest of the shelf unchanged', () => {
        for (let seed = 1; seed <= 60; seed += 1) {
            const floorLevel = 3 * (1 + (seed % 9));
            const now = rollStoreStock(seed * 7_919, floorLevel, [], TRAIT_CHARGES_FROM);
            const old = rollStoreStock(seed * 7_919, floorLevel, [], TRAIT_CHARGES_FROM - 1);
            expect(now.slice(0, 5)).toEqual(['miss', 'peek', 'bomb', 'sweep', 'inscribe']);
            expect(old.some((id) => id === 'sweep' || id === 'inscribe')).toBe(false);
        }
    });

    it('sells them at an escalating price, as consumables', () => {
        const stop = { ...floor({}, { gold: 1_000, sweepCharges: 0, inscribeCharges: 0 }), storeStock: rollStoreStock(1, 3, [], TRAIT_CHARGES_FROM) };
        const row = storeOffer(stop).find((candidate) => candidate.id === 'sweep')!;
        expect(row.kind).toBe('consumable');
        const once = buyStoreItem(stop, 'sweep')!;
        expect(once.sweepCharges).toBe(1);
        expect(storePrice(once, 'sweep')).toBeGreaterThan(storePrice(stop, 'sweep'));
        expect(buyStoreItem(once, 'inscribe')!.inscribeCharges).toBe(1);
    });

    it('plays a rules-114 soak run without a sighting, a charge or a charge on its shelf', () => {
        for (const [name, player] of [['average', SOAK_PLAYERS.average], ['planned', SOAK_PLAYERS.planned]] as const) {
            const states: RunState[] = [];
            soakRun({ seed: 51_017, player, playerName: name, maxFloors: 10, rulesVersion: TRAIT_CHARGES_FROM - 1, observe: (_before, next) => states.push(next) });
            expect(states.length).toBeGreaterThan(50);
            for (const state of states) {
                expect(state.sightedTileIds).toBeUndefined();
                expect(state.sweepCharges ?? 0).toBe(0);
                expect(state.inscribeCharges ?? 0).toBe(0);
                expect((state.storeStock ?? []).some((id) => id === 'sweep' || id === 'inscribe')).toBe(false);
            }
        }
    });
});

describe('the Sweep', () => {
    it('takes a face-down pair of the named trait, preferring one the player has not turned a card of', () => {
        const run = floor({ a: 'heavy', e: 'heavy', c: 'stasis' }, { sweepCharges: 2, sightedTileIds: ['a-1'] });
        expect(sweepTargetPair(run, 'heavy')).toBe('e');
        const swept = applySweep(run, 'heavy');
        expect(gone(swept, 'e')).toBe(true);
        expect(gone(swept, 'a')).toBe(false);
        expect(swept.sweepCharges).toBe(1);
        expect(swept.sweepsThisFloor).toBe(1);
        expect(swept.turnsThisFloor).toBe(run.turnsThisFloor);
        expect(swept.stats.totalScore).toBe(run.stats.totalScore);
        expect(swept.board!.matchedPairs).toBe(run.board!.matchedPairs + 1);
        // Every Heavy pair seen: it draws among them all.
        expect(sweepTargetPair({ ...swept, sightedTileIds: ['a-1'] }, 'heavy')).toBe('a');
    });

    it('draws the same pair for the same seed, floor and count, over pairs in board order', () => {
        const run = floor({ a: 'echo', b: 'echo', c: 'echo', d: 'echo' }, { sweepCharges: 1, runSeed: 4_242 });
        const first = sweepTargetPair(run, 'echo');
        expect(sweepTargetPair({ ...run }, 'echo')).toBe(first);
        const seen = new Set<string>();
        for (let seed = 1; seed <= 40; seed += 1) seen.add(sweepTargetPair({ ...run, runSeed: seed }, 'echo')!);
        expect([...seen].sort()).toEqual(['a', 'b', 'c', 'd']);
    });

    it('refuses a trait with no face-down pair, the floor\'s last pair, a card face up and an empty hand', () => {
        const run = floor({ c: 'conduit' }, { sweepCharges: 1 });
        expect(sweepBlocked(run, 'stasis')).toBe('no_pair');
        expect(applySweep(run, 'stasis')).toBe(run);
        expect(sweepableTraits(run)).toEqual(['conduit']);
        expect(sweepBlocked(flipTile(run, 'a-1'), 'conduit')).toBe('flipped');
        expect(sweepBlocked({ ...run, sweepCharges: 0 }, 'conduit')).toBe('charges');
        const last = testHallRoom('sweep-last-pair').build();
        expect(sweepBlocked(last, 'heavy')).toBe('last_pair');
        expect(sweepableTraits(last)).toEqual([]);
    });

    it('takes a lock and a light off the cards it takes', () => {
        const run = floor({ e: 'heavy' }, { sweepCharges: 1 });
        const lockAt = run.board!.tiles.findIndex((tile) => tile.id === 'e-1');
        const swept = applySweep({ ...run, stickyBlockIndex: lockAt, lanternLitTileIds: ['e-2', 'b-1'] }, 'heavy');
        expect(swept.stickyBlockIndex).toBeNull();
        expect(swept.lanternLitTileIds).toEqual(['b-1']);
    });

    it('goes through the command core with a swept event', () => {
        const run = floor({ e: 'heavy' }, { sweepCharges: 1 });
        const result = reduceGameplayCommand(run, createGameplaySweepCommand('sweep:test', 'heavy'));
        expect(result.accepted).toBe(true);
        expect(result.events.find((event) => event.type === 'board.swept')).toMatchObject({ trait: 'heavy', pairKey: 'e', sweepChargesBefore: 1, sweepChargesAfter: 0 });
        expect(reduceGameplayCommand(run, createGameplaySweepCommand('sweep:none', 'echo')).accepted).toBe(false);
    });
});

describe('the Inscription', () => {
    it('writes a trait onto a pair both of whose cards were turned, never Heavy, never over a trait', () => {
        const run = floor({ b: 'heavy' }, { inscribeCharges: 1, sightedTileIds: ['a-1', 'a-2', 'c-1', 'b-1', 'b-2'] });
        expect(INSCRIBE_TRAITS).not.toContain('heavy');
        expect(inscribeBlocked(run, 'a-1', 'conduit')).toBeNull();
        expect(inscribeBlocked(run, 'c-1', 'conduit')).toBe('unseen');
        expect(inscribeBlocked(run, 'b-1', 'echo')).toBe('traited');
        expect(inscribeBlocked(run, 'a-1', 'heavy')).toBe('trait');
        expect(inscribableTileIds(run).sort()).toEqual(['a-1', 'a-2']);
        const marked = applyInscribe(run, 'a-2', 'stasis');
        expect(marked.board!.tiles.filter((tile) => tile.pairKey === 'a').map((tile) => tile.tileTraitKind)).toEqual(['stasis', 'stasis']);
        expect(marked.inscribeCharges).toBe(0);
        // What the player sees: the inscribed pair keeps its trait face down; a dealt trait does not.
        expect(marked.board!.tiles.filter((tile) => tile.pairKey === 'a').map((tile) => playerVisibleTile(tile).tileTraitKind)).toEqual(['stasis', 'stasis']);
        expect(playerVisibleTile(marked.board!.tiles.find((tile) => tile.id === 'b-1')!).tileTraitKind).toBeUndefined();
        expect(marked.inscriptionsThisFloor).toBe(1);
        expect(applyInscribe(run, 'c-1', 'echo')).toBe(run);
    });

    it('goes through the command core with an inscribed event', () => {
        const run = floor({}, { inscribeCharges: 1, sightedTileIds: ['a-1', 'a-2'] });
        const result = reduceGameplayCommand(run, createGameplayInscribeCommand('inscribe:test', 'a-1', 'echo'));
        expect(result.accepted).toBe(true);
        expect(result.events.find((event) => event.type === 'board.inscribed')).toMatchObject({ trait: 'echo', pairKey: 'a', inscribeChargesAfter: 0 });
        expect(reduceGameplayCommand(run, createGameplayInscribeCommand('inscribe:heavy', 'a-1', 'heavy')).accepted).toBe(false);
    });
});
