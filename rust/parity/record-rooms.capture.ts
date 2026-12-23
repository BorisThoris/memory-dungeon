/**
 * Records what the TypeScript game draws for each painted room (`composeGameplayScene`) at fixed moments, for
 * md-render's `rooms` module to be held to (`rust/parity/rooms.sh`). One JSON line a frame: the input, then every draw
 * a player could see, in paint order. Read-only imports of `src/`; run by vitest because the art's addresses come from
 * Vite (`rooms.vitest.config.mts`).
 */
import { createWriteStream, mkdirSync } from 'node:fs';
import path from 'node:path';
import { finished } from 'node:stream/promises';
import { it } from 'vitest';
import { composeGameplayScene, type GameplayFrameInput } from '../../src/renderer/components/gameplaySceneFrame';
import { fixedSceneClock } from '../../src/renderer/components/sceneClock';
import type { SceneMood } from '../../src/renderer/components/sceneMood';
import { SCENE_ALPHA_FLOOR, type SceneDraw } from '../../src/renderer/components/scenePaint';

const out = process.env.ROOMS_CORPUS ?? path.resolve(__dirname, '../target/rooms-corpus/frames.jsonl');

const ROOMS = ['frost', 'ember', 'tide', 'storm', 'grove', 'keeper', 'cartographer', 'warden'] as const;
/** A boss's room keeps its realm's weather: the realm it stands in here. */
const WEATHER = { keeper: 'ember', cartographer: 'frost', warden: 'storm' } as const;
const DRIFT = { ember: 'ember', grove: 'spore', tide: 'bubble' } as const;

const moodFor = (room: (typeof ROOMS)[number], over: Partial<SceneMood>): SceneMood => ({
    elements: { elements: { ember: 0, tide: 0, bone: 0, moss: 0 }, reactions: [], storm: 0, pulseKey: null, pulseKinds: [] },
    plate: 'realm',
    realmRoom: room,
    weatherRealm: room in WEATHER ? WEATHER[room as keyof typeof WEATHER] : (room as SceneMood['weatherRealm']),
    bossEventKey: null,
    blackHoleKey: null,
    frost: 0, snow: 0, snowGlow: 0, ice: 0, iceCracks: 0, iceGlow: 0, storm: 0, wet: 0, ash: 0,
    driftTone: 'ember',
    voidReturnKey: null,
    hueDeg: 0, saturate: 1, brightness: 1, prismatic: false, surge: 0,
    hitKey: null, missKey: null, freezeKey: null, spewKey: null, realmEventKey: null, realmEventFamily: null,
    goldRain: null, peril: false, tempo: 1, relics: [],
    ...over
});

const file = (src: string): string => src.replace(/^.*\//, '').replace(/\?.*$/, '');

const plain = (draw: SceneDraw): unknown => (draw.kind === 'image' || draw.kind === 'fog' ? { ...draw, src: file(draw.src) } : draw);

it('records the rooms', async () => {
    mkdirSync(path.dirname(out), { recursive: true });
    const stream = createWriteStream(out);
    let frames = 0;
    for (const room of ROOMS) {
        for (const depth of [0, 0.585, 2.37, 6, 11.5]) {
            for (const tier of ['full', 'lean', 'still'] as const) {
                for (const [at, t] of [0, 1234, 5000.5, 17_777, 61_234, 223_456.75].entries()) {
                    const surge = depth > 3 ? depth - 3 : 0;
                    const tempo = Math.round((1 + 0.35 * surge) * 1000) / 1000;
                    const tone = DRIFT[room as keyof typeof DRIFT];
                    // Some moments carry the run's beats too: a miss, a boss's event, gold falling on gold that lies, peril.
                    const beats = at % 2 === 1;
                    const since: Record<string, number> = beats ? { miss: 200, 'boss-event': 100 + at * 150, 'gold-pile:1': 300 + at * 400 } : {};
                    const goldPile = beats ? [{ key: `clear:${room}:1`, coins: 40, slot: 0 }, { key: `clear:${room}:2`, coins: 31, slot: 1 }] : [];
                    const mood = moodFor(room, {
                        surge, tempo,
                        ash: tone ? 0.62 : 0,
                        driftTone: tone ?? 'ember',
                        missKey: beats ? 'miss:1' : null,
                        bossEventKey: beats && room in WEATHER ? `${room}:12:1` : null,
                        peril: beats,
                        goldPile
                    });
                    const input: GameplayFrameInput = {
                        fill: 0, memorize: false, pulse: 'none', pulseKey: null, feverKey: null, cleared: false, imminent: false,
                        comboHeat: 0, comboDepth: depth, comboHueDeg: 0, mood, runSeed: 4242, tier, base: 0.42
                    };
                    const draws = composeGameplayScene(input, fixedSceneClock(t, { still: tier === 'still', since }));
                    stream.write(`${JSON.stringify({
                        room, weather: mood.weatherRealm, depth, surge, tier, t, since,
                        drift: tone ? { tone, ash: 0.62 } : null, miss: mood.missKey, bossEvent: mood.bossEventKey, peril: mood.peril, gold: goldPile,
                        draws: draws.filter((draw) => draw.alpha > SCENE_ALPHA_FLOOR).map(plain)
                    })}\n`);
                    frames += 1;
                }
            }
        }
    }
    stream.end();
    await finished(stream);
    console.log(`recorded ${frames} room frames -> ${out}`);
}, 120_000);
