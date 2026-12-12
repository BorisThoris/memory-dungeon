/**
 * What this desktop build is, baked in when tsup bundles the main process (SR-A1).
 *
 * The flavour and the Steam app id used to be read from `process.env` at run time. A demo started
 * from Steam has neither variable set, so it ran as `full` and unlocked achievements. `tsup.config.ts`
 * now replaces the two identifiers below with string literals from {@link electronBuildDefines}, so
 * the bundle carries the answer and nothing in the player's environment can change it. Outside a
 * bundle (vitest, a bare `tsx` run) the identifiers are undeclared and the run-time environment is
 * the fallback.
 */
import { resolveBuildFlavour, type BuildFlavour } from '../shared/content-lock-state';
import { parseSteamAppId } from './steam-app-id';

declare const __MEMORY_DUNGEON_BUILD_FLAVOUR__: string | undefined;
declare const __MEMORY_DUNGEON_STEAM_APP_ID__: string | undefined;

/** The literal the bundler substituted, or `undefined` when this code runs unbundled. */
const bakedFlavour = (): string | undefined =>
    typeof __MEMORY_DUNGEON_BUILD_FLAVOUR__ === 'string' ? __MEMORY_DUNGEON_BUILD_FLAVOUR__ : undefined;

const bakedSteamAppId = (): string | undefined =>
    typeof __MEMORY_DUNGEON_STEAM_APP_ID__ === 'string' ? __MEMORY_DUNGEON_STEAM_APP_ID__ : undefined;

/** True when the bundler baked the identity in; a bundle never falls back to the environment. */
export const buildIdentityIsBaked = (): boolean => bakedFlavour() !== undefined;

export const mainBuildFlavour = (env: NodeJS.ProcessEnv = process.env): BuildFlavour => {
    const baked = bakedFlavour();
    return resolveBuildFlavour(baked !== undefined ? baked : env.MEMORY_DUNGEON_BUILD_FLAVOUR);
};

/**
 * The Steam app id this build was packaged for, or `undefined` for a build made without one (dev,
 * the web-adjacent `yarn build` with no `STEAM_APP_ID`). A bundle that baked an empty id stays
 * without one even if the player's environment sets `STEAM_APP_ID`.
 */
export const mainSteamAppId = (env: NodeJS.ProcessEnv = process.env): number | undefined => {
    if (buildIdentityIsBaked()) {
        return parseSteamAppId(bakedSteamAppId());
    }
    return parseSteamAppId(env.STEAM_APP_ID);
};

/**
 * The `define` block for tsup/esbuild. `package:win:demo` sets `MEMORY_DUNGEON_BUILD_FLAVOUR` only
 * for its app-id step and `VITE_BUILD_FLAVOUR` for the build, so both are read; a build where they
 * disagree is refused rather than guessed.
 */
export const electronBuildDefines = (env: NodeJS.ProcessEnv): Record<string, string> => {
    const main = env.MEMORY_DUNGEON_BUILD_FLAVOUR?.trim() ? resolveBuildFlavour(env.MEMORY_DUNGEON_BUILD_FLAVOUR) : undefined;
    const renderer = env.VITE_BUILD_FLAVOUR?.trim() ? resolveBuildFlavour(env.VITE_BUILD_FLAVOUR) : undefined;
    if (main !== undefined && renderer !== undefined && main !== renderer) {
        throw new Error(
            `MEMORY_DUNGEON_BUILD_FLAVOUR=${main} and VITE_BUILD_FLAVOUR=${renderer} disagree; set one flavour for the whole build.`
        );
    }
    const flavour: BuildFlavour = main ?? renderer ?? 'full';
    const rawAppId = env.STEAM_APP_ID?.trim() ?? '';
    if (rawAppId !== '' && parseSteamAppId(rawAppId) === undefined) {
        throw new Error(`STEAM_APP_ID must be a positive decimal uint32 value (got "${rawAppId}").`);
    }
    /*
     * The demo is its own Steam app (O4): its achievements, stats and boards must never reach the full game's. Where the
     * packager names the demo's id (`STEAM_DEMO_APP_ID`, as `yarn steam --demo` does), a demo must bake exactly that id
     * and the full game must not bake it.
     */
    const demoAppId = env.STEAM_DEMO_APP_ID?.trim() ?? '';
    if (demoAppId !== '' && rawAppId !== '') {
        if (flavour === 'demo' && rawAppId !== demoAppId) {
            throw new Error(`a demo build must carry the demo's app id: STEAM_APP_ID=${rawAppId} but STEAM_DEMO_APP_ID=${demoAppId}.`);
        }
        if (flavour === 'full' && rawAppId === demoAppId) {
            throw new Error(`the full build would carry the demo's app id (${demoAppId}); set STEAM_APP_ID to the full game's.`);
        }
    }
    return {
        __MEMORY_DUNGEON_BUILD_FLAVOUR__: JSON.stringify(flavour),
        __MEMORY_DUNGEON_STEAM_APP_ID__: JSON.stringify(rawAppId)
    };
};
