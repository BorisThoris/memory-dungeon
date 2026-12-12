import { readFileSync } from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { electronBuildDefines, mainBuildFlavour, mainSteamAppId } from './build-identity';

const repoRoot = path.resolve(__dirname, '../..');

/**
 * Bundles build-identity.ts the way tsup bundles the main process, with the defines a build
 * environment produces, and loads the result as a CommonJS module.
 */
const bundleWith = (buildEnv: NodeJS.ProcessEnv) => {
    const result = buildSync({
        entryPoints: [path.join(repoRoot, 'src/main/build-identity.ts')],
        bundle: true,
        write: false,
        format: 'cjs',
        platform: 'node',
        target: 'node20',
        define: electronBuildDefines(buildEnv)
    });
    const module = { exports: {} as typeof import('./build-identity') };
    new Function('module', 'exports', 'require', result.outputFiles[0]!.text)(module, module.exports, require);
    return module.exports;
};

describe('the build flavour is baked in at build time (SR-A1)', () => {
    it('a demo bundle reports demo even when the player environment says full', () => {
        // package:win:demo sets only VITE_BUILD_FLAVOUR for its build step.
        const bundled = bundleWith({ VITE_BUILD_FLAVOUR: 'demo', STEAM_APP_ID: '2345678' });
        expect(bundled.buildIdentityIsBaked()).toBe(true);
        expect(bundled.mainBuildFlavour({ MEMORY_DUNGEON_BUILD_FLAVOUR: 'full' })).toBe('demo');
        expect(bundled.mainBuildFlavour({})).toBe('demo');
        expect(bundled.mainSteamAppId({ STEAM_APP_ID: '480' })).toBe(2345678);
    });

    it('a full bundle stays full when the environment says demo, and carries no app id it was not built with', () => {
        const bundled = bundleWith({});
        expect(bundled.mainBuildFlavour({ MEMORY_DUNGEON_BUILD_FLAVOUR: 'demo' })).toBe('full');
        expect(bundled.mainSteamAppId({ STEAM_APP_ID: '1234567' })).toBeUndefined();
    });

    it('refuses a build whose two flavour variables disagree', () => {
        expect(() => electronBuildDefines({ MEMORY_DUNGEON_BUILD_FLAVOUR: 'demo', VITE_BUILD_FLAVOUR: 'full' })).toThrow(/disagree/);
        expect(electronBuildDefines({ MEMORY_DUNGEON_BUILD_FLAVOUR: 'demo' }).__MEMORY_DUNGEON_BUILD_FLAVOUR__).toBe('"demo"');
    });

    it('keeps the demo on its own app id (O4)', () => {
        expect(() => electronBuildDefines({ VITE_BUILD_FLAVOUR: 'demo', STEAM_APP_ID: '1111111', STEAM_DEMO_APP_ID: '2222222' })).toThrow(/demo's app id/);
        expect(() => electronBuildDefines({ STEAM_APP_ID: '2222222', STEAM_DEMO_APP_ID: '2222222' })).toThrow(/demo's app id/);
        expect(electronBuildDefines({ VITE_BUILD_FLAVOUR: 'demo', STEAM_APP_ID: '2222222', STEAM_DEMO_APP_ID: '2222222' }).__MEMORY_DUNGEON_STEAM_APP_ID__).toBe('"2222222"');
        expect(electronBuildDefines({ STEAM_APP_ID: '1111111', STEAM_DEMO_APP_ID: '2222222' }).__MEMORY_DUNGEON_STEAM_APP_ID__).toBe('"1111111"');
    });

        it('refuses a malformed STEAM_APP_ID at build time', () => {
        expect(() => electronBuildDefines({ STEAM_APP_ID: '480garbage' })).toThrow(/STEAM_APP_ID/);
    });

    it('falls back to the environment only when run unbundled (tests, tsx)', () => {
        expect(mainBuildFlavour({ MEMORY_DUNGEON_BUILD_FLAVOUR: 'demo' })).toBe('demo');
        expect(mainBuildFlavour({})).toBe('full');
        expect(mainSteamAppId({ STEAM_APP_ID: '1234567' })).toBe(1234567);
    });

    it('tsup bundles the main process with these defines', () => {
        const config = readFileSync(path.join(repoRoot, 'tsup.config.ts'), 'utf8');
        expect(config).toMatch(/define:\s*electronBuildDefines\(process\.env\)/);
    });
});

describe('steam_appid.txt stays out of the depot (SR-A3)', () => {
    it('is not copied beside the exe, where it would make restartAppIfNecessary always answer false', () => {
        const pkg = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as {
            build: { extraFiles?: Array<{ from: string }>; files?: string[] };
        };
        const shipped = [...(pkg.build.extraFiles ?? []).map((entry) => entry.from), ...(pkg.build.files ?? [])];
        expect(shipped.some((entry) => entry.includes('steam_appid'))).toBe(false);
    });
});
