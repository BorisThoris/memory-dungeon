import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import {
    RICH_PRESENCE_VDF_PATH,
    renderAchievementRows,
    renderRichPresenceRows,
    renderRichPresenceVdf,
    renderLeaderboardRows,
    renderStatRows
} from '../../scripts/steam-partner-config';
import { STEAM_LEADERBOARDS } from './steam-leaderboards';
import { STEAM_STAT_API_NAME } from './steam-stats';
import { ACHIEVEMENT_BY_ID, evaluateAchievementUnlocks } from './achievements';
import { ACHIEVEMENT_IDS, createDefaultSaveData } from './save-data';
import { createNewRun } from './game-core';
import { buildRichPresence, richPresencePairs } from './rich-presence';
import { RICH_PRESENCE_TOKEN_TEXT } from './steam-rich-presence-tokens';
import { STEAM_ACHIEVEMENT_API_NAME } from './steam-achievement-api-names';
import { MUTATOR_IDS, type AchievementId, type GameMode, type RunState, type SaveData } from './contracts';

const GAME_MODES: GameMode[] = ['endless'];

describe('the leaderboard rows (SR-B5)', () => {
    it('lists every board the game uploads to, with its sort and display type', () => {
        const rendered = renderLeaderboardRows();
        for (const board of STEAM_LEADERBOARDS) {
            expect(rendered).toContain(`| ${board.apiName} | ${board.displayName} | Descending | Numeric |`);
        }
        expect(new Set(STEAM_LEADERBOARDS.map((board) => board.apiName)).size).toBe(STEAM_LEADERBOARDS.length);
    });
});

describe('the Partner-site rows', () => {
    it('lists every achievement the game can award', () => {
        const rendered = renderAchievementRows();

        for (const id of ACHIEVEMENT_IDS) {
            // An API name missing from the dashboard makes that unlock fail at the Steam boundary,
            // so a row this printer omits is a row nobody knows to create.
            expect(rendered).toContain(STEAM_ACHIEVEMENT_API_NAME[id]);
            expect(rendered).toContain(ACHIEVEMENT_BY_ID[id].title);
            expect(rendered).toContain(ACHIEVEMENT_BY_ID[id].description);
        }
        expect(rendered).toContain(`${ACHIEVEMENT_IDS.length} achievements`);
    });

    it('does not let a table cell break the markdown it is pasted into', () => {
        for (const id of ACHIEVEMENT_IDS) {
            expect(ACHIEVEMENT_BY_ID[id].title).not.toContain('|');
            expect(ACHIEVEMENT_BY_ID[id].description).not.toContain('|');
        }
    });

    it('covers every token the game can actually broadcast', () => {
        const rendered = renderRichPresenceRows();
        const broadcast = new Set([
            buildRichPresence({ floor: null, gameMode: null, inRun: false }).display,
            ...GAME_MODES.flatMap((gameMode) =>
                [false, true].map((endless) => buildRichPresence({ endless, floor: 3, gameMode, inRun: true }).display)
            )
        ]);

        expect(broadcast.size).toBeGreaterThan(1);
        for (const token of broadcast) {
            expect(RICH_PRESENCE_TOKEN_TEXT[token]).toMatch(/\S/);
            expect(rendered).toContain(token);
        }
    });

    it('only interpolates keys the game actually sets', () => {
        const keys = new Set(
            richPresencePairs(buildRichPresence({ floor: 3, gameMode: 'endless', inRun: true })).map(([key]) => key)
        );

        for (const text of Object.values(RICH_PRESENCE_TOKEN_TEXT)) {
            // A token naming a key nothing sets renders as an empty gap on a friends list.
            for (const placeholder of text.match(/%(\w+)%/gu) ?? []) {
                expect(keys).toContain(placeholder.replaceAll('%', ''));
            }
        }
    });

    it('keeps the upload-ready Rich Presence file in step with the tokens (SR-B2)', () => {
        // Stale means the owner uploads a sentence the game no longer broadcasts, or misses one it does.
        // Fix with `yarn steam:partner-config --write`.
        expect(readFileSync(RICH_PRESENCE_VDF_PATH, 'utf8')).toBe(renderRichPresenceVdf());
        const vdf = renderRichPresenceVdf();
        expect(vdf.startsWith(['"lang"', '{', '\t"Language"\t"english"', '\t"Tokens"'].join('\n'))).toBe(true);
        for (const [token, text] of Object.entries(RICH_PRESENCE_TOKEN_TEXT)) {
            expect(vdf).toContain(`"${token}"\t"${text}"`);
        }
    });

    it('lists every stat the game sends (SR-B4)', () => {
        const rows = renderStatRows();
        for (const apiName of Object.values(STEAM_STAT_API_NAME)) {
            expect(rows).toContain(`| ${apiName} |`);
        }
    });
});

/**
 * The number an API name spells, or null when it spells none: `ACH_RUNS_TWENTY_FIVE` is 25,
 * `ACH_SCORE_HUNDRED_THOUSAND` 100,000. Ordinals (`FIRST`) are not counts and spell nothing.
 */
const NUMBER_WORDS: Record<string, number> = {
    ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, SIX: 6, SEVEN: 7, EIGHT: 8, NINE: 9, TEN: 10,
    ELEVEN: 11, TWELVE: 12, THIRTEEN: 13, FOURTEEN: 14, FIFTEEN: 15, SIXTEEN: 16, SEVENTEEN: 17,
    EIGHTEEN: 18, NINETEEN: 19, TWENTY: 20, THIRTY: 30, FORTY: 40, FIFTY: 50, SIXTY: 60
};
const numberInApiName = (apiName: string): number | null => {
    let total = 0;
    let current = 0;
    let seen = false;
    for (const word of apiName.split('_')) {
        if (word in NUMBER_WORDS) {
            current += NUMBER_WORDS[word]!;
        } else if (word === 'HUNDRED') {
            current = (current || 1) * 100;
        } else if (word === 'THOUSAND') {
            total += (current || 1) * 1000;
            current = 0;
        } else {
            continue;
        }
        seen = true;
    }
    return seen ? total + current : null;
};

/**
 * For each achievement whose Steam API name carries a number: the run (and save) that holds the
 * rule's quantity at `n`. The test below asks the real evaluator whether `n` unlocks it, so the
 * name is held to the threshold the game applies, not to a copy of it.
 */
type Probe = (n: number) => { run: RunState; save: SaveData };
const withStats = (stats: Partial<RunState['stats']>, run: Partial<RunState> = {}): RunState => {
    const base = createNewRun(0);
    return { ...base, ...run, stats: { ...base.stats, ...stats } };
};
const withPlayerStats = (playerStats: Partial<NonNullable<SaveData['playerStats']>>): SaveData => {
    const save = createDefaultSaveData();
    return { ...save, playerStats: { ...save.playerStats!, ...playerStats } };
};
const onRun = (run: RunState): { run: RunState; save: SaveData } => ({ run, save: createDefaultSaveData() });
const runsFinished: Probe = (n) => ({ run: createNewRun(0), save: withPlayerStats({ runsFinished: n }) });
const wardenAtDepth: Probe = (n) => onRun({ ...createNewRun(0), wardenOutcome: 'cleared', depth: n });
const endlessFloor: Probe = (n) => onRun(withStats({ highestLevel: n }, { gameMode: 'endless' }));
const score: Probe = (n) => onRun(withStats({ totalScore: n }));
/** A run standing on the floor it has just cleared, without a miss (the mastery pass's floor rules). */
const clearedFloor = (result: Partial<NonNullable<RunState['lastLevelResult']>>, run: Partial<RunState> = {}): RunState => {
    const base = createNewRun(0);
    const board = { level: 12, pairCount: 1, columns: 2, rows: 1, tiles: [], floorArchetypeId: null } as unknown as NonNullable<RunState['board']>;
    return {
        ...base,
        ...run,
        status: 'levelComplete',
        board,
        lastLevelResult: { level: 12, scoreGained: 0, rating: 'S', perfect: true, mistakes: 0, ...result }
    };
};
const NUMBERED_RULE_PROBES: Partial<Record<AchievementId, Probe>> = {
    ACH_LEVEL_FIVE: (n) => onRun(withStats({ highestLevel: n })),
    ACH_SCORE_THOUSAND: score,
    ACH_SCORE_TEN_THOUSAND: score,
    ACH_ENDLESS_TEN: endlessFloor,
    ACH_ENDLESS_TWENTY: endlessFloor,
    ACH_STREAK_TEN: (n) => onRun(withStats({ bestStreak: n })),
    ACH_NO_POWERS_TEN: (n) => ({ run: createNewRun(0), save: withPlayerStats({ bestFloorNoPowers: n }) }),
    ACH_CHUNK_SIX: (n) => onRun({ ...createNewRun(0), biggestChunkPairs: n }),
    ACH_RUNS_FIVE: runsFinished,
    ACH_RUNS_TEN: runsFinished,
    ACH_RUNS_TWENTY_FIVE: runsFinished,
    ACH_RUNS_FIFTY: runsFinished,
    ACH_RUNS_HUNDRED: runsFinished,
    ACH_DEPTH_FIVE: wardenAtDepth,
    ACH_DEPTH_TEN: wardenAtDepth,
    ACH_DEPTH_FIFTEEN: wardenAtDepth,
    ACH_DEPTH_TWENTY: wardenAtDepth,
    // The mastery pass (2026-12-16).
    ACH_CHAIN_THIRTY: (n) => onRun({ ...createNewRun(0), bestChainThisRun: n }),
    ACH_THREE_MUTATORS_NO_MISS: (n) => onRun(clearedFloor({}, { activeMutators: MUTATOR_IDS.slice(0, n) })),
    ACH_PAR_FIFTEEN_UNDER: (n) => onRun(clearedFloor({ parTurns: 40, turnsTaken: 40 - n })),
    ACH_ZONE_FOUR_PERFECT: (n) => onRun({ ...createNewRun(0), lastZone: { key: 'zone:0:1:0', pairs: n, matched: n, missed: 0, bonus: 0 } }),
    ACH_REALM_DEPTH_TEN: (n) => onRun({ ...createNewRun(0), realmAttunement: { frost: n } }),
    ACH_FLOOR_GOLD_HUNDRED: (n) => onRun(clearedFloor({ goldEarned: n }))
};

describe('the Steam achievement API names (SR-B1)', () => {
    it('reads the number words an API name spells', () => {
        expect(numberInApiName('ACH_RUNS_TWENTY_FIVE')).toBe(25);
        expect(numberInApiName('ACH_SCORE_TEN_THOUSAND')).toBe(10_000);
        expect(numberInApiName('ACH_SCORE_HUNDRED_THOUSAND')).toBe(100_000);
        expect(numberInApiName('ACH_RUNS_HUNDRED')).toBe(100);
        expect(numberInApiName('ACH_FIRST_CLEAR')).toBeNull();
    });

    it('gives every achievement its own API name', () => {
        const names = Object.values(STEAM_ACHIEVEMENT_API_NAME);
        expect(new Set(names).size).toBe(names.length);
    });

    it('holds the number in each API name to the threshold its rule applies', () => {
        // An API name is permanent once a player unlocks it on Steam; a name that says a thousand
        // for a rule that asks ten thousand is wrong for ever. `ACH_SCORE_THOUSAND` was exactly
        // that until SR-B1. A new numbered name needs a probe here; a renumbered rule fails here.
        const numbered = ACHIEVEMENT_IDS.filter((id) => numberInApiName(STEAM_ACHIEVEMENT_API_NAME[id]) !== null);
        expect(numbered.length).toBeGreaterThan(10);
        for (const id of numbered) {
            const apiName = STEAM_ACHIEVEMENT_API_NAME[id];
            const n = numberInApiName(apiName)!;
            const probe = NUMBERED_RULE_PROBES[id];
            expect(probe, `${id} (${apiName}) needs a probe in NUMBERED_RULE_PROBES`).toBeDefined();
            const at = probe!(n);
            const below = probe!(n - 1);
            expect(evaluateAchievementUnlocks(at.run, at.save), `${apiName} at ${n}`).toContain(id);
            expect(evaluateAchievementUnlocks(below.run, below.save), `${apiName} at ${n - 1}`).not.toContain(id);
        }
    });

    it('names every icon and icon-manifest entry for its API name, and leaves no other icon', () => {
        // The bulk upload assigns an icon by its file name, so an icon must carry the API name, not the id.
        const manifest = JSON.parse(
            readFileSync('scripts/card-pipeline/steam-achievements.zimage.manifest.json', 'utf8')
        ) as { entries: { id: AchievementId; steamApiName?: string; target: string }[] };
        expect(manifest.entries.map((entry) => entry.id).sort()).toEqual([...ACHIEVEMENT_IDS].sort());
        for (const entry of manifest.entries) {
            const apiName = STEAM_ACHIEVEMENT_API_NAME[entry.id];
            expect(entry.steamApiName ?? entry.id, entry.id).toBe(apiName);
            expect(entry.target, entry.id).toBe(`project-media/steam/achievements/${apiName}.jpg`);
        }
        const icons = readdirSync('project-media/steam/achievements').filter((file) => file.endsWith('.jpg'));
        const expected = ACHIEVEMENT_IDS.flatMap((id) => [
            `${STEAM_ACHIEVEMENT_API_NAME[id]}_ACHIEVED.jpg`,
            `${STEAM_ACHIEVEMENT_API_NAME[id]}_UNACHIEVED.jpg`
        ]);
        expect(icons.sort()).toEqual(expected.sort());
    });
});
