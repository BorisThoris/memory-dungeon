/**
 * The packaged smoke test's seam (SR-D2, `scripts/qa-steam-smoke.mjs`, `docs/qa/steam-package-smoke.md`).
 *
 * The board's grid hooks (`window.__e2eGetTileIdAtGrid1` and friends in `TileBoard.tsx`) exist only in
 * a dev build, so nothing could play a floor of the build that ships. The smoke test starts the packaged
 * exe with `MEMORY_DUNGEON_AUTOMATION=1`; the preload then puts one flag on the window and the board
 * registers the same hooks it registers in dev. Nothing else changes: no fixtures, no run shortcuts,
 * the menu and the floor-clear are the real UI. Without the variable the release build has no hooks.
 */
export const AUTOMATION_ENV = 'MEMORY_DUNGEON_AUTOMATION';
export const AUTOMATION_GLOBAL = '__memoryDungeonAutomation';

/** The environment the main process hands its renderer asks for the seam. */
export const automationRequested = (env: Record<string, string | undefined>): boolean => env[AUTOMATION_ENV] === '1';

/** The preload opened the seam on this window. */
export const isAutomationSeamOpen = (win: object | undefined): boolean =>
    win !== undefined && (win as Record<string, unknown>)[AUTOMATION_GLOBAL] === true;
