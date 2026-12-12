import { afterEach, describe, expect, it } from 'vitest';
import {
    activateContentLockFromEnv,
    createContentLock,
    DEMO_HELD_BACK_RELIC_IDS,
    DEMO_MODE_IDS,
    DEMO_STARTING_KIT_IDS,
    filterMutatorsByContentLock,
    getActiveContentLock,
    getDemoMutatorPool,
    isDemoBuild,
    isModeAvailableInBuild,
    isStartingKitInBuild,
    relicBansForBuild,
    resolveBuildFlavour,
    setActiveContentLock,
    startingKitForBuild
} from './content-lock';
import { FULL_CONTENT_LOCK } from './content-lock-state';
import { GAME_RULES_VERSION, MUTATOR_IDS, type RelicId } from './contracts';
import { bannableRelics, legalRelicBans } from './relic-ban-rules';
import { createNewRun } from './run-creation-rules';
import { createRunFromShareKey } from './run-from-share-key';
import { STARTING_KITS } from './starting-kit-rules';
import { getFloorArchetypeProgressionRows } from './floor-mutator-schedule';
import { RUN_MODE_CATALOG, getRunModeDefinition, runModesByGroup } from './run-mode-catalog';
import { FULL_GAME_LEDGER_COPY, fullGameLedgerLine } from '../renderer/copy/fullGameLedgerCopy';

describe('content lock', () => {
    afterEach(() => {
        setActiveContentLock(FULL_CONTENT_LOCK);
    });

    it('keeps the written-out demo pools in step with the catalogs they came from', () => {
        // content-lock.ts is a leaf module so the renderer entry cannot reorder the shared
        // graph's import cycles; these assertions are what keeps the lists honest.
        const actOne = new Set<string>();
        for (const row of getFloorArchetypeProgressionRows()) {
            if (row.cycleFloor <= 4) {
                row.mutators.forEach((id) => actOne.add(id));
            }
        }
        expect(new Set(getDemoMutatorPool())).toEqual(actOne);
        expect(getDemoMutatorPool().every((id) => MUTATOR_IDS.includes(id))).toBe(true);
    });

    it('resolves the flavour from the environment and defaults to full', () => {
        expect(resolveBuildFlavour('demo')).toBe('demo');
        expect(resolveBuildFlavour(' DEMO ')).toBe('demo');
        expect(resolveBuildFlavour('full')).toBe('full');
        expect(resolveBuildFlavour(undefined)).toBe('full');
        expect(resolveBuildFlavour('anything else')).toBe('full');
    });

    it('caps breadth in the demo, never run length', () => {
        const demo = createContentLock('demo');
        expect(demo.flavour).toBe('demo');
        expect([...demo.availableModeIds!]).toEqual([...DEMO_MODE_IDS]);
        expect(demo.mutatorPool!.length).toBeGreaterThan(0);
        expect(demo.mutatorPool!.length).toBeLessThan(MUTATOR_IDS.length);
        expect(demo.steamAchievementsEnabled).toBe(false);
        expect(demo.fullGameLedger.length).toBeGreaterThan(0);
        // No floor or run limits exist anywhere on the lock.
        expect(Object.keys(demo)).not.toEqual(expect.arrayContaining(['maxFloor', 'maxRuns']));
    });

    it('advertises only what the full game ships (SR-A6)', () => {
        const ledger = createContentLock('demo').fullGameLedger;
        const lines = ledger.map(fullGameLedgerLine);
        const demoModes = new Set<string>(DEMO_MODE_IDS);
        const catalogIds = new Set(RUN_MODE_CATALOG.map((mode) => mode.id));
        for (const mode of RUN_MODE_CATALOG.filter((m) => !demoModes.has(m.id))) {
            // Every full-game mode the demo lacks has its own line, and the line names it.
            const id = `mode.${mode.id}` as const;
            expect(ledger).toContain(id);
            expect(fullGameLedgerLine(id as keyof typeof FULL_GAME_LEDGER_COPY)).toContain(mode.title);
        }
        // A mode line never outlives its catalog entry.
        for (const id of ledger.filter((entry) => entry.startsWith('mode.'))) {
            expect(catalogIds.has(id.slice('mode.'.length))).toBe(true);
        }
        for (const removed of ['Daily', 'Puzzle', 'Meditation', 'Endless Mode', 'Gauntlet']) {
            expect(lines.join(' ')).not.toContain(removed);
        }
        // Every line has words, and every worded id is on the ledger.
        expect(lines.every((line) => line.length > 0)).toBe(true);
        expect(Object.keys(FULL_GAME_LEDGER_COPY).sort()).toEqual([...ledger].sort());
    });

    it('leaves the full build untouched', () => {
        const full = createContentLock('full');
        expect(full.availableModeIds).toBeNull();
        expect(full.mutatorPool).toBeNull();
        expect(full.steamAchievementsEnabled).toBe(true);
        expect(filterMutatorsByContentLock(MUTATOR_IDS, full)).toEqual([...MUTATOR_IDS]);
    });

    it('rolls only demo mutators in the demo', () => {
        activateContentLockFromEnv('demo');
        const demoMutators = new Set(getDemoMutatorPool());
        expect(filterMutatorsByContentLock(MUTATOR_IDS).every((id) => demoMutators.has(id))).toBe(true);
        expect(getActiveContentLock().steamAchievementsEnabled).toBe(false);
    });

    it('locks every mode but Classic in the demo catalog while keeping it visible', () => {
        activateContentLockFromEnv('demo');
        expect(isDemoBuild()).toBe(true);
        expect(isModeAvailableInBuild('classic')).toBe(true);
        expect(isModeAvailableInBuild('pass_and_play')).toBe(false);
        const catalogIds = RUN_MODE_CATALOG.map((mode) => mode.id);
        for (const id of catalogIds) {
            const def = getRunModeDefinition(id)!;
            expect(def).not.toBeNull();
            expect(def.availability === 'available').toBe(id === 'classic');
        }
        const coreModes = runModesByGroup('core');
        expect(coreModes.map((mode) => mode.id)).toEqual(RUN_MODE_CATALOG.filter((mode) => mode.group === 'core').map((mode) => mode.id));
    });

    describe('the features landed 2026-12-10/11 (STEAM_DEMO_CYCLE.md §7)', () => {
        const STORE_STOP_RELICS: readonly RelicId[] = ['deep_pockets', 'gilded_chain', 'long_look', 'tallow_candle'];

        it('opens one shipped kit in the demo and every kit in the full game', () => {
            const shipped = STARTING_KITS.map((kit) => kit.id as string);
            const demo = createContentLock('demo');
            expect(DEMO_STARTING_KIT_IDS.length).toBeGreaterThan(0);
            expect(DEMO_STARTING_KIT_IDS.every((id) => shipped.includes(id))).toBe(true);
            expect(DEMO_STARTING_KIT_IDS.length).toBeLessThan(shipped.length);
            expect(shipped.filter((id) => isStartingKitInBuild(id, demo))).toEqual([...DEMO_STARTING_KIT_IDS]);
            expect(shipped.every((id) => isStartingKitInBuild(id, FULL_CONTENT_LOCK))).toBe(true);
        });

        it('holds back relics as a legal ban list that keeps the store stop\'s four relics and every rarity', () => {
            const held = legalRelicBans(DEMO_HELD_BACK_RELIC_IDS, GAME_RULES_VERSION);
            // Every relic survives `legalRelicBans`: the list is under the cap and keeps each rarity able to fill a shelf.
            expect([...held].sort()).toEqual([...DEMO_HELD_BACK_RELIC_IDS].sort());
            expect(DEMO_HELD_BACK_RELIC_IDS.every((id) => bannableRelics(GAME_RULES_VERSION).includes(id))).toBe(true);
            expect(DEMO_HELD_BACK_RELIC_IDS.some((id) => STORE_STOP_RELICS.includes(id))).toBe(false);
            // A kit the demo opens never starts with a relic the demo holds back.
            for (const kit of STARTING_KITS.filter((entry) => DEMO_STARTING_KIT_IDS.includes(entry.id))) {
                expect(kit.shape.relic === null || !DEMO_HELD_BACK_RELIC_IDS.includes(kit.shape.relic)).toBe(true);
            }
        });

        it('closes the ban list and Today\'s descent in the demo only', () => {
            const demo = createContentLock('demo');
            expect(demo.relicBanListOpen).toBe(false);
            expect(demo.dailySeedOpen).toBe(false);
            expect(FULL_CONTENT_LOCK.relicBanListOpen).toBe(true);
            expect(FULL_CONTENT_LOCK.dailySeedOpen).toBe(true);
            expect(FULL_CONTENT_LOCK.heldBackRelicIds).toEqual([]);
            expect(FULL_CONTENT_LOCK.startingKitIds).toBeNull();
        });

        it('lists on the ledger exactly what the demo locks', () => {
            const demo = createContentLock('demo');
            const ledger = demo.fullGameLedger;
            expect(ledger.includes('starting_kits')).toBe(demo.startingKitIds !== null && demo.startingKitIds.length < STARTING_KITS.length);
            expect(ledger.includes('relic_pool')).toBe(demo.heldBackRelicIds.length > 0);
            expect(ledger.includes('relic_bans')).toBe(!demo.relicBanListOpen);
            expect(ledger.includes('daily_seed')).toBe(!demo.dailySeedOpen);
            expect(ledger.includes('steam_achievements')).toBe(!demo.steamAchievementsEnabled);
            expect(ledger.includes('mutator_cycle')).toBe(demo.mutatorPool !== null);
        });

        it('passes the player\'s kit and list straight through in the full game', () => {
            const asked: RelicId[] = ['cinder_heart'];
            expect(relicBansForBuild(asked, FULL_CONTENT_LOCK)).toBe(asked);
            expect(relicBansForBuild(undefined, FULL_CONTENT_LOCK)).toBeUndefined();
            expect(startingKitForBuild('purse', FULL_CONTENT_LOCK)).toBe('purse');
            expect(startingKitForBuild(null, FULL_CONTENT_LOCK)).toBeNull();
            const run = createNewRun(0, { runSeed: 4242, relicBans: asked, startingKit: 'purse' });
            expect(run.relicBans).toEqual(['cinder_heart']);
            expect(run.startingKit).toBe('purse');
        });

        it('starts every demo run on the held-back list, whatever the save or a share key asks', () => {
            activateContentLockFromEnv('demo');
            const expected = legalRelicBans(DEMO_HELD_BACK_RELIC_IDS, GAME_RULES_VERSION);
            const plain = createNewRun(0, { runSeed: 4242 });
            expect(plain.relicBans).toEqual(expected);
            // The player's own list (a save from the full game) is not the demo's to keep.
            expect(createNewRun(0, { runSeed: 4242, relicBans: ['cinder_heart'] }).relicBans).toEqual(expected);
            const shared = createRunFromShareKey({ variant: 'classic', rulesVersion: GAME_RULES_VERSION, seed: 4242, relicBans: ['frenzy_dial'] } as never, 0);
            expect(shared.relicBans).toEqual(expected);
            // A table plays no ban list in either build (and the demo has no table).
            expect(createNewRun(0, { runSeed: 4242, passAndPlaySeats: 2 }).relicBans).toBeUndefined();
        });

        it('starts a demo run with an open kit and drops one the demo does not open', () => {
            activateContentLockFromEnv('demo');
            expect(createNewRun(0, { runSeed: 4242, startingKit: 'seer' }).startingKit).toBe('seer');
            const locked = createNewRun(0, { runSeed: 4242, startingKit: 'purse' });
            expect(locked.startingKit).toBeUndefined();
            expect(locked.gold).toBe(createNewRun(0, { runSeed: 4242 }).gold);
            const shared = createRunFromShareKey({ variant: 'classic', rulesVersion: GAME_RULES_VERSION, seed: 4242, startingKit: 'sapper' } as never, 0);
            expect(shared.startingKit).toBeUndefined();
        });
    });
});
