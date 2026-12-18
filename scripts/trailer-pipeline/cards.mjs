// Renders the trailer's on-screen lines and its end card as 1920x1080 PNGs in the game's own faces
// (Cinzel, Cormorant Garamond: the @fontsource files the game ships), so ffmpeg only has to lay them over.
//
//   node scripts/trailer-pipeline/cards.mjs <outDir>
//
// Lines come from lines.json: { id, text, kind: 'line' | 'title' }. A line sits in the lower third over a soft
// shade; the end card is the key-art particles, the logo and "Wishlist on Steam".
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const out = process.argv[2];
if (!out) throw new Error('usage: cards.mjs <outDir>');
fs.mkdirSync(out, { recursive: true });
const font = (pkg, file) => 'data:font/woff2;base64,' + fs.readFileSync(path.join(root, 'node_modules/@fontsource', pkg, 'files', file)).toString('base64');
const img = (rel) => 'data:image/png;base64,' + fs.readFileSync(path.join(root, rel)).toString('base64');
const faces = `
@font-face { font-family: 'Cinzel'; font-weight: 600; src: url(${font('cinzel', 'cinzel-latin-600-normal.woff2')}) format('woff2'); }
@font-face { font-family: 'Cinzel'; font-weight: 700; src: url(${font('cinzel', 'cinzel-latin-700-normal.woff2')}) format('woff2'); }
@font-face { font-family: 'Cormorant Garamond'; font-weight: 500; font-style: italic; src: url(${font('cormorant-garamond', 'cormorant-garamond-latin-500-italic.woff2')}) format('woff2'); }
@font-face { font-family: 'Cormorant Garamond'; font-weight: 600; src: url(${font('cormorant-garamond', 'cormorant-garamond-latin-600-normal.woff2')}) format('woff2'); }
html, body { margin: 0; width: 1920px; height: 1080px; background: transparent; overflow: hidden; }
`;
const lineHtml = (text) => `<!doctype html><style>${faces}
.shade { position: absolute; left: 0; right: 0; bottom: 0; height: 360px;
  background: linear-gradient(to top, rgba(6,5,10,0.78), rgba(6,5,10,0.45) 45%, rgba(6,5,10,0)); }
.line { position: absolute; left: 0; right: 0; bottom: 118px; text-align: center;
  font-family: 'Cinzel'; font-weight: 600; font-size: 56px; letter-spacing: 0.06em; color: #f6e2bd;
  text-shadow: 0 0 2px rgba(0,0,0,0.9), 0 3px 14px rgba(0,0,0,0.85), 0 0 34px rgba(156,105,242,0.35); }
.rule { position: absolute; left: 50%; bottom: 96px; width: 220px; margin-left: -110px; height: 2px;
  background: linear-gradient(to right, rgba(225,173,102,0), rgba(225,173,102,0.9), rgba(225,173,102,0)); }
</style><div class="shade"></div><div class="line">${text}</div><div class="rule"></div>`;
const endHtml = (text, sub) => `<!doctype html><style>${faces}
body { background: #07060b; }
.hero { position: absolute; inset: 0; background: url(${img('project-media/steam-art/library_hero.png')}) center / cover no-repeat; opacity: 0.85; }
.vignette { position: absolute; inset: 0; background: radial-gradient(ellipse at center, rgba(7,6,11,0.15) 0%, rgba(7,6,11,0.55) 60%, rgba(7,6,11,0.92) 100%); }
.logo { position: absolute; left: 50%; top: 120px; width: 1280px; height: 720px; margin-left: -640px; background: url(${img('project-media/steam-art/library_logo.png')}) center / contain no-repeat; }
.cta { position: absolute; left: 0; right: 0; top: 780px; text-align: center; font-family: 'Cinzel'; font-weight: 700;
  font-size: 76px; letter-spacing: 0.08em; color: #f6e2bd; text-shadow: 0 3px 16px rgba(0,0,0,0.9), 0 0 40px rgba(156,105,242,0.45); }
.sub { position: absolute; left: 0; right: 0; top: 890px; text-align: center; font-family: 'Cormorant Garamond'; font-style: italic;
  font-weight: 500; font-size: 44px; color: #e1ad66; text-shadow: 0 2px 10px rgba(0,0,0,0.9); }
</style><div class="hero"></div><div class="vignette"></div><div class="logo"></div><div class="cta">${text}</div><div class="sub">${sub}</div>`;

const lines = JSON.parse(fs.readFileSync(path.join(here, 'lines.json'), 'utf8'));
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
for (const l of lines.lines) {
    await page.setContent(lineHtml(l.text));
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(out, `${l.id}.png`), omitBackground: true });
}
await page.setContent(endHtml(lines.end.text, lines.end.sub));
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: path.join(out, 'end.png') });
const missing = await page.evaluate(() => ["700 76px Cinzel", "italic 500 44px \"Cormorant Garamond\""].filter((f) => !document.fonts.check(f)));
await browser.close();
if (missing.length) console.warn('fonts not loaded:', missing);
console.log(`cards: ${lines.lines.length} lines + end card in ${out}`);
