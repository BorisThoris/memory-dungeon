/**
 * The save corpus (`docs/rust-rewrite/PLAN.md`, section 2.6): runs saves through the TS boundary
 * (`normalizeUnknownSaveData`, `normalizeUnknownSaveDataOrThrow`, `overlayMachineLocalSettings`, read-only imports of
 * `src/shared`) and writes input/output pairs that `md-platform`'s `save-parity` replays.
 *
 * Inputs:
 *   - every value the TS tests hand the save boundary, captured by `save-capture.vitest.config.mts` into
 *     `<outDir>/captured/*.jsonl` (run that first; `save-run.sh` does);
 *   - the save files in the repo (`scripts/trailer-pipeline/saves/*.json`);
 *   - a seeded generated set: a rich save that reaches every optional branch, then old saves (schema 0 to 11),
 *     one-field damage at every path, over-limit lists, odd strings, non-object values and JSON text oddities.
 *
 * Every input is kept as JSON text and the expected output is taken from `JSON.parse(text)`, so both sides start
 * from the same value. Run with `TZ=UTC` (`Date.parse` reads offset-less times as local time).
 *
 * Writes <outDir>/cases.jsonl, <outDir>/overlay.jsonl, <outDir>/dates.json, <outDir>/catalog.json, <outDir>/summary.json.
 * Usage: TZ=UTC tsx rust/parity/record-saves.ts <outDir> [--seed=1]
 */
import { closeSync, existsSync, openSync, readdirSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import {
    createDefaultSaveData,
    normalizeUnknownSaveData,
    normalizeUnknownSaveDataOrThrow,
    normalizeUnknownSettings,
    normalizeUnknownSettingsOrThrow,
    overlayMachineLocalSettings,
    splitMachineLocalSettings
} from '../../src/shared/save-data';
import type { RunState } from '../../src/shared/contracts';
import { SOAK_PLAYERS, soakRun } from '../../src/shared/run-soak';
import { saveCatalog } from './save-catalog';
import { gameplayCommandSchema, gameplayEventSchema } from '../../src/shared/gameplay-core-contracts';

if (process.env.TZ !== 'UTC') throw new Error('run with TZ=UTC: Date.parse reads offset-less times as local time');

const outDir = process.argv[2];
if (!outDir) throw new Error('usage: record-saves.ts <outDir> [--seed=1]');
const seedArg = process.argv.find((a) => a.startsWith('--seed='));
let rngState = Number(seedArg?.slice(7) ?? 1) >>> 0;
const rng = (): number => {
    rngState = (rngState + 0x6d2b79f5) >>> 0;
    let t = rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(items: readonly T[]): T => items[Math.floor(rng() * items.length)]!;

type Source = 'test' | 'file' | 'generated';
interface Case {
    name: string;
    source: Source;
    text: string;
}
const cases: Case[] = [];
const seen = new Set<string>();
const add = (name: string, source: Source, text: string): void => {
    if (seen.has(text)) return;
    seen.add(text);
    // A name cut from a string may end in half a surrogate pair; names are labels, so that half is replaced.
    cases.push({ name: name.replace(/[\uD800-\uDFFF]/gu, '\uFFFD'), source, text });
};
const addValue = (name: string, value: unknown): void => add(name, 'generated', JSON.stringify(value));

// 1. What the TS tests hand the boundary.
const capturedDir = join(outDir, 'captured');
let capturedCalls = 0;
let capturedNotJson = 0;
const overlayRaw: string[] = [];
const settingsRaw: string[] = [];
if (existsSync(capturedDir)) {
    for (const file of readdirSync(capturedDir).sort()) {
        for (const line of readFileSync(join(capturedDir, file), 'utf8').split('\n')) {
            if (!line) continue;
            const call = JSON.parse(line) as { fn: string; test: string; testPath: string; text: string | null };
            capturedCalls += 1;
            if (call.text === null) {
                capturedNotJson += 1; // undefined (or a cycle): JSON has no such value; `null` stands in below
                continue;
            }
            const where = `${call.testPath.replace(/^.*?\/src\//u, 'src/')} > ${call.test}`;
            // The settings and run-summary normalizers are also reached through the save, where they are checked too.
            if (call.fn.startsWith('normalizeUnknownSettings')) {
                settingsRaw.push(call.text);
                add(`test ${call.fn} (as a save's settings): ${where}`, 'test', `{"settings":${call.text}}`);
            } else if (call.fn === 'normalizeRunSummary') {
                add(`test ${call.fn} (as a save's last run): ${where}`, 'test', `{"lastRunSummary":${call.text}}`);
            } else add(`test ${call.fn}: ${where}`, 'test', call.text);
            if (call.fn === 'overlayMachineLocalSettings') overlayRaw.push(call.text);
        }
    }
} else {
    console.warn(`no captured fixtures in ${capturedDir}: run the capture first (save-run.sh does)`);
}
add('test: undefined input (as null)', 'test', 'null');

// 2. Save files in the repo.
for (const dir of ['scripts/trailer-pipeline/saves']) {
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
        add(`file ${dir}/${file}`, 'file', readFileSync(join(dir, file), 'utf8'));
    }
}

// 3. Generated: real journals from a short soak run, then a save that reaches every optional branch.
let journalRun: RunState | null = null;
soakRun({
    seed: 7,
    player: SOAK_PLAYERS.average,
    playerName: 'average',
    maxFloors: 4,
    observe: (_before, after) => {
        journalRun = after;
    }
});
const run = journalRun as RunState | null;
const commands = (run?.gameplayCommandJournal ?? []) as unknown[];
const events = (run?.gameplayEventJournal ?? []) as unknown[];

const richSave = (): Record<string, unknown> => {
    const base = createDefaultSaveData() as unknown as Record<string, unknown>;
    return {
        ...base,
        bestScore: 48210,
        achievements: { ...(base.achievements as object), ACH_FIRST_CLEAR: true, ACH_LEVEL_FIVE: true },
        settings: { ...(base.settings as object), uiScale: 1.1, masterVolume: 0.35, keyBindings: { pause: 'KeyQ', help: 'F2', tool1: 'KeyA' } },
        onboardingDismissed: true,
        firstRunHelpDismissed: true,
        lastRunSummary: {
            totalScore: 9120, bestScore: 48210, levelsCleared: 11, highestLevel: 12, achievementsEnabled: true,
            unlockedAchievements: ['ACH_FIRST_CLEAR', 'ACH_FIRST_CLEAR', 'NOT_AN_ACH'], bestStreak: 6, perfectClears: 2,
            biggestChunk: 4, bestChain: 9, bestRipple: 2, sharpFloors: 3, feverFloors: 1, peakChainTier: 'sharp',
            runSeed: 123456789, runRulesVersion: 127, gameMode: 'endless', activeMutators: ['magpie_thief', 'lantern_light', 'nope', 'magpie_thief'],
            payoffPickupClaimed: 9, payoffPickupTotal: 5, payoffPressureExtra: 2, practiceMode: false, wildMenuRun: true,
            assisted: true, runEndReason: 'miss_budget', activeContract: { noShuffle: true, maxMismatches: 4.7, maxPinsTotalRun: 3 },
            // A few real entries here (every damage case copies the rich save); the whole journals have cases of their own.
            gameplayCommandJournal: commands.slice(0, 6), gameplayEventJournal: events.slice(0, 6)
        },
        runHistory: [
            { endedAtIso: '2026-12-20T10:11:12.000Z', highestLevel: 12, mode: '  Classic  ', shareKey: 'md1:classic:127:5', totalScore: 9120, missesSpent: 4, turnsRelativeToPar: -3, clearedTurnsRelativeToPar: 2, strongestReaction: 5, bestChain: 9, biggestChunk: 4, assisted: true, matchesFound: 40, mismatches: 7 },
            { endedAtIso: 'Sun Dec 20 2026 10:11:12 GMT+0100', highestLevel: 3.9, mode: 'Wild', shareKey: '', totalScore: -5 }
        ],
        playerStats: {
            bestFloorNoPowers: 7, encorePairKeysLastRun: ['a', 'b', 'a', ''], sharpFloors: 3, feverFloors: 1, runsFinished: 30,
            descent: { wardenClears: 2, deepestFloor: 45, deepestActId: 'deep', deepestDreadTierId: 'hungry', bestDepth: 3 },
            replayRecord: {
                runsEnded: 3, replays: 1, replaysSameSession: 0, replaysWithinTenMinutes: 0, replaysFromResults: 0,
                recent: [
                    { endedAtMs: 1000, sessionId: 's1', replay: { afterSeconds: 30, fromResults: true, sameSession: true } },
                    { endedAtMs: 2000, sessionId: 's1', replay: null }
                ]
            },
            dailySeed: { daysPlayed: 2, days: [{ dateKey: '20261220', rulesVersion: 127, score: 900, floor: 9, ended: true, assisted: true, rank: 3, wardenFelled: true }] },
            weeklyTrial: { daysPlayed: 1, days: [{ dateKey: '2026W51', rulesVersion: 127, score: 400, floor: 5, ended: false }] },
            challengesCompleted: ['the_long_dark', 'scholars_road', 'nope'],
            startingKitsCleared: ['spare', 'seer', 'lamplighter'],
            kitMarks: { plain: 3, seer: 0, purse: 2.5, gilded: 21, spare: 20 },
            playtestRuns: [
                {
                    endedAtMs: 5000, rulesVersion: 127, floorsReached: 9, endReason: 'miss_budget',
                    relics: [{ id: 'deep_pockets', rarity: 'rare' }, { id: 'Bad Id' }],
                    triggers: [{ floor: 2, id: 'deep_pockets', times: 3, amount: 1 }, { floor: 1, id: 'x', times: 0 }],
                    answers: {
                        floors: [{ floor: 2, named: ['deep_pockets', 'deep_pockets'], none: true, said: '  it  fired\n twice ' }],
                        ratings: [{ id: 'deep_pockets', fun: 4.5, power: null }, { id: 'long_look' }],
                        builtAround: { id: 'not-stored', why: 'because' },
                        runEndSkipped: true
                    },
                    answersPending: true
                }
            ],
            playtestMode: { sinceMs: 123 },
            playtestPredictions: [
                { id: 'deep_pockets', said: 'more misses', floor: 3.5, atMs: 99, skipped: true },
                { id: 'deep_pockets', said: 'dup' },
                { id: 'unknown_relic', said: 'x' }
            ]
        },
        unlocks: ['achievement:ACH_FIRST_CLEAR', 'cosmetic:title_seeker', 'honor:honor_ascendant_5', 'descent:endless', 'feat:learned', 'option:camp_evolve', 'bogus:1', 'achievement:ACH_FIRST_CLEAR'],
        powersFtueSeen: true,
        memoryHelpNoteSeen: true,
        relicBans: ['deep_pockets', 'nope', 'long_look', 'deep_pockets'],
        equippedCosmetics: { title: 'title_seeker', crest: 'title_known', card_back: 'card_back_ember_crown', extra: 'x' },
        someFutureField: { kept: false }
    };
};
const rich = richSave();
addValue('generated rich save', rich);

// Old saves: every schema version, and odd ones.
for (const version of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 10.5, '10', -1, null, 1e21]) {
    addValue(`generated schemaVersion ${JSON.stringify(version)}`, { ...rich, schemaVersion: version });
}
addValue('generated schema 11 with nothing else', { schemaVersion: 11 });
addValue('generated version-2-era save', { schemaVersion: 2, bestScore: 77, achievements: { ACH_FIRST_CLEAR: true }, settings: { masterVolume: 0.5 }, onboardingDismissed: true, lastRunSummary: { totalScore: 1, bestScore: 1, levelsCleared: 0, highestLevel: 1, achievementsEnabled: true, unlockedAchievements: [], bestStreak: 0, perfectClears: 0 } });

// Non-object values and empty objects.
for (const value of [null, 0, 1, -1, 'save', '', true, false, [], [rich], {}, { unknownOnly: 1 }]) {
    addValue(`generated top-level ${JSON.stringify(value).slice(0, 40)}`, value);
}

// One-field damage at every path of the rich save.
const DAMAGE: readonly unknown[] = [
    undefined, null, true, false, 0, -0.5, 1, 1.5, -3, 0.49999999999999994, 2.5, 4.5, 1e21, 2 ** 53, 2 ** 53 + 2, -(2 ** 53), 5e-324,
    1.7976931348623157e308, '', ' ', 'x', '10', 'KeyP', 'deep_pockets', 'abcé12', '20é6W01', '\u00a0x\ufeff', '😀'.repeat(3), 'x'.repeat(161), 'é'.repeat(221), [], [null], [1, 'a'], {}, { a: 1 }
];
const paths: string[][] = [];
const walk = (value: unknown, path: string[]): void => {
    if (path.length > 0) paths.push(path);
    if (path.length >= 7) return;
    if (Array.isArray(value)) value.slice(0, 3).forEach((item, i) => walk(item, [...path, String(i)]));
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, [...path, k]);
};
walk(rich, []);
const setPath = (root: unknown, path: string[], value: unknown): unknown => {
    const copy = structuredClone(root) as Record<string, unknown>;
    let at: Record<string, unknown> = copy;
    for (const key of path.slice(0, -1)) at = at[key] as Record<string, unknown>;
    const last = path[path.length - 1]!;
    if (value === undefined) {
        if (Array.isArray(at)) at.splice(Number(last), 1);
        else delete at[last];
    } else at[last] = value;
    return copy;
};
for (const path of paths) {
    // Every path takes a handful of damage kinds (seeded), and always deletion and null.
    const kinds = new Set<unknown>([undefined, null, pick(DAMAGE), pick(DAMAGE), pick(DAMAGE), pick(DAMAGE)]);
    for (const damage of kinds) addValue(`generated damage ${path.join('.')} = ${JSON.stringify(damage) ?? 'deleted'}`, setPath(rich, path, damage));
}

// Over-limit lists.
const many = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const VALID_TAGS = ['achievement:ACH_FIRST_CLEAR', 'cosmetic:title_seeker', 'descent:endless', 'feat:learned', 'honor:honor_ascendant_5'];
addValue('generated 1100 unlocks', { ...rich, unlocks: [...many(1030, () => 'junk'), ...VALID_TAGS] });
addValue('generated 200 achievement unlocks', { ...rich, unlocks: many(200, (i) => `achievement:${saveCatalog().achievementIds[i % 49]}`) });
addValue('generated 100 encore keys', { ...rich, playerStats: { ...(rich.playerStats as object), encorePairKeysLastRun: many(100, (i) => `pair-${i}`) } });
addValue('generated 1100 encore keys with long ones', { ...rich, playerStats: { ...(rich.playerStats as object), encorePairKeysLastRun: many(1100, (i) => (i % 3 === 0 ? 'k'.repeat(129) : `p${i % 50}`)) } });
addValue('generated 30 history rows', { ...rich, runHistory: many(30, (i) => ({ endedAtIso: `2026-12-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z`, mode: 'Classic', highestLevel: i, totalScore: i * 10 })) });
addValue('generated 70 replay ends', { ...rich, playerStats: { ...(rich.playerStats as object), replayRecord: { recent: many(70, (i) => ({ endedAtMs: i * 1000, sessionId: `s${i % 3}`, replay: i % 2 ? { afterSeconds: i * 100, fromResults: i % 4 === 1, sameSession: true } : null })) } } });
addValue('generated 130 daily days', { ...rich, playerStats: { ...(rich.playerStats as object), dailySeed: { daysPlayed: 3, days: many(130, (i) => ({ dateKey: `2026${String((i % 12) + 1).padStart(2, '0')}${String((i % 28) + 1).padStart(2, '0')}`, rulesVersion: 127 - (i % 2), score: i, floor: i % 9, ended: i % 2 === 0 })) } } });
addValue('generated 130 weekly weeks', { ...rich, playerStats: { ...(rich.playerStats as object), weeklyTrial: { daysPlayed: 3, days: many(130, (i) => ({ dateKey: `${2020 + (i % 6)}W${String((i % 53) + 1).padStart(2, '0')}`, rulesVersion: 127, score: i, floor: 1, ended: true })) } } });
addValue('generated 20 playtest runs', { ...rich, playerStats: { ...(rich.playerStats as object), playtestRuns: many(20, (i) => ({ endedAtMs: i, relics: many(30, (j) => ({ id: `relic_${j}` })), triggers: many(250, (j) => ({ floor: j, id: 'deep_pockets', times: 1 })) })) } });
addValue('generated 60 predictions', { ...rich, playerStats: { ...(rich.playerStats as object), playtestPredictions: many(60, (i) => ({ id: saveCatalog().relicIds[i % 53], said: 'x'.repeat(300) })) } });
addValue('generated 50 floor answers', { ...rich, playerStats: { ...(rich.playerStats as object), playtestRuns: [{ endedAtMs: 1, answers: { floors: many(50, (i) => ({ floor: i + 1, named: [] })) } }] } });
addValue('generated 60 relic bans', { ...rich, relicBans: many(1100, (i) => saveCatalog().relicIds[i % 53]) });
addValue('generated whole journals, repeated ids', { ...rich, lastRunSummary: { ...(rich.lastRunSummary as object), gameplayCommandJournal: [...commands, ...commands, ...commands].slice(0, 200), gameplayEventJournal: [...events, ...events].reverse() } });

// Key bindings: clashes, reserved keys, the empty binding.
for (const bindings of [
    { pause: 'Digit1' }, { pause: 'Escape' }, { tool1: '' , tool2: 'Digit1' }, { pause: 'F1', help: 'KeyP' }, { tool9: 'Digit1', tool1: 'Digit9' },
    { pause: 'KeyA', help: 'KeyA', tool1: 'KeyA' }, { pause: '1Key' }, { pause: 'K'.repeat(24) }, { pause: 'K'.repeat(25) }, { help: 'Ключ' }, ['KeyP'], 'KeyP'
]) {
    addValue(`generated keyBindings ${JSON.stringify(bindings)}`, { ...rich, settings: { ...(rich.settings as object), keyBindings: bindings } });
}

// Strings: JS whitespace and UTF-16 lengths.
const ODD_STRINGS = ['﻿Classic﻿', '\u0085Classic\u0085', ' ', ' Wild ', '　', 'a​b', '😀'.repeat(70), 'é'.repeat(129), 'x'.repeat(127) + '😀', 'tab\tand\nnewline'];
for (const s of ODD_STRINGS) {
    addValue(`generated odd string ${JSON.stringify(s).slice(0, 30)}`, {
        ...rich,
        runHistory: [{ endedAtIso: '2026-01-01', mode: s, shareKey: s, totalScore: 1 }],
        unlocks: [s],
        playerStats: {
            ...(rich.playerStats as object),
            encorePairKeysLastRun: [s],
            replayRecord: { recent: [{ endedAtMs: 1, sessionId: s, replay: null }] },
            playtestPredictions: [{ id: 'deep_pockets', said: s }]
        }
    });
}
// A session id whose 64th code unit is half of a surrogate pair: JS keeps the lone half, which no Rust string can hold.
addValue('generated session id cut through a surrogate pair', { ...rich, playerStats: { ...(rich.playerStats as object), replayRecord: { recent: [{ endedAtMs: 1, sessionId: 'a'.repeat(63) + '😀', replay: null }] } } });

// Date.parse: what V8 accepts, as run-history dates.
const DATE_STRINGS = [
    '2026-12-21T10:00:00.000Z', '2026-12-21T10:00:00Z', '2026-12-21T10:00Z', '2026-12-21T10:00', '2026-12-21', '2026-12', '2026', '+002026-12-21T00:00:00Z',
    '-000001-01-01T00:00:00Z', '-000000-01-01T00:00:00Z', '+275760-09-13T00:00:00.000Z', '+275760-09-13T00:00:00.001Z', '-271821-04-20T00:00:00.000Z',
    '-271821-04-19T23:59:59.999Z', '2026-12-21T24:00:00Z', '2026-12-21T24:00:01Z', '2026-12-21T23:60:00Z', '2026-13-01', '2026-02-30', '2026-02-31T00:00:00Z',
    '2026-12-21T10:00:00+01:00', '2026-12-21T10:00:00+0100', '2026-12-21T10:00:00+24:00', '2026-12-21T10:00:00.1234567Z', '2026-12-21T10:00:00.Z',
    '2026-12-21 10:00:00', '2026-12-21T10:00:00 Z', '2026-12-21t10:00:00z', '20261221', '12/21/2026', '21/12/2026', '12/21/26', '12-21-2026', 'Dec 21 2026',
    'December 21, 2026 10:00 PM', '21 Dec 2026', 'Mon, 21 Dec 2026 10:00:00 GMT', 'Sun Dec 20 2026 10:11:12 GMT+0100 (Central European Standard Time)',
    'Dec 21 2026 10:00 PST', 'Dec 21 2026 10:00 UTC+5', 'Dec 21 2026 10:00 GMT-08:30', 'Dec 21 2026 10:00 GMT+12345', '10:00 Dec 21 2026', '12:30 am Dec 21 2026',
    '13:30 pm Dec 21 2026', 'hello 1', 'hello', 'foo 2026', 'foo2026', '1', '0', '99', '100', '49', '50', '1/1', '1/1/1', 'a 1 b', '(comment) 2026-12-21',
    '2026 (comment', 'Dec', 'Decembers 21 2026', 'Dez 21 2026', 'Jan 32 2026', 'Feb 29 2025', 'Feb 29 2024', '2026-12-21T10:00:00.000+05:30', '   2026-12-21   ',
    '2026-12-21T10:00:00.000Z ', 'T10:00', '10:00', '10:00:00', '10::', '1:2:3:4', '2026-12-21T10:00:00.000Z+01:00', '+12026-12-21', '9999999999', '1234567890 1 1',
    'Dec 21 999999', 'Dec 21 1000001', 'Dec 21 -5', '-5 Dec 21', '2026 Dec 21', 'Dec 2026 21', '21 2026 Dec', '1e3', '0x10', 'Infinity', 'null', 'true', '١٢', '２０２６',
    '2026-12-21 ', 'Dec　21 2026', 'Tue Dec 22 2026', 'Z 2026', 'ut 2026', '2026 utc', '2026 z', 'Dec 21 2026 10:00:00.5', 'Dec 21 2026 10:00.5', 'Dec 21 2026 10:00:00:00',
    '12/21/2026 10:00 +0100', '12/21/2026 10:00 -1', '12/21/2026 GMT+1', 'GMT+1 12/21/2026', '12/21/2026 10:00 ) ', '12/21/2026 10 am', '12/21/2026 am', 'am 12/21/2026',
    'Dec 21 2026 25:00', 'Dec 21 2026 24:00', 'Dec 21 2026 12:00 pm', 'Dec 21 2026 0:00 pm', 'Dec 21 2026 13:00 am', '2026-1-1', '2026-01-1', '02026-01-01', '2026/12/21',
    'T', 't', 'jan', 'January 1', '1 January', '\u0000', '2026\u000012', '+', '-', '--1', '1-', '1-2-3-4'
];
const dates: [string, number | null][] = DATE_STRINGS.map((s) => {
    const ms = Date.parse(s);
    return [s, Number.isNaN(ms) ? null : ms];
});
for (const s of DATE_STRINGS) {
    addValue(`generated endedAtIso ${JSON.stringify(s)}`, { schemaVersion: 10, runHistory: [{ endedAtIso: s, mode: 'Classic', totalScore: 1 }] });
}

// Day and week keys: real and unreal days, years 0-99 (which Date.UTC reads as 1900-1999).
const DAY_KEYS = ['20261221', '20240229', '20250229', '20261301', '00500101', '00000101', '19500101', '99991231', '2026122', '2026-12-21', '２０２６１２２１', 'abcé12', '2026é1', '2026W5é'];
const WEEK_KEYS = ['2026W51', '2026W53', '2020W53', '2026W00', '0050W01', '1950W01', '2026w51', '2026W1', '9999W52', '20é6W01', 'abcé12', '2026Wé'];
addValue('generated day keys', { ...rich, playerStats: { ...(rich.playerStats as object), dailySeed: { days: DAY_KEYS.map((dateKey) => ({ dateKey, rulesVersion: 127 })) }, weeklyTrial: { days: DAY_KEYS.map((dateKey) => ({ dateKey, rulesVersion: 127 })) } } });
addValue('generated week keys', { ...rich, playerStats: { ...(rich.playerStats as object), weeklyTrial: { days: WEEK_KEYS.map((dateKey) => ({ dateKey, rulesVersion: 1.5 })) }, dailySeed: { days: WEEK_KEYS.map((dateKey) => ({ dateKey, rulesVersion: 127 })) } } });
for (let year = 2015; year <= 2032; year += 1) {
    for (const week of [1, 52, 53]) {
        const dateKey = `${year}W${String(week).padStart(2, '0')}`;
        addValue(`generated week ${dateKey}`, { playerStats: { weeklyTrial: { days: [{ dateKey, rulesVersion: 127 }] } } });
    }
}

// Journals: every command kind with each field damaged once, and the strict-object rule.
const journalCases = (entries: unknown[], key: 'gameplayCommandJournal' | 'gameplayEventJournal'): void => {
    const kinds = new Map<string, Record<string, unknown>>();
    for (const entry of entries) kinds.set((entry as { type: string }).type, entry as Record<string, unknown>);
    for (const [type, entry] of kinds) {
        const variants: unknown[] = [{ ...entry, extra: 1 }, { ...entry, type: 'nope' }];
        for (const field of Object.keys(entry)) {
            const { [field]: _dropped, ...without } = entry;
            variants.push(without, { ...entry, [field]: null }, { ...entry, [field]: pick(DAMAGE) });
        }
        addValue(`generated journal ${key} ${type}`, { lastRunSummary: { totalScore: 1, bestScore: 1, levelsCleared: 1, highestLevel: 1, bestStreak: 1, perfectClears: 1, [key]: [entry, ...variants] } });
    }
};
journalCases(commands, 'gameplayCommandJournal');
journalCases(events, 'gameplayEventJournal');

// Every variant of both journal unions, sampled from the zod schemas themselves (zod 4's definitions), so no kind
// rests on what one short soak happened to play: a valid entry at the bounds, then every field broken in turn.
type ZodDef = { type: string; [key: string]: unknown };
const defOf = (schema: unknown): ZodDef => (schema as { _zod: { def: ZodDef } })._zod.def;
const checksOf = (def: ZodDef): Array<Record<string, unknown>> => ((def.checks as Array<{ _zod: { def: Record<string, unknown> } }> | undefined) ?? []).map((c) => c._zod.def);
const minLength = (def: ZodDef): number => Number(checksOf(def).find((c) => c.check === 'min_length')?.minimum ?? 0);
const maxLength = (def: ZodDef): number | null => (checksOf(def).find((c) => c.check === 'max_length')?.maximum as number | undefined) ?? null;
const sampleOf = (schema: unknown, edge: 'low' | 'high'): unknown => {
    const def = defOf(schema);
    switch (def.type) {
        case 'object': return Object.fromEntries(Object.entries(def.shape as Record<string, unknown>).flatMap(([k, v]) => {
            const d = defOf(v);
            return d.type === 'optional' && edge === 'low' ? [] : [[k, sampleOf(v, edge)]];
        }));
        case 'string': return edge === 'low' ? 'x'.repeat(Math.max(1, minLength(def))) : 'é'.repeat(maxLength(def) ?? 40);
        case 'number': {
            const lower = checksOf(def).find((c) => c.check === 'greater_than');
            const upper = checksOf(def).find((c) => c.check === 'less_than');
            if (edge === 'high') return upper ? Number(upper.value) - (upper.inclusive ? 0 : 1) : 2 ** 53 - 1;
            return lower ? Number(lower.value) + (lower.inclusive ? 0 : 1) : 0;
        }
        case 'boolean': return edge === 'high';
        case 'enum': { const values = Object.values(def.entries as Record<string, unknown>); return edge === 'low' ? values[0] : values[values.length - 1]; }
        case 'literal': return (def.values as unknown[])[0];
        case 'array': { const n = edge === 'low' ? minLength(def) : Math.min(maxLength(def) ?? 3, 3); return Array.from({ length: n }, () => sampleOf(def.element, edge)); }
        case 'tuple': return (def.items as unknown[]).map((item) => sampleOf(item, edge));
        case 'nullable': return edge === 'low' ? null : sampleOf(def.innerType, edge);
        case 'optional': return sampleOf(def.innerType, edge);
        case 'default': return edge === 'low' ? undefined : sampleOf(def.innerType, edge);
        case 'union': { const options = def.options as unknown[]; return sampleOf(edge === 'low' ? options[0] : options[options.length - 1], edge); }
        default: throw new Error(`record-saves: no sampler for zod type ${def.type}`);
    }
};
// The emoji run is 100 code points and 200 UTF-16 units: zod counts the first, so most id fields take it.
const BREAKS: readonly unknown[] = [null, true, -1, 0, 0.5, 2 ** 53, '', 'é'.repeat(300), '😀'.repeat(100), [], {}];
const unionCases = (schema: unknown, key: 'gameplayCommandJournal' | 'gameplayEventJournal'): number => {
    const options = defOf(schema).options as unknown[];
    for (const option of options) {
        const low = sampleOf(option, 'low') as Record<string, unknown>;
        const high = sampleOf(option, 'high') as Record<string, unknown>;
        for (const k of Object.keys(low)) if (low[k] === undefined) delete low[k];
        const variants: unknown[] = [low, high, { ...high, extra: 1 }];
        for (const field of Object.keys(high)) {
            const { [field]: _dropped, ...without } = high;
            variants.push(without, ...BREAKS.map((b) => ({ ...high, [field]: b })));
        }
        // A journal holds at most 64 (commands) or 256 (events) entries and keeps the newest: split to keep them all.
        for (let at = 0; at < variants.length; at += 60) {
            addValue(`generated journal schema ${key} ${String(high.type)} ${at / 60}`, { lastRunSummary: { totalScore: 1, bestScore: 1, levelsCleared: 1, highestLevel: 1, bestStreak: 1, perfectClears: 1, [key]: variants.slice(at, at + 60) } });
        }
    }
    return options.length;
};
const journalKinds = { commands: unionCases(gameplayCommandSchema, 'gameplayCommandJournal'), events: unionCases(gameplayEventSchema, 'gameplayEventJournal') };


// Doubles at full precision (17 significant digits, subnormals, huge), through fields that pass them on or clamp them:
// the text checks hold Rust's float parsing and formatting to V8's.
const randomDouble = (): number => {
    const kind = Math.floor(rng() * 4);
    if (kind === 0) return rng();
    if (kind === 1) return (rng() - 0.5) * 10 ** Math.floor(rng() * 40 - 20);
    if (kind === 2) return Math.floor(rng() * 2 ** 53) * 2 ** Math.floor(rng() * 60 - 30);
    const buf = new DataView(new ArrayBuffer(8));
    buf.setUint32(0, Math.floor(rng() * 2 ** 32)); buf.setUint32(4, Math.floor(rng() * 2 ** 32));
    const value = buf.getFloat64(0);
    return Number.isFinite(value) ? value : 0.1;
};
for (let i = 0; i < 400; i += 1) {
    const d = (): number => randomDouble();
    addValue(`generated doubles ${i}`, { ...rich, settings: { ...(rich.settings as object), masterVolume: d(), uiScale: d(), resolveDelayMultiplier: d() },
        playerStats: { ...(rich.playerStats as object), replayRecord: { recent: Array.from({ length: 10 }, () => ({ endedAtMs: d(), sessionId: 's', replay: null })) } } });
}

// JSON text oddities: duplicate keys, numbers JSON.parse reads but Rust cannot, a lone surrogate escape.
add('generated duplicate keys', 'generated', '{"bestScore": 1, "settings": {"uiScale": 0.9}, "bestScore": 2, "settings": {"uiScale": 1.1, "uiScale": 0.95}}');
add('generated number forms', 'generated', '{"bestScore": 1.0e3, "settings": {"masterVolume": 5E-1, "uiScale": -0.0}}');
add('generated __proto__ key', 'generated', '{"__proto__": {"bestScore": 5}, "bestScore": 3, "achievements": {"__proto__": {"ACH_FIRST_CLEAR": true}}}');
add('generated number past f64 (1e999)', 'generated', '{"bestScore": 1e999}');
add('generated lone surrogate escape', 'generated', '{"runHistory": [{"endedAtIso": "2026-01-01", "mode": "\\ud83d", "totalScore": 1}]}');

// Run everything through the TS boundary.
const casesFile = openSync(join(outDir, 'cases.jsonl'), 'w');
const bySource: Record<string, number> = {};
for (const c of cases) {
    const input = JSON.parse(c.text) as unknown;
    const output = normalizeUnknownSaveData(input);
    const outputText = JSON.stringify(output);
    let throws: string | null = null;
    try {
        normalizeUnknownSaveDataOrThrow(input);
    } catch (error) {
        throws = (error as Error).message;
    }
    // The file the desktop build writes for this save (`saveFileText`, `persistence.ts`).
    const fileText = JSON.stringify({ saveData: splitMachineLocalSettings(output).synced }, undefined, '\t');
    bySource[c.source] = (bySource[c.source] ?? 0) + 1;
    // A lone surrogate (half of a pair, as `slice` can leave one) is valid in a JS string and in JSON.stringify's
    // text, but no Rust string or serde_json value can hold it: the case is written as unrepresentable, and counted so.
    // JSON.stringify writes a lone surrogate as a `\udXXX` escape (a whole pair goes out as it is), and an input text
    // may spell one the same way.
    const lone = /[\uD800-\uDFFF]|\\u[dD][89a-fA-F][0-9a-fA-F]{2}/u;
    const record = lone.test(c.text) || lone.test(outputText)
        ? { name: c.name, source: c.source, unrepresentable: lone.test(c.text) ? 'lone surrogate in the input' : 'lone surrogate in the TS output' }
        : { name: c.name, source: c.source, inputText: c.text, output, outputText, throws, fileText };
    writeSync(casesFile, `${JSON.stringify(record)}\n`);
}
closeSync(casesFile);

// The desktop build's overlay of this machine's settings, on the raw saves the tests stored and a few of its own.
const LOCALS: unknown[] = [undefined, null, {}, { displayMode: 'fullscreen' }, { uiScale: 5 }, { uiScale: '1' }, { graphicsQuality: 'high', displayMode: 'bad', uiScale: 0.85 }, [1]];
const overlayLines: string[] = [];
for (const raw of [...new Set([...overlayRaw, JSON.stringify(rich), '{"bestScore":1}', '{"settings":[]}', '{"x":1}', 'null', '[]', '{"settings":{"uiScale":1,"a":2}}'])]) {
    for (const local of LOCALS) {
        const output = overlayMachineLocalSettings(JSON.parse(raw), local);
        overlayLines.push(JSON.stringify({ rawText: raw, localText: JSON.stringify(local) ?? null, output: output ?? null }));
    }
}
writeFileSync(join(outDir, 'overlay.jsonl'), `${overlayLines.join('\n')}\n`);
writeFileSync(join(outDir, 'dates.json'), JSON.stringify(dates));

// normalizeUnknownSettings and its OrThrow on their own: what the tests handed them, the rich save's settings with each
// field damaged, and non-objects.
const settingsInputs = new Set<string>(settingsRaw);
const richSettings = rich.settings as Record<string, unknown>;
for (const value of [null, 1, 'x', [], {}, { unknown: 1 }, richSettings]) settingsInputs.add(JSON.stringify(value));
for (const key of Object.keys(richSettings)) {
    const { [key]: _dropped, ...without } = richSettings;
    settingsInputs.add(JSON.stringify(without));
    for (const damage of DAMAGE) if (damage !== undefined) settingsInputs.add(JSON.stringify({ ...richSettings, [key]: damage }));
    settingsInputs.add(JSON.stringify({ [key]: richSettings[key] }));
}
const settingsLines: string[] = [];
for (const text of settingsInputs) {
    const input = JSON.parse(text) as unknown;
    let throws: string | null = null;
    try { normalizeUnknownSettingsOrThrow(input); } catch (error) { throws = (error as Error).message; }
    settingsLines.push(JSON.stringify({ inputText: text, outputText: JSON.stringify(normalizeUnknownSettings(input)), throws }));
}
writeFileSync(join(outDir, 'settings.jsonl'), `${settingsLines.join('\n')}\n`);
writeFileSync(join(outDir, 'catalog.json'), JSON.stringify(saveCatalog()));
const summary = { cases: cases.length, bySource, capturedCalls, capturedNotJson, overlay: overlayLines.length, dates: dates.length, journalCommands: commands.length, journalEvents: events.length, journalKindsSampled: journalKinds, settings: settingsLines.length, capturedSettings: settingsRaw.length };
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary));
console.log(JSON.stringify(summary));
