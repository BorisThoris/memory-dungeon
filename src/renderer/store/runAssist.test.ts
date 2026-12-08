import { describe, expect, it } from 'vitest';
import type { RunState } from '../../shared/contracts';
import { createNewRun } from '../../shared/game-core';
import { normalizeRunHistory } from '../../shared/run-history-log';
import { createValidatedGameOverRunSummary } from '../../shared/run-summary-rules';
import { DEFAULT_SETTINGS } from '../../shared/save-data';
import { assistSettingsOn, trackRunAssist, withRunAssist } from './runAssist';

const run = (status: RunState['status']): RunState => ({ ...createNewRun(0, { runSeed: 77 }), status });

describe('an assisted run', () => {
    it('is any run that had pair-distance hints on at some point, and stays so', () => {
        trackRunAssist(null, run('playing'), false);
        expect(withRunAssist(run('gameOver')).assisted).toBeUndefined();
        trackRunAssist(run('playing'), run('playing'), true);
        trackRunAssist(run('playing'), run('playing'), false);
        expect(withRunAssist(run('gameOver')).assisted).toBe(true);
    });

    it('starts clean on the next run, from the menu or straight after game over', () => {
        trackRunAssist(null, run('playing'), true);
        trackRunAssist(run('playing'), run('gameOver'), false);
        trackRunAssist(run('gameOver'), run('memorize'), false);
        expect(withRunAssist(run('gameOver')).assisted).toBeUndefined();
    });

    it('counts seen-card marks as an assist, off by default, beside pair-distance hints', () => {
        expect(DEFAULT_SETTINGS.seenCardMarksEnabled).toBe(false);
        expect(assistSettingsOn({ pairProximityHintsEnabled: false, seenCardMarksEnabled: false })).toBe(false);
        expect(assistSettingsOn({ pairProximityHintsEnabled: false })).toBe(false);
        expect(assistSettingsOn({ pairProximityHintsEnabled: false, seenCardMarksEnabled: true })).toBe(true);
        expect(assistSettingsOn({ pairProximityHintsEnabled: true, seenCardMarksEnabled: false })).toBe(false);
    });

    it('keeps a run with seen-card marks off the global record, through the real game-over summary', () => {
        const marksOnly = { pairProximityHintsEnabled: false, seenCardMarksEnabled: true };
        trackRunAssist(null, run('playing'), assistSettingsOn(marksOnly));
        const ended = createValidatedGameOverRunSummary(withRunAssist(run('playing')), []);
        // `GameOverScreen` offers the global record only when `!summary.assisted`.
        expect(ended.lastRunSummary?.assisted).toBe(true);

        trackRunAssist(run('gameOver'), run('playing'), false);
        const unaided = createValidatedGameOverRunSummary(withRunAssist(run('playing')), []);
        expect(unaided.lastRunSummary?.assisted).toBeUndefined();
    });

    it('keeps the label in the saved history, and nothing on older rows', () => {
        const row = { endedAtIso: '2026-11-18T00:00:00.000Z', highestLevel: 4, mode: 'Classic', shareKey: null, totalScore: 900 };
        expect(normalizeRunHistory([{ ...row, assisted: true }, row]).map((record) => record.assisted)).toEqual([true, undefined]);
    });
});
