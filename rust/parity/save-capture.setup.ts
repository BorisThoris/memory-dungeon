/**
 * Vitest setup for the save corpus (`save-capture.vitest.config.mts`): wraps the save boundary's exports so every
 * value a TS test hands them is written down, as JSON text, to `$SAVE_CAPTURE_DIR/<pid>.jsonl`. The tests run as
 * they always do; the recorder (`record-saves.ts`) replays what was captured. Nothing in src/ is changed.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, vi } from 'vitest';

const dir = process.env.SAVE_CAPTURE_DIR;
if (!dir) throw new Error('SAVE_CAPTURE_DIR is not set');
mkdirSync(dir, { recursive: true });
const file = join(dir, `${process.pid}-${Math.random().toString(36).slice(2, 8)}.jsonl`);

const capture = (fn: string, input: unknown): void => {
    let text: string | undefined;
    try {
        text = JSON.stringify(input);
    } catch {
        text = undefined; // a cycle or a BigInt: not a save a file could hold
    }
    const test = expect.getState().currentTestName ?? '';
    const testPath = expect.getState().testPath ?? '';
    appendFileSync(file, `${JSON.stringify({ fn, test, testPath, text: text ?? null })}\n`);
};

vi.mock(import('../../src/shared/save-data'), async (importOriginal) => {
    const actual = await importOriginal();
    const wrap = <F extends (input: never, ...rest: never[]) => unknown>(name: string, fn: F): F =>
        ((input: never, ...rest: never[]) => {
            capture(name, input);
            return fn(input, ...rest);
        }) as F;
    return {
        ...actual,
        normalizeUnknownSaveData: wrap('normalizeUnknownSaveData', actual.normalizeUnknownSaveData),
        normalizeUnknownSaveDataOrThrow: wrap('normalizeUnknownSaveDataOrThrow', actual.normalizeUnknownSaveDataOrThrow),
        normalizeSaveData: wrap('normalizeSaveData', actual.normalizeSaveData),
        overlayMachineLocalSettings: wrap('overlayMachineLocalSettings', actual.overlayMachineLocalSettings),
        normalizeUnknownSettings: wrap('normalizeUnknownSettings', actual.normalizeUnknownSettings),
        normalizeUnknownSettingsOrThrow: wrap('normalizeUnknownSettingsOrThrow', actual.normalizeUnknownSettingsOrThrow),
        normalizeRunSummary: wrap('normalizeRunSummary', actual.normalizeRunSummary)
    };
});
