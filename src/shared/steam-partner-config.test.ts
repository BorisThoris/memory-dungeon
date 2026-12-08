import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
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
import { ACHIEVEMENT_BY_ID } from './achievements';
import { ACHIEVEMENT_IDS } from './save-data';
import { buildRichPresence, richPresencePairs } from './rich-presence';
import { RICH_PRESENCE_TOKEN_TEXT } from './steam-rich-presence-tokens';
import { STEAM_ACHIEVEMENT_API_NAME } from './steam-achievement-api-names';
import type { GameMode } from './contracts';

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
