#!/usr/bin/env node
/**
 * The native game as a folder ready for a Steam depot (PLAN.md 2.7): the binary, assets/, Steam's library and the
 * licence notices. It uploads nothing.
 *
 *   node rust/package.mjs [linux|windows] [--out=<folder>] [--no-build]
 *
 * The folder is <out>/<linux|windows>/Memory Dungeon (default out: rust/target/package). Environment:
 *   STEAM_APP_ID      baked into the binary, which then starts itself through Steam. Without it the game still talks to
 *                     Steam when Steam starts it. 480, Valve's test app, is refused.
 *   ASSETS            a baked md-app/web/assets to ship instead of this checkout's
 *   JOBS              cargo -j (default 2)
 *   CARGO_TARGET_DIR  default rust/target/package-build
 *
 * Windows is cross-built with mingw (`x86_64-w64-mingw32-gcc`, target x86_64-pc-windows-gnu).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectCrates, renderNotices } from './third-party-notices.mjs';

const RUST = path.dirname(fileURLToPath(import.meta.url));
const FEATURES = 'steam,packaged,device';
const PLATFORMS = {
    linux: { triple: 'x86_64-unknown-linux-gnu', built: 'md-app', binary: 'memory-dungeon', steam: 'linux64/libsteam_api.so' },
    windows: { triple: 'x86_64-pc-windows-gnu', built: 'md-app.exe', binary: 'Memory Dungeon.exe', steam: 'win64/steam_api64.dll' }
};
/** What ships of assets/; a test's own files (`hall/`) stay behind. The sounds are copied from the repo. */
const ASSET_NAMES = ['cards-atlas.png', 'card-marks.pack', 'ui-art.png', 'ui-fonts.bin', 'rooms.pack', 'locales', 'noto-sans-sc.otf'];

const fail = (message) => {
    console.error(`package: ${message}`);
    process.exit(1);
};
const run = (command, args, env = {}) => {
    const done = spawnSync(command, args, { cwd: RUST, stdio: 'inherit', env: { ...process.env, ...env } });
    if (done.status !== 0) fail(`${command} ${args.join(' ')} failed`);
};

const args = process.argv.slice(2);
const name = args.find((arg) => !arg.startsWith('--')) ?? 'linux';
const platform = PLATFORMS[name] ?? fail(`no platform ${name}; linux or windows`);
const out = path.resolve(args.find((arg) => arg.startsWith('--out='))?.slice(6) ?? path.join(RUST, 'target/package'));
const folder = path.join(out, name, 'Memory Dungeon');
const target = path.resolve(process.env.CARGO_TARGET_DIR ?? path.join(RUST, 'target/package-build'));
const appId = (process.env.STEAM_APP_ID ?? '').trim();
if (appId && !(/^\d+$/u.test(appId) && Number(appId) > 0 && Number(appId) <= 0xffffffff)) fail(`STEAM_APP_ID must be a positive decimal uint32 value (got "${appId}")`);
if (appId === '480') fail("STEAM_APP_ID=480 is Valve's test app and must not ship");

const assets = path.resolve(process.env.ASSETS ?? path.join(RUST, 'md-app/web/assets'));
if (!process.env.ASSETS) run('bash', [path.join(RUST, 'md-app/web/build.sh')], { ASSETS_ONLY: '1' });
const missing = ASSET_NAMES.filter((file) => !fs.existsSync(path.join(assets, file)));
if (missing.length) fail(`${assets} lacks ${missing.join(', ')}`);

// Before the build: a crate whose licence is not free stops it.
const crates = collectCrates(platform.triple, FEATURES);
const notices = renderNotices(crates);

if (!args.includes('--no-build'))
    run('nice', ['cargo', 'build', '--release', '--locked', '-j', process.env.JOBS ?? '2', '-p', 'md-app', '--features', FEATURES, '--target', platform.triple], {
        CARGO_TARGET_DIR: target,
        CARGO_PROFILE_RELEASE_STRIP: 'symbols',
        // The builder's home folder does not go out in panic messages.
        RUSTFLAGS: `${process.env.RUSTFLAGS ?? ''} --remap-path-prefix=${os.homedir()}=/build`.trim(),
        STEAM_APP_ID: appId
    });

const steamSys = path.dirname(crates.find((crate) => crate.name === 'steamworks-sys').manifest_path);
fs.rmSync(folder, { recursive: true, force: true });
fs.mkdirSync(folder, { recursive: true });
const binary = path.join(folder, platform.binary);
fs.copyFileSync(path.join(target, platform.triple, 'release', platform.built), binary);
fs.chmodSync(binary, 0o755);
fs.copyFileSync(path.join(steamSys, 'lib/steam/redistributable_bin', platform.steam), path.join(folder, path.basename(platform.steam)));
for (const file of ASSET_NAMES) fs.cpSync(path.join(assets, file), path.join(folder, 'assets', file), { recursive: true });
run('bash', [path.join(RUST, 'md-app/web/copy-sounds.sh'), path.join(folder, 'assets/audio')]);
fs.writeFileSync(path.join(folder, 'THIRD_PARTY_NOTICES.md'), notices);

if (fs.readFileSync(binary).includes(os.homedir())) console.warn(`package: the binary names ${os.homedir()}`);
if (name === 'linux') {
    const objdump = execFileSync('objdump', ['-p', binary], { encoding: 'utf8' });
    if (!/R(UN)?PATH\s+\$ORIGIN/u.test(objdump)) fail("the binary would not find Steam's library beside it (no $ORIGIN rpath)");
    const glibc = [...objdump.matchAll(/GLIBC_(\d+)\.(\d+)/gu)].map(([, major, minor]) => [Number(major), Number(minor)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).at(-1);
    console.log(`package: needs glibc ${glibc?.join('.')} or newer`);
}

const files = fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
const bytes = files.reduce((sum, entry) => sum + fs.statSync(path.join(entry.parentPath, entry.name)).size, 0);
console.log(`package: ${files.length} files, ${(bytes / 1e6).toFixed(1)} MB in ${folder}`);
console.log(appId ? `package: app id ${appId} baked in` : 'package: no STEAM_APP_ID: the game does not start itself through Steam');
