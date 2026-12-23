/* global process, console, setTimeout, document, window, CSS, devicePixelRatio */
// Screenshots of the TypeScript game's painted rooms, to lay beside md-app's (`rust/md-app/rooms-shots.sh`): the same
// rooms at the same moments, composed by `composeGameplayScene`, painted by `paintScene` on a 2D canvas, under the game
// screen's own backdrop CSS. Refuses to run on anything but the RTX 3090.
// node rooms-shots.mjs <vite dev server url> <out dir> <width>x<height> <rooms, as md-app --room> <moments, ms> [coins[@ms ago]]
// Env: PLAYWRIGHT (the playwright module), CHROME_FLAGS (`$(gpu-chromium-flags)`), GALLIUM_DRIVER=d3d12. Run through `gpuq`.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');

const [base, outDir, size, roomList, momentList, goldArg] = process.argv.slice(2);
if (!momentList) {
    console.error('usage: node rooms-shots.mjs <url> <out dir> <width>x<height> <rooms> <moments> [coins[@ms ago]]');
    process.exit(2);
}
const [width, height] = size.split('x').map(Number);
const [coins, ago] = goldArg ? goldArg.split('@').map(Number) : [0];
fs.mkdirSync(outDir, { recursive: true });

(async () => {
    const browser = await chromium.launch({ args: (process.env.CHROME_FLAGS || '').split(/\s+/).filter(Boolean) });
    try {
        const page = await browser.newPage({ viewport: { width, height } });
        const renderer = await page.evaluate(() => {
            const gl = document.createElement('canvas').getContext('webgl2');
            const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
            return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'none';
        });
        console.log(`BROWSER WebGL2 renderer: ${renderer}`);
        if (!/3090/.test(renderer)) throw new Error('refused: not the RTX 3090');
        page.on('pageerror', (e) => console.log(`PAGEERROR ${e.message}`));
        // An empty page of the dev server's own origin: the game's modules load, the game does not boot.
        await page.route('**/rooms-shots.html', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0;overflow:hidden"></body>' }));
        await page.goto(`${base}/rooms-shots.html`);
        await page.evaluate(async () => {
            const get = (file) => import(/* @vite-ignore */ `/src/renderer/${file}`);
            await get('styles/global.css');
            const [frame, clock, paint, bitmaps, layout, screen, plate, scene] = await Promise.all(
                ['components/gameplaySceneFrame.ts', 'components/sceneClock.ts', 'components/scenePaint.ts', 'components/sceneBitmaps.ts', 'components/sceneCanvasLayout.ts',
                    'components/GameScreen.module.css', 'components/scenePlate.module.css', 'components/GameplayScene.module.css'].map(get)
            );
            // The run's shell is opaque ink: it covers the page's own vignette.
            document.head.insertAdjacentHTML('beforeend', '<style>body::before, body::after { display: none }</style>');
            document.body.style.background = 'var(--margin-ink)';
            document.body.innerHTML = `<div class="${screen.default.stageBackdrop}"><div class="${plate.default.scene} ${scene.default.scene}"><div class="${plate.default.plate} ${scene.default.plate}"><canvas class="${plate.default.canvas}" data-ready="true"></canvas></div></div></div>`;
            const canvas = document.querySelector('canvas');
            const context = canvas.getContext('2d');
            const heat = (combo) => 1 - Math.exp(-combo / 12);
            window.showRoom = async ({ realm, boss, depth, t, tier, coins, ago }) => {
                const combo = Math.round(6 * (2 ** depth - 1));
                const ascension = combo < 25 ? 0 : Math.floor((combo - 25) / 25) + 1;
                const surge = ascension <= 1 ? 0 : Math.log2(ascension);
                const tone = { ember: 'ember', grove: 'spore', tide: 'bubble' }[realm];
                const mood = {
                    elements: { elements: { ember: 0, tide: 0, bone: 0, moss: 0 }, reactions: [], storm: 0, pulseKey: null, pulseKinds: [] },
                    plate: 'realm', realmRoom: boss || realm, weatherRealm: realm, bossEventKey: null, blackHoleKey: null,
                    frost: 0, snow: 0, snowGlow: 0, ice: 0, iceCracks: 0, iceGlow: 0, storm: 0, wet: 0, ash: tone ? 0.45 + 0.55 * heat(combo) : 0, driftTone: tone || 'ember',
                    voidReturnKey: null, hueDeg: 0, saturate: 1, brightness: 1, prismatic: false, surge, hitKey: null, missKey: null, freezeKey: null, spewKey: null,
                    realmEventKey: null, realmEventFamily: null, goldRain: null, peril: false, tempo: 1 + 0.35 * surge, relics: [],
                    goldPile: coins ? [{ key: 'shown', coins, slot: 0 }] : []
                };
                const draws = frame.composeGameplayScene(
                    { fill: 0, memorize: false, pulse: 'none', pulseKey: null, feverKey: null, cleared: false, imminent: false, comboHeat: 0, comboDepth: depth, comboHueDeg: 0, mood, runSeed: 1, tier, base: 0.42 },
                    clock.fixedSceneClock(t, { since: ago === undefined || Number.isNaN(ago) ? {} : { 'gold-pile:0': ago } })
                );
                const shown = document.querySelector(`.${CSS.escape(plate.default.plate)}`).getBoundingClientRect();
                const scale = layout.sceneCanvasScale(shown.width, devicePixelRatio, 1376, tier === 'lean' ? layout.SCENE_CANVAS_PHONE_MAX_SCALE : layout.SCENE_CANVAS_MAX_SCALE);
                canvas.width = Math.round(1376 * scale);
                canvas.height = Math.round(768 * scale);
                context.imageSmoothingQuality = 'medium';
                const spare = document.createElement('canvas');
                spare.width = Math.round(344 * Math.min(scale, 1.5));
                spare.height = Math.round(192 * Math.min(scale, 1.5));
                const visible = draws.filter((d) => d.alpha > paint.SCENE_ALPHA_FLOOR);
                // Twice over if need be: the first pass asks for the pictures.
                for (let i = 0; i < 600; i += 1) {
                    if (visible.every((d) => !d.src || bitmaps.getSceneImage(d.src))) break;
                    await new Promise((r) => setTimeout(r, 50));
                }
                const made = paint.paintScene(context, draws, {
                    width: canvas.width, height: canvas.height, image: bitmaps.getSceneImage, lookX: 0, lookY: 0,
                    liveFilter: (f) => (bitmaps.sceneFilterIsLive(f) ? bitmaps.sceneLiveFilterCss(f) || 'none' : null),
                    scratch: () => ({ canvas: spare, context: spare.getContext('2d'), width: spare.width, height: spare.height })
                });
                return { made, wanted: visible.length };
            };
        });
        for (const item of roomList.split(',')) {
            const [place, depth] = item.split(':');
            const [realm, boss] = place.split('+');
            for (const t of momentList.split(',')) {
                const tier = width < 900 ? 'lean' : 'full';
                const { made, wanted } = await page.evaluate((spec) => window.showRoom(spec), { realm, boss, depth: Number(depth), t: Number(t), tier, coins, ago });
                await page.waitForTimeout(150);
                const file = path.join(outDir, `room-${place}-d${depth}-t${t}-${size}.png`);
                await page.screenshot({ path: file });
                console.log(`saved ${file} (${made} of ${wanted} draws)`);
            }
        }
    } finally {
        await browser.close();
    }
})().catch((e) => {
    console.error(e);
    process.exit(1);
});
