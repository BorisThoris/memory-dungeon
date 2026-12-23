/**
 * Writes the dock's icons as SVG files, drawn by the TypeScript game's own components (`RUN_SHELL_GLYPHS`), in white, for
 * `bake-ui` to paint into the UI art sheet. Usage: tsx rust/md-ui/bake-glyphs.mts <out dir>
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const out = process.argv[2]!;
mkdirSync(out, { recursive: true });
const { outputFiles } = await build({
    stdin: {
        contents: `import { renderToStaticMarkup } from 'react-dom/server'; import { RUN_SHELL_GLYPHS } from './src/renderer/components/runShellGlyphs';
            export const glyphs = Object.entries(RUN_SHELL_GLYPHS).map(([id, glyph]) => [id, renderToStaticMarkup(glyph)]);`,
        resolveDir: process.cwd(), loader: 'tsx'
    },
    bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic',
    loader: { '.css': 'empty', '.svg': 'dataurl', '.webp': 'empty', '.png': 'empty' }
});
const bundle = join(resolve(out), 'glyphs.cjs');
writeFileSync(bundle, outputFiles[0]!.text);
const { glyphs } = createRequire(import.meta.url)(bundle) as { glyphs: Array<[string, string]> };
rmSync(bundle);
for (const [id, markup] of glyphs) {
    const svg = markup.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" color="#fff" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"').replace(/currentColor/g, '#fff');
    writeFileSync(join(out, `${id}.svg`), svg);
}
console.log(`wrote ${glyphs.length} glyphs`);
