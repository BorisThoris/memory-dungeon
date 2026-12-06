import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The Steam packaging contract (SR-A5, SR-A8, SR-E1 in `docs/product/STEAM_RELEASE_PLAN_2026-11-27.md`):
 * `yarn steam` stages a depot with SteamPipe scripts, the desktop bundle leaves the web-only media out,
 * and the build ships `THIRD_PARTY_NOTICES.md` naming everything it is made from.
 */
type SteamDepotModule = {
    buildAppVdf: (o: { appId: string; depotId: string; desc: string; contentRoot: string; buildOutput: string; setLive?: string }) => string;
    buildDepotVdf: (o: { depotId: string }) => string;
    FORBIDDEN_IN_ASAR: readonly string[];
    NEVER_STAGED: readonly string[];
    PLACEHOLDER_APP_ID: string;
    PLACEHOLDER_DEPOT_ID: string;
};

const loadSteamDepot = async (): Promise<SteamDepotModule> =>
    // @ts-expect-error scripts are runtime ESM modules without generated TypeScript declarations.
    (await import('../../scripts/steam-depot.mjs')) as SteamDepotModule;

const root = path.resolve(__dirname, '../..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
    dependencies: Record<string, string>;
    build: { files: string[]; extraFiles: { from: string; to: string }[] };
};
const notices = fs.readFileSync(path.join(root, 'THIRD_PARTY_NOTICES.md'), 'utf8');

describe('steam depot script', () => {
    it('writes placeholder ids the owner fills in, and the depot script beside the app script', async () => {
        const { buildAppVdf, buildDepotVdf, PLACEHOLDER_APP_ID, PLACEHOLDER_DEPOT_ID } = await loadSteamDepot();
        const app = buildAppVdf({ appId: '', depotId: '', desc: 'Memory Dungeon 1.0.0', contentRoot: '..\\content\\', buildOutput: '..\\output\\' });
        expect(app).toContain(`"AppID" "${PLACEHOLDER_APP_ID}"`);
        expect(app).toContain(`"${PLACEHOLDER_DEPOT_ID}" "depot_build.vdf"`);
        expect(app).toContain('"ContentRoot" "..\\\\content\\\\"');
        expect(app).not.toContain('SetLive');
        expect(buildDepotVdf({ depotId: '' })).toContain(`"DepotID" "${PLACEHOLDER_DEPOT_ID}"`);
        const real = buildAppVdf({ appId: '123', depotId: '124', desc: 'x', contentRoot: 'c', buildOutput: 'o', setLive: 'beta' });
        expect(real).toContain('"AppID" "123"');
        expect(real).toContain('"124" "depot_build.vdf"');
        expect(real).toContain('"SetLive" "beta"');
    });

    it('keeps steam_appid.txt out of the depot', async () => {
        const { buildDepotVdf, NEVER_STAGED } = await loadSteamDepot();
        expect(NEVER_STAGED).toContain('steam_appid.txt');
        expect(buildDepotVdf({ depotId: '1' })).toContain('"FileExclusion" "steam_appid.txt"');
    });

    it('is wired as yarn steam and yarn steam:upload', () => {
        expect(pkg.scripts.steam).toBe('node scripts/steam-depot.mjs');
        expect(pkg.scripts['steam:upload']).toBe('node scripts/steam-depot.mjs --upload');
    });

    it('leaves the web-only media out of the desktop bundle (SR-A8)', async () => {
        const { FORBIDDEN_IN_ASAR } = await loadSteamDepot();
        for (const dir of FORBIDDEN_IN_ASAR) expect(pkg.build.files).toContain(`!${dir}/**`);
        expect(FORBIDDEN_IN_ASAR).toEqual(expect.arrayContaining(['dist/trailers', 'dist/wip-assets']));
    });
});

describe('third-party notices (SR-E1)', () => {
    it('ship next to the exe', () => {
        expect(pkg.build.extraFiles).toContainEqual({ from: 'THIRD_PARTY_NOTICES.md', to: 'THIRD_PARTY_NOTICES.md' });
    });

    it('name every runtime dependency, typeface, sound source, the music model and Electron', () => {
        for (const dep of Object.keys(pkg.dependencies)) expect(notices).toContain(`### ${dep} `);
        for (const name of ['Cinzel', 'Cormorant Garamond', 'Lora', 'Source Sans 3', 'SIL Open Font License', 'Kenney', 'CC0', 'ACE-Step 1.5', 'Copyright (c) 2026 ACEStep', 'Electron', 'LICENSES.chromium.html', 'steam_api64.dll'])
            expect(notices).toContain(name);
    });
});
