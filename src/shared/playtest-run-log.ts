/**
 * The playtest's per-run record (ST-8 of `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`, the kit in
 * `docs/product/PLAYTEST_KIT_RESEARCH_RULES.md`): what a facilitator reads out of a tester's save after a session.
 *
 * The relic trigger log is a feed of the last twelve triggers and the run state is gone once the run ends, so a
 * recorded run's relics and their triggers by floor are written here as it ends, beside its replay-record end
 * (`replay-record.ts`), at the same instant so the report joins the two exactly. Bounded: the last
 * `PLAYTEST_RUN_LIMIT` runs, each with at most `PLAYTEST_RUN_RELIC_LIMIT` relics and `PLAYTEST_RUN_TRIGGER_LIMIT`
 * trigger rows. Nothing personal is kept: no seed, no share key, no session id.
 *
 * Kept light on purpose (contracts only): `save-data.ts` reads a stored list back through `normalizePlaytestRuns`.
 * The record is built from a run in `playtest-report.ts`.
 */
import type { PlaytestRunRecordPersisted } from './contracts';

/*
 * Every player's save carries this, not only a tester's, so it is held small: a trigger row is about 60 bytes of
 * JSON, and 12 runs of 240 rows (60 floors x 4 relics, one row per relic per floor) is about 170 KB at worst
 * (30 runs of 400 was 720 KB). A 45-minute playtest session finishes a handful of runs.
 */
export const PLAYTEST_RUN_LIMIT = 12;
export const PLAYTEST_RUN_RELIC_LIMIT = 24;
export const PLAYTEST_RUN_TRIGGER_LIMIT = 240;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const count = (value: unknown): number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

/** An id as stored: short lower-case words, so a damaged or hostile save cannot put prose into the report. */
const storedId = (value: unknown, max = 40): string | null =>
    typeof value === 'string' && value.length > 0 && value.length <= max && /^[a-z0-9_]+$/u.test(value) ? value : null;

const RARITIES = new Set(['common', 'uncommon', 'rare']);

/** One stored run read back, or null when it is not one this build can read. */
export const normalizePlaytestRunRecord = (input: unknown): PlaytestRunRecordPersisted | null => {
    if (!isRecord(input)) return null;
    const endedAtMs = input.endedAtMs;
    if (typeof endedAtMs !== 'number' || !Number.isFinite(endedAtMs) || endedAtMs < 0) return null;
    const relics = (Array.isArray(input.relics) ? input.relics : [])
        .map((entry) => {
            if (!isRecord(entry)) return null;
            const id = storedId(entry.id);
            if (id === null) return null;
            const rarity = typeof entry.rarity === 'string' && RARITIES.has(entry.rarity) ? entry.rarity : 'common';
            return { id, rarity };
        })
        .filter((entry): entry is { id: string; rarity: string } => entry !== null)
        .slice(0, PLAYTEST_RUN_RELIC_LIMIT);
    const triggers = (Array.isArray(input.triggers) ? input.triggers : [])
        .map((entry) => {
            if (!isRecord(entry)) return null;
            const id = storedId(entry.id);
            const times = count(entry.times);
            if (id === null || times === 0) return null;
            return { floor: count(entry.floor), id, times, amount: count(entry.amount) };
        })
        .filter((entry): entry is { floor: number; id: string; times: number; amount: number } => entry !== null)
        .slice(0, PLAYTEST_RUN_TRIGGER_LIMIT);
    return {
        endedAtMs,
        rulesVersion: count(input.rulesVersion),
        floorsReached: count(input.floorsReached),
        endReason: storedId(input.endReason) ?? 'unknown',
        relics,
        triggers
    };
};

/** Oldest first, junk dropped, the last `PLAYTEST_RUN_LIMIT` kept. A missing list reads as empty. */
export const normalizePlaytestRuns = (input: unknown): PlaytestRunRecordPersisted[] =>
    (Array.isArray(input) ? input : [])
        .map(normalizePlaytestRunRecord)
        .filter((entry): entry is PlaytestRunRecordPersisted => entry !== null)
        .slice(-PLAYTEST_RUN_LIMIT);

/** The list with one more run at the end; the oldest falls off past the cap. */
export const appendPlaytestRun = (input: unknown, record: PlaytestRunRecordPersisted): PlaytestRunRecordPersisted[] =>
    normalizePlaytestRuns([...normalizePlaytestRuns(input), record]);
