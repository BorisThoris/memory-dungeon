/**
 * Prints the Steamworks Partner-site rows to enter by hand: achievements, Rich Presence tokens, stats
 * and leaderboards.
 *
 * Both are typed into a web form, which is exactly the kind of thing that drifts from the code it
 * describes — and both fail quietly when they do. A missing achievement API name makes an unlock
 * throw at the Steam boundary on the one moment that matters; a missing `#Status_*` row shows a
 * player's friends the raw token instead of a sentence.
 *
 * So the rows are derived from what the game actually awards and broadcasts. The achievement titles
 * here are the same strings the in-game Codex shows, which is the point: the Steam overlay and the
 * Collection screen cannot describe the same achievement differently.
 *
 * Auto-Cloud has its own printer: `yarn steam:cloud-config`.
 *
 * `--write` also rewrites the Rich Presence localization file the owner uploads
 * (`project-media/steam/rich_presence_english.vdf`, SR-B2); a test fails while it is stale.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ACHIEVEMENT_BY_ID } from '../src/shared/achievements';
import { ACHIEVEMENT_IDS } from '../src/shared/save-data';
import { RICH_PRESENCE_TOKEN_TEXT } from '../src/shared/steam-rich-presence-tokens';
import { STEAM_ACHIEVEMENT_API_NAME } from '../src/shared/steam-achievement-api-names';
import { STEAM_STAT_API_NAME, STEAM_STAT_DISPLAY_NAME } from '../src/shared/steam-stats';
import { STEAM_LEADERBOARDS } from '../src/shared/steam-leaderboards';
import { dailyLeaderboardName, weeklyLeaderboardName } from '../src/shared/daily-seed';
import { GAME_RULES_VERSION } from '../src/shared/contracts';

/** Where the upload-ready Rich Presence file lives, relative to the repository root. */
export const RICH_PRESENCE_VDF_PATH = 'project-media/steam/rich_presence_english.vdf';

export const renderAchievementRows = (): string =>
    [
        '# Achievements',
        '',
        'Steamworks > Application > Stats & Achievements > Achievements. One row each, plus icons:',
        '',
        '| API Name | Display Name | Description |',
        '|---|---|---|',
        ...ACHIEVEMENT_IDS.map((id) => {
            const entry = ACHIEVEMENT_BY_ID[id];
            return `| ${STEAM_ACHIEVEMENT_API_NAME[id]} | ${entry.title} | ${entry.description} |`;
        }),
        '',
        `${ACHIEVEMENT_IDS.length} achievements. Every one the game can award is listed; an API name`,
        'missing from the dashboard makes that unlock fail at the Steam boundary.',
        ''
    ].join('\n');

export const renderRichPresenceRows = (): string =>
    [
        '# Rich Presence localization',
        '',
        `Steamworks > Community > Rich Presence: upload \`${RICH_PRESENCE_VDF_PATH}\`, or enter`,
        'these rows by hand. The game sets the keys `steam_display`, `mode` and `floor`; these',
        'tokens are what Steam renders from them:',
        '',
        '| Token | English |',
        '|---|---|',
        ...Object.entries(RICH_PRESENCE_TOKEN_TEXT).map(([token, text]) => `| ${token} | ${text} |`),
        '',
        'Until these exist a friends list shows the raw token, not a sentence.',
        ''
    ].join('\n');

const vdfString = (text: string): string => `"${text.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;

/**
 * The localization file in the shape Steam's Enhanced Rich Presence doc gives:
 * `"lang" { "Language" "english" "Tokens" { ... } }`. English only: Steam falls back to it for
 * every other language, and the machine-drafted catalogs are not reviewed enough to broadcast.
 */
export const renderRichPresenceVdf = (): string =>
    [
        '"lang"',
        '{',
        '\t"Language"\t"english"',
        '\t"Tokens"',
        '\t{',
        ...Object.entries(RICH_PRESENCE_TOKEN_TEXT).map(([token, text]) => `\t\t${vdfString(token)}\t${vdfString(text)}`),
        '\t}',
        '}',
        ''
    ].join('\n');

export const renderStatRows = (): string =>
    [
        '# Stats',
        '',
        'Steamworks > Application > Stats & Achievements > Stats. Type INT, Set By Client,',
        'Increment Only on, default 0. The game raises each to the profile total at the end of a',
        'recorded run and never lowers one; a stat missing here is skipped quietly.',
        '',
        '| API Name | Display Name |',
        '|---|---|',
        ...(Object.keys(STEAM_STAT_API_NAME) as (keyof typeof STEAM_STAT_API_NAME)[]).map(
            (key) => `| ${STEAM_STAT_API_NAME[key]} | ${STEAM_STAT_DISPLAY_NAME[key]} |`
        ),
        ''
    ].join('\n');

const SORT_TEXT = { descending: 'Descending', ascending: 'Ascending' } as const;
const DISPLAY_TEXT = { numeric: 'Numeric', time_seconds: 'Time (seconds)', time_milliseconds: 'Time (milliseconds)' } as const;

export const renderLeaderboardRows = (): string =>
    [
        '# Leaderboards',
        '',
        'Steamworks > Application > Stats & Achievements > Leaderboards (SR-B5). One row each. Writes:',
        'leave it at the default (clients may write); "Trusted" would refuse every upload the game makes.',
        'The game uploads a finished, recorded run with KeepBest, so Steam keeps each player\'s best.',
        'A board missing here is skipped quietly. Publish the changes for them to go live.',
        '',
        '| Name | Community Name | Sort Method | Display Type |',
        '|---|---|---|---|',
        ...STEAM_LEADERBOARDS.map(
            (board) => `| ${board.apiName} | ${board.displayName} | ${SORT_TEXT[board.sort]} | ${DISPLAY_TEXT[board.display]} |`
        ),
        '',
        'No row for the seeded trials: the client creates each of their boards on its first upload',
        '(`findOrCreateLeaderboard`, Descending, Numeric, the score ranked and the floor in the details), so they need none here:',
        '',
        '| Name pattern | What | Example |',
        '|---|---|---|',
        `| DAILY_<YYYYMMDD>_R<rules>[_<modifier>] | Today's descent, per UTC day and rules version; from 2026-12-19 the day's modifier code | ${dailyLeaderboardName('20261219', GAME_RULES_VERSION)} |`,
        `| WEEKLY_<YYYYWww>_R<rules>_<modifiers> | The weekly trial, per ISO week (UTC) and rules version, with the week's modifier code | ${weeklyLeaderboardName('2026W52', GAME_RULES_VERSION)} |`,
        '',
        'Modifier codes (`trialModifierCode`): K<kit code> a starting kit, W Wild, S the Scholar vow, P the Pin vow, D<n> a Depth.',
        ''
    ].join('\n');

if (process.argv[1]?.includes('steam-partner-config')) {
    if (process.argv.includes('--write')) {
        writeFileSync(fileURLToPath(new URL(`../${RICH_PRESENCE_VDF_PATH}`, import.meta.url)), renderRichPresenceVdf());
    }
    process.stdout.write(
        `${renderAchievementRows()}\n${renderRichPresenceRows()}\n${renderStatRows()}\n${renderLeaderboardRows()}`
    );
}
