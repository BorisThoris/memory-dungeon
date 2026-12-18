// The itch.io browser build: the renderer with relative asset URLs, the "Beta" stamp, and a CSP
// that admits itch's embed bridge, zipped for upload. The Cloudflare and Electron builds are untouched.
//
//   yarn build:itch <absolute output dir>       e.g. /mnt/d/agent-work/memory-dungeon/2026-12-18-itch-beta
//
// Writes <dir>/html (the site), <dir>/memory-dungeon-html.zip (what itch takes) and
// <dir>/build-manifest.json (commit, files, sizes, sha256). A fresh directory each time, so an
// earlier upload's build is never overwritten. Ported from the 2026-10-11 itch publish
// (D:\agent-work\memory-dungeon\2026-10-11-itch-publish\task-tools\build-itch.mjs).
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const destination = process.argv[2];
if (!destination || !path.isAbsolute(destination)) {
    throw new Error('Give an absolute output directory (bulky output goes under D:\\agent-work\\memory-dungeon\\).');
}
const output = path.resolve(destination);
const build = path.join(output, 'html');
if (fs.existsSync(build)) throw new Error(`${build} exists; use a fresh directory so an earlier build is kept.`);
fs.mkdirSync(output, { recursive: true });

const commit = execFileSync('git', ['rev-parse', 'HEAD']).toString().trim();
const dirty = execFileSync('git', ['status', '--porcelain']).toString().trim() !== '';
const result = spawnSync(process.execPath, [path.join('node_modules', 'vite', 'bin', 'vite.js'), 'build', '--base=./'], {
    env: { ...process.env, VITE_OUT_DIR: build, VITE_RELEASE_TAG: process.env.VITE_RELEASE_TAG ?? 'beta' },
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024
});
fs.writeFileSync(path.join(output, 'build.log'), (result.stdout ?? '') + (result.stderr ?? ''));
if (result.status !== 0) throw new Error(`vite build failed; see ${path.join(output, 'build.log')}`);

// Portfolio presentation media, not the game's.
for (const name of ['artwork', 'trailers', 'wip-assets']) fs.rmSync(path.join(build, name), { recursive: true, force: true });

const manifestPath = path.join(build, 'site.webmanifest');
if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.start_url = './';
    manifest.scope = './';
    for (const icon of manifest.icons ?? []) icon.src = icon.src.replace(/^\//, './');
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}

// itch.io injects its fullscreen/embed bridge into hosted HTML: allow exactly that script and its callback.
const indexPath = path.join(build, 'index.html');
let index = fs.readFileSync(indexPath, 'utf8');
for (const [from, to] of [
    ["script-src 'self'", "script-src 'self' https://static.itch.io/htmlgame.js"],
    ["connect-src 'self'", "connect-src 'self' https://itch.io/html-callback"]
]) {
    if (!index.includes(from)) throw new Error(`index.html CSP has no "${from}" to extend`);
    index = index.replace(from, to);
}
fs.writeFileSync(indexPath, index);
if (/(?:src|href)="\/(?!\/)/.test(index)) throw new Error('index.html still has a root-relative asset URL; itch serves the game from a subpath.');

const files = [];
const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) visit(absolute);
        else files.push({ file: path.relative(build, absolute).replaceAll('\\', '/'), bytes: fs.statSync(absolute).size });
    }
};
visit(build);
const zipPath = path.join(output, 'memory-dungeon-html.zip');
fs.rmSync(zipPath, { force: true });
execFileSync('zip', ['-qr9', zipPath, '.'], { cwd: build });
const zipBytes = fs.statSync(zipPath).size;
const sha256 = createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');
const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
const entry = (index.match(/assets\/(main-[\w-]+\.js)/) ?? [])[1] ?? null;
fs.writeFileSync(
    path.join(output, 'build-manifest.json'),
    JSON.stringify({ builtAt: new Date().toISOString(), commit, dirty, releaseTag: process.env.VITE_RELEASE_TAG ?? 'beta', base: './', entry, zip: { bytes: zipBytes, sha256 }, totalBytes, files }, null, 2) + '\n'
);
console.log(`Built ${files.length} files (${Math.round(totalBytes / 1048576)} MiB, zip ${Math.round(zipBytes / 1048576)} MiB) into ${output}`);
