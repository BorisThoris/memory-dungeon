/**
 * A census test's time limit, stretched by `CENSUS_TIMEOUT_SCALE` (default 1).
 *
 * The census files (`CENSUS_TEST_FILES` in `vitest.config.mts`) play whole runs; their limits catch a
 * hung test, not a slow game. On the shared WSL runner CI sees load 50 to 75 from agents and BBeats
 * jobs, and these tests then ran out of time with nothing wrong (2026-12-06: two red runs on main,
 * each one census timeout that passed alone). CI sets the scale; a local run keeps the tight limits.
 */
export function censusTimeout(ms: number): number {
    const scale = Number(process.env.CENSUS_TIMEOUT_SCALE);
    return Number.isFinite(scale) && scale > 1 ? Math.round(ms * scale) : ms;
}
