#!/usr/bin/env node
/**
 * The Steam release in one command (SR-A5, `docs/product/STEAM_RELEASE_PLAN_2026-11-27.md`;
 * the pattern VoiceDrift ships with, `E:\Repos\voxshift\scripts\steam-depot.cjs`). Run on Windows:
 *
 *   yarn steam            1. writes THIRD_PARTY_NOTICES.md, builds the renderer and the main process,
 *                            packages the electron-builder `dir` target (release/win-unpacked)
 *                         2. checks the folder: the exe, app.asar with the game in it, steam_api64.dll,
 *                            the licence notices, and none of the web-only media (trailers, artwork,
 *                            wip-assets) inside the bundle
 *                         3. stages it as SteamPipe content with `app_build.vdf` and `depot_build.vdf`
 *                            under D:\agent-work\memory-dungeon\steam-stage\<full|demo>\
 *   yarn steam:upload     uploads what is staged with steamcmd. Nothing is uploaded without it, and
 *                         steamcmd asks for the password and Steam Guard code itself (the owner's login).
 *
 * Flags: --demo (the demo flavour, its own Steam app and depot), --no-build (check and stage the last
 * build again), --upload.
 *
 * Settings (environment):
 *   STEAM_APP_ID, STEAM_DEPOT_ID             the full game's app and Windows depot (Steamworks > App Admin)
 *   STEAM_DEMO_APP_ID, STEAM_DEMO_DEPOT_ID   the demo's (with --demo)
 *   STEAM_USER                               the Steamworks build account, for --upload
 *   STEAMCMD                                 steamcmd.exe (Steamworks SDK, tools\ContentBuilder\builder\)
 *   STEAM_SET_LIVE                           optional beta branch to set the build live on after upload;
 *                                            never `default` (see docs/product/STEAM_ROLLBACK.md)
 *   MEMORY_DUNGEON_STEAM_DIR                 another staging folder
 * Without ids the build scripts carry placeholders (SET_STEAM_APP_ID / SET_STEAM_DEPOT_ID) and the
 * upload refuses. `steam_appid.txt` is never staged: Steam supplies the id to a game it starts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PLACEHOLDER_APP_ID = 'SET_STEAM_APP_ID';
export const PLACEHOLDER_DEPOT_ID = 'SET_STEAM_DEPOT_ID';

/** Paths the staged depot must hold (inside the app folder). */
export const REQUIRED_FILES = (productName) => [
    `${productName}.exe`,
    'resources/app.asar',
    'steam_api64.dll',
    'THIRD_PARTY_NOTICES.md',
    'LICENSE.electron.txt',
    'LICENSES.chromium.html'
];
/** Entries app.asar must hold. */
export const REQUIRED_IN_ASAR = ['package.json', 'dist/index.html', 'dist-electron/main/index.js', 'dist-electron/preload/index.js'];
/** Web-only media that must stay out of the desktop bundle (SR-A8). */
export const FORBIDDEN_IN_ASAR = ['dist/trailers', 'dist/wip-assets', 'dist/artwork'];
/** Never staged into the depot. */
export const NEVER_STAGED = ['steam_appid.txt'];

const quote = (s) => String(s).replace(/\\/gu, '\\\\').replace(/"/gu, '\\"');

/** The app build script: one depot, its own depot script beside it. */
export const buildAppVdf = ({ appId, depotId, desc, contentRoot, buildOutput, setLive }) =>
    [
        '"AppBuild"',
        '{',
        `\t"AppID" "${quote(appId || PLACEHOLDER_APP_ID)}"`,
        `\t"Desc" "${quote(desc)}"`,
        `\t"ContentRoot" "${quote(contentRoot)}"`,
        `\t"BuildOutput" "${quote(buildOutput)}"`,
        setLive ? `\t"SetLive" "${quote(setLive)}"` : null,
        '\t"Depots"',
        '\t{',
        `\t\t"${quote(depotId || PLACEHOLDER_DEPOT_ID)}" "depot_build.vdf"`,
        '\t}',
        '}',
        ''
    ]
        .filter((line) => line !== null)
        .join('\r\n');

/** The depot build script: the whole content folder, minus debug symbols and the dev app id file. */
export const buildDepotVdf = ({ depotId }) =>
    [
        '"DepotBuild"',
        '{',
        `\t"DepotID" "${quote(depotId || PLACEHOLDER_DEPOT_ID)}"`,
        '\t"FileMapping"',
        '\t{',
        '\t\t"LocalPath" "*"',
        '\t\t"DepotPath" "."',
        '\t\t"recursive" "1"',
        '\t}',
        '\t"FileExclusion" "*.pdb"',
        ...NEVER_STAGED.map((name) => `\t"FileExclusion" "${name}"`),
        '}',
        ''
    ].join('\r\n');

/** The file list of an asar archive, read from its header (no dependency on @electron/asar). */
export const listAsar = (asarPath) => {
    const fd = fs.openSync(asarPath, 'r');
    try {
        const head = Buffer.alloc(16);
        fs.readSync(fd, head, 0, 16, 0);
        const jsonLength = head.readUInt32LE(12);
        const json = Buffer.alloc(jsonLength);
        fs.readSync(fd, json, 0, jsonLength, 16);
        const header = JSON.parse(json.toString('utf8'));
        const out = [];
        const walk = (node, prefix) => {
            for (const [name, child] of Object.entries(node.files ?? {})) {
                const rel = prefix ? `${prefix}/${name}` : name;
                out.push(rel);
                if (child.files) walk(child, rel);
            }
        };
        walk(header, '');
        return out;
    } finally {
        fs.closeSync(fd);
    }
};

/** Everything wrong with an unpacked build, as plain sentences; empty when it is fit to stage. */
export const checkUnpacked = (unpacked, productName) => {
    if (!fs.existsSync(unpacked)) return [`no build at ${unpacked} (run without --no-build)`];
    const problems = REQUIRED_FILES(productName)
        .filter((f) => !fs.existsSync(path.join(unpacked, f)))
        .map((f) => `missing ${f}`);
    const asarPath = path.join(unpacked, 'resources', 'app.asar');
    if (fs.existsSync(asarPath)) {
        const entries = new Set(listAsar(asarPath));
        for (const f of REQUIRED_IN_ASAR) if (!entries.has(f)) problems.push(`app.asar is missing ${f}`);
        for (const f of FORBIDDEN_IN_ASAR) if (entries.has(f)) problems.push(`app.asar ships web-only ${f}`);
    }
    return problems;
};

const fail = (msg) => {
    console.error(`steam: ${msg}`);
    process.exit(1);
};

const run = (command, args, env) => {
    const r = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit', shell: command === 'yarn' && process.platform === 'win32', env: { ...process.env, ...env } });
    if (r.status !== 0) fail(`${command} ${args.join(' ')} failed`);
};

const main = () => {
    const argv = new Set(process.argv.slice(2));
    const demo = argv.has('--demo');
    const flavour = demo ? 'demo' : 'full';
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const productName = pkg.build.productName;
    const work = path.join(process.env.MEMORY_DUNGEON_STEAM_DIR || 'D:/agent-work/memory-dungeon/steam-stage', flavour);
    const contentDir = path.join(work, 'content');
    const scriptsDir = path.join(work, 'scripts');
    const outputDir = path.join(work, 'output');
    const appVdfPath = path.join(scriptsDir, 'app_build.vdf');
    const unpacked = path.join(ROOT, pkg.build.directories.output, 'win-unpacked');
    const appId = ((demo ? process.env.STEAM_DEMO_APP_ID : process.env.STEAM_APP_ID) ?? '').trim();
    const depotId = ((demo ? process.env.STEAM_DEMO_DEPOT_ID : process.env.STEAM_DEPOT_ID) ?? '').trim();
    const setLive = (process.env.STEAM_SET_LIVE ?? '').trim();
    // The demo is its own app (O4): one id for both would post the demo's runs to the full game's boards.
    const fullId = (process.env.STEAM_APP_ID ?? '').trim();
    const demoId = (process.env.STEAM_DEMO_APP_ID ?? '').trim();
    if (fullId !== '' && fullId === demoId) fail(`STEAM_APP_ID and STEAM_DEMO_APP_ID are both ${fullId}: the demo must be its own Steam app`);
    if (setLive.toLowerCase() === 'default') fail('STEAM_SET_LIVE=default is refused: set a beta branch live, smoke-test it, then promote it in Steamworks');

    if (argv.has('--upload')) {
        if (!/^\d+$/u.test(appId) || !/^\d+$/u.test(depotId))
            fail(`set ${demo ? 'STEAM_DEMO_APP_ID and STEAM_DEMO_DEPOT_ID' : 'STEAM_APP_ID and STEAM_DEPOT_ID'} (numbers, Steamworks > App Admin) before uploading`);
        if (!process.env.STEAM_USER) fail('set STEAM_USER to the Steamworks build account');
        const steamcmd = process.env.STEAMCMD;
        if (!steamcmd || !fs.existsSync(steamcmd)) fail('set STEAMCMD to steamcmd.exe (Steamworks SDK, tools\\ContentBuilder\\builder\\steamcmd.exe)');
        if (!fs.existsSync(appVdfPath)) fail('nothing staged yet: run yarn steam first');
        if (!fs.readFileSync(appVdfPath, 'utf8').includes(`"AppID" "${appId}"`)) fail('the staged build script is for another app id; stage again');
        const r = spawnSync(steamcmd, ['+login', process.env.STEAM_USER, '+run_app_build', appVdfPath, '+quit'], { stdio: 'inherit' });
        if (r.status !== 0) fail(`steamcmd exited with ${r.status}; its logs are in ${outputDir}`);
        console.log('steam: uploaded. Note the build id, set it live on a beta branch, smoke-test, then promote (docs/product/STEAM_ROLLBACK.md).');
        return;
    }

    if (!argv.has('--no-build')) {
        const flavourEnv = demo ? { MEMORY_DUNGEON_BUILD_FLAVOUR: 'demo', VITE_BUILD_FLAVOUR: 'demo' } : {};
        run(process.execPath, [path.join('scripts', 'third-party-notices.mjs')]);
        if (appId) run(process.execPath, [path.join('scripts', 'write-steam-appid.mjs')], { ...flavourEnv, STEAM_APP_ID: appId });
        // tsup bakes STEAM_APP_ID into the main process (SR-A1/A3): the demo must carry its own id, not the full game's.
        run('yarn', ['build'], { ...flavourEnv, STEAM_APP_ID: appId });
        run('yarn', ['electron-builder', '--dir', '--win', '--x64'], flavourEnv);
    }

    const problems = checkUnpacked(unpacked, productName);
    if (problems.length) fail(`the build is not fit to stage:\n  ${problems.join('\n  ')}`);

    fs.rmSync(contentDir, { recursive: true, force: true });
    fs.mkdirSync(scriptsDir, { recursive: true });
    fs.mkdirSync(outputDir, { recursive: true });
    fs.cpSync(unpacked, contentDir, { recursive: true });
    for (const name of NEVER_STAGED) fs.rmSync(path.join(contentDir, name), { force: true });

    const rel = (p) => `${path.relative(scriptsDir, p).replace(/\//gu, '\\')}\\`;
    const desc = `${productName} ${demo ? 'Demo ' : ''}${pkg.version}`;
    fs.writeFileSync(appVdfPath, buildAppVdf({ appId, depotId, desc, contentRoot: rel(contentDir), buildOutput: rel(outputDir), setLive }));
    fs.writeFileSync(path.join(scriptsDir, 'depot_build.vdf'), buildDepotVdf({ depotId }));

    let files = 0;
    let bytes = 0;
    const walk = (dir) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, e.name);
            if (e.isDirectory()) walk(p);
            else {
                files += 1;
                bytes += fs.statSync(p).size;
            }
        }
    };
    walk(contentDir);
    console.log(`steam: ${desc} staged: ${files} files, ${(bytes / 1048576).toFixed(0)} MB in ${contentDir}`);
    console.log(`steam: build scripts in ${scriptsDir}`);
    console.log(`steam: launch option to set in Steamworks (Installation > General): Executable "${productName}.exe", OS Windows`);
    if (!appId || !depotId)
        console.log(`steam: ${demo ? 'STEAM_DEMO_APP_ID / STEAM_DEMO_DEPOT_ID' : 'STEAM_APP_ID / STEAM_DEPOT_ID'} are not set: the build scripts carry placeholders and yarn steam:upload refuses`);
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
