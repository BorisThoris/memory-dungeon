#!/usr/bin/env node
/**
 * The licence notices the Rust game ships beside its binary (`rust/package.mjs` writes them into the game folder). The
 * Rust counterpart of `scripts/third-party-notices.mjs`: the same assets, then the ported code that carries a licence of
 * its own, then every crate linked into md-app, read out of `cargo metadata`, each distinct licence text once.
 *
 * A crate whose licence is not on the free list fails the build.
 *
 *   node rust/third-party-notices.mjs [target triple]    prints the file
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ASSET_NOTICES } from '../scripts/third-party-notices.mjs';

const RUST = path.dirname(fileURLToPath(import.meta.url));
const FONTS = ['cinzel', 'cormorant-garamond', 'lora', 'source-sans-3'];
const FREE = new Set(
    '0BSD Apache-2.0 BSD-2-Clause BSD-3-Clause BSL-1.0 CC0-1.0 ISC MIT MIT-0 Unicode-3.0 Unicode-DFS-2016 Unlicense Zlib'.split(' ')
);
/**
 * Crates let in by name under a licence outside the list. MPL-2.0 is free, but its files stay under it: the notice must
 * say where their source is. `triple_buffer` comes with kira, the sound engine.
 */
const NAMED = new Map([['triple_buffer', 'MPL-2.0']]);

const V8_LICENCE = `Copyright 2014, the V8 project authors. All rights reserved.
Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

    * Redistributions of source code must retain the above copyright
      notice, this list of conditions and the following disclaimer.
    * Redistributions in binary form must reproduce the above
      copyright notice, this list of conditions and the following
      disclaimer in the documentation and/or other materials provided
      with the distribution.
    * Neither the name of Google Inc. nor the names of its
      contributors may be used to endorse or promote products derived
      from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`;

/** Whether an SPDX expression can be met with free licences only. `MIT/Apache-2.0` is the old way to write OR. */
export const isFree = (expression) => {
    const tokens = expression.replace(/\//gu, ' OR ').replace(/[()]/gu, ' $& ').trim().split(/\s+/u);
    const one = () => {
        const token = tokens.shift();
        if (token === '(') {
            const inside = any();
            tokens.shift();
            return inside;
        }
        // An exception only adds permissions.
        if (tokens[0] === 'WITH') tokens.splice(0, 2);
        return FREE.has(token);
    };
    const all = () => {
        let free = one();
        while (tokens[0] === 'AND') free = (tokens.shift(), one()) && free;
        return free;
    };
    const any = () => {
        let free = all();
        while (tokens[0] === 'OR') free = (tokens.shift(), all()) || free;
        return free;
    };
    return any();
};

/** The crates linked into md-app for a target: normal dependencies, without procedural macros (they run at build time). */
export const collectCrates = (target, features) => {
    const args = ['metadata', '--format-version', '1', '--locked', '--filter-platform', target, '--manifest-path', path.join(RUST, 'md-app/Cargo.toml'), '--features', features];
    const metadata = JSON.parse(execFileSync('cargo', args, { encoding: 'utf8', maxBuffer: 1 << 28 }));
    const packages = new Map(metadata.packages.map((pkg) => [pkg.id, pkg]));
    const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
    const seen = new Set();
    const walk = (id) => {
        if (seen.has(id) || packages.get(id).targets.some((t) => t.kind.includes('proc-macro'))) return;
        seen.add(id);
        for (const dep of nodes.get(id).deps) if (dep.dep_kinds.some((kind) => kind.kind === null)) walk(dep.pkg);
    };
    walk(metadata.resolve.root);
    return [...seen]
        .map((id) => packages.get(id))
        .filter((pkg) => pkg.source !== null)
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.version < b.version ? -1 : 1));
};

const licenceFiles = (dir) => {
    const files = fs.readdirSync(dir, { withFileTypes: true }).filter((f) => f.isFile() && /^(licen[cs]e|copying|notice|unlicense)/iu.test(f.name));
    return files.map((f) => fs.readFileSync(path.join(dir, f.name), 'utf8').replace(/\r\n/gu, '\n').trim()).filter(Boolean);
};

const block = (text) => `\`\`\`text\n${text.replace(/```/gu, "'''")}\n\`\`\`\n`;

/** The licence quoted (`//! > `) at the head of md-audio's Web Audio port, so the notice cannot drift from the code. */
const blinkLicence = () => {
    const source = fs.readFileSync(path.join(RUST, 'md-audio/src/webaudio.rs'), 'utf8');
    const lines = source.split('\n').filter((line) => /^\/\/! >/u.test(line));
    const text = lines.map((line) => line.replace(/^\/\/! > ?/u, '')).join('\n').trim();
    if (!text.startsWith('Copyright (C)') || !text.includes('POSSIBILITY OF SUCH DAMAGE')) throw new Error('webaudio.rs no longer quotes its licence whole');
    return text;
};

const fontLicence = (name) => {
    for (let dir = RUST; dir !== path.dirname(dir); dir = path.dirname(dir)) {
        const file = path.join(dir, 'node_modules/@fontsource', name, 'LICENSE');
        if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').replace(/\r\n/gu, '\n').trim();
    }
    throw new Error(`the licence of the font ${name} is missing: run yarn install`);
};

export const renderNotices = (crates) => {
    const refused = crates.filter((crate) => !crate.license || (!isFree(crate.license) && NAMED.get(crate.name) !== crate.license));
    if (refused.length) throw new Error(`not a free licence: ${refused.map((c) => `${c.name} ${c.version} (${c.license ?? 'none declared'})`).join(', ')}`);
    const texts = new Map();
    const bare = [];
    for (const crate of crates) {
        const files = licenceFiles(path.dirname(crate.manifest_path));
        if (!files.length) bare.push(crate);
        for (const text of files) texts.set(text, [...(texts.get(text) ?? []), `${crate.name} ${crate.version}`]);
    }
    return [
        `# Third-party notices

Memory Dungeon is built on open-source software and free assets. This file keeps their notices.
It is generated by \`rust/third-party-notices.mjs\`; do not edit it by hand.
`,
        ASSET_NOTICES,
        ...FONTS.map((name) => `### ${name} (OFL-1.1)\n\n${block(fontLicence(name))}`),
        `### Noto Sans SC, cut to the game's characters (OFL-1.1)\n\n${block(fs.readFileSync(path.join(RUST, 'md-ui/fonts/OFL.txt'), 'utf8'))}`,
        `## Code ported from Chromium (BSD-3-Clause)

The sound's Web Audio nodes (\`md-audio/src/webaudio.rs\`) follow Blink's \`periodic_wave.cc\` and \`dynamics_compressor.cc\`.

${block(blinkLicence())}`,
        `## Code ported from V8 (BSD-3-Clause)

Reading dates in a save (\`md-platform/src/js_date.rs\`) follows V8's date parser.

${block(V8_LICENCE)}`,
        `## Steamworks SDK

Steam's library (\`libsteam_api.so\` or \`steam_api64.dll\`) is redistributed from the Steamworks SDK under the Steamworks
SDK Access Agreement (Valve Corporation).
`,
        `## Crates

The Rust libraries in the game, with the licence each declares.

${crates.map((crate) => `- ${crate.name} ${crate.version}: ${crate.license}${NAMED.has(crate.name) ? `, used unchanged; its source is at https://crates.io/crates/${crate.name}/${crate.version}` : ''}`).join('\n')}
`,
        `### Crates whose package holds no licence file

${bare.map((crate) => `- ${crate.name} ${crate.version}: ${crate.license}${crate.authors.length ? `, by ${crate.authors.join(', ').replace(/ <[^>]*>/gu, '')}` : ''}${crate.repository ? `, ${crate.repository}` : ''}`).join('\n')}
`,
        `## The crates' licence texts\n`,
        ...[...texts].map(([text, names]) => `### ${names.join(', ')}\n\n${block(text)}`)
    ].join('\n');
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href)
    process.stdout.write(renderNotices(collectCrates(process.argv[2] ?? 'x86_64-unknown-linux-gnu', 'steam,packaged,device')));
