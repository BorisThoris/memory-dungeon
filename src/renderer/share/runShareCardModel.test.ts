import { describe, expect, it } from 'vitest';
import type { RunState } from '../../shared/contracts';
import { createNewRun, createRunSummary, finishMemorizePhase } from '../../shared/game-core';
import { parseRunShareKey } from '../../shared/run-share-key';
import { buildRunShareText } from '../../shared/run-share-text';
import { buildRunShareCard, RUN_SHARE_CARD_HEIGHT, RUN_SHARE_CARD_WIDTH, runShareCardFileName, runShareCardLabels } from './runShareCardModel';

const ended = (edit: (run: RunState) => RunState = (run) => run): RunState => {
    const run = edit(finishMemorizePhase(createNewRun(0, { runSeed: 4242 })));
    return createRunSummary({ ...run, status: 'gameOver' }, []);
};

describe('the run card for "Save image"', () => {
    it('is the size link previews use', () => {
        expect([RUN_SHARE_CARD_WIDTH, RUN_SHARE_CARD_HEIGHT]).toEqual([1200, 630]);
    });

    it('carries the floor against the Descent, the score and the same key the share line hands out', () => {
        const run = ended((r) => ({ ...r, stats: { ...r.stats, highestLevel: 12, totalScore: 12345 }, runEndReason: 'miss_budget' }));
        const card = buildRunShareCard(run);
        expect(card.title).toBe('Memory Dungeon');
        expect(card.descentLength).toBe(40);
        expect(card.floor).toBe(12);
        expect(card.wardenFell).toBe(false);
        expect(card.floorLine).toBe('Floor 12 of 40');
        expect(card.score).toBe('12,345');
        expect(card.seedKey).not.toBeNull();
        expect(buildRunShareText(run).text).toContain(card.seedKey!);
        expect(parseRunShareKey(card.seedLine)?.seed).toBe(4242);
        expect(card.seedLine).toMatch(/^Play this seed: md1:classic:/u);
        expect(card.tags).toEqual([]);
    });

    it('says when the Warden fell, and Endless past him', () => {
        const won = buildRunShareCard(ended((r) => ({ ...r, stats: { ...r.stats, highestLevel: 40 }, runEndReason: 'warden_cleared' })));
        expect(won.wardenFell).toBe(true);
        expect(won.floorLine).toBe('The Warden fell: floor 40 of 40');
        const beyond = buildRunShareCard(ended((r) => ({ ...r, stats: { ...r.stats, highestLevel: 47 }, runEndReason: 'miss_budget' })));
        expect(beyond.wardenFell).toBe(true);
        expect(beyond.floorLine).toContain('past the Warden');
        // Ended in Endless on the first floor past him: `endless` is set only once the Warden was cleared.
        const inEndless = buildRunShareCard(ended((r) => ({ ...r, endless: true, stats: { ...r.stats, highestLevel: 41 }, runEndReason: 'miss_budget' })));
        expect(inEndless.wardenFell).toBe(true);
        // Two floors short of him is not a fall, whatever the reason the run ended.
        const short = buildRunShareCard(ended((r) => ({ ...r, stats: { ...r.stats, highestLevel: 38 }, runEndReason: 'miss_budget' })));
        expect(short.wardenFell).toBe(false);
        expect(short.floorLine).toBe('Floor 38 of 40');
    });

    it('reads sixty floors for a run under rules before the shorter Descent', () => {
        const run = ended((r) => ({ ...r, stats: { ...r.stats, highestLevel: 30 } }));
        const old = buildRunShareCard({ ...run, runRulesVersion: 80, lastRunSummary: { ...run.lastRunSummary!, runRulesVersion: 80 } });
        expect(old.descentLength).toBe(60);
        expect(old.floorLine).toBe('Floor 30 of 60');
    });

    it('names the relics held, the realm, the Depth and the best combo rung', () => {
        const card = buildRunShareCard(
            ended((r) => ({
                ...r,
                relics: ['deep_pockets', 'tallow_candle', 'deep_pockets'],
                realmId: 'ember',
                depth: 3,
                bestChainThisRun: 14,
                peakChainTierThisRun: 'fever'
            }))
        );
        expect(card.relics).toEqual(['Deep Pockets', 'Tallow Candle']);
        expect(card.realm).toBe('The Cinder Deep');
        expect(card.accent).toBe('#ff8a3d');
        expect(card.depth).toBe(3);
        expect(card.comboTier).toBe('Fever');
        expect(card.bestChain).toBe(14);
        expect(card.seedKey).toMatch(/:d3$/u);
    });

    it('leaves the empty parts empty rather than inventing them', () => {
        const card = buildRunShareCard(ended((r) => ({ ...r, relics: [], realmId: null, peakChainTierThisRun: 'none', peakChainTierThisFloor: 'none' })));
        expect(card.relics).toEqual([]);
        expect(card.realm).toBeNull();
        expect(card.accent).toBeNull();
        expect(card.comboTier).toBeNull();
        expect(card.depth).toBe(0);
    });

    it('wears the TEST tag on a test-pace run, and says it has no seed to hand over', () => {
        const card = buildRunShareCard(ended((r) => ({ ...r, descentPace: 'fast' })));
        expect(card.testPace).toBe(true);
        expect(card.tags).toEqual(['TEST']);
        expect(card.seedKey).toBeNull();
        expect(card.seedLine).toBe('This run cannot be reproduced from a seed.');
    });

    it('says an assisted run is off the record, from the flag the global record reads', () => {
        const card = buildRunShareCard(ended((r) => ({ ...r, assisted: true, descentPace: 'fast' })));
        expect(card.assisted).toBe(true);
        expect(card.tags).toEqual(['TEST', runShareCardLabels.assisted]);
    });

    it('names the mode the run was played in', () => {
        expect(buildRunShareCard(ended((r) => ({ ...r, practiceMode: true }))).modeLabel).toBe('Practice');
        expect(buildRunShareCard(ended()).modeLabel).toBe('Classic Dungeon');
    });

    it('saves under a plain file name with the floor and the seed', () => {
        const card = buildRunShareCard(ended((r) => ({ ...r, stats: { ...r.stats, highestLevel: 9 } })));
        expect(runShareCardFileName(card, 4242)).toBe('memory-dungeon-floor-9-4242.png');
    });
});
