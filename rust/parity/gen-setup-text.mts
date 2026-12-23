/**
 * Writes `rust/md-ui/src/data/setup_text.rs`: what the setup page offers (the Depths, the starting kits, the camp's
 * spending) and how each language writes a day and a week's ends.
 * Usage (repo root): node_modules/.bin/tsx rust/parity/gen-setup-text.mts [--check]
 */
import { readdirSync } from 'node:fs';
import { emit, q } from './gen-rust.mts';

await import('../../src/shared/game.ts');
const { DEPTH_RUNGS } = await import('../../src/shared/depth-rules.ts');
const { STARTING_KITS } = await import('../../src/shared/starting-kit-rules.ts');
const { CLASSIC_SETUP_COPY: COPY } = await import('../../src/renderer/copy/screenCopy.ts');
const { RUN_MODE_CATALOG } = await import('../../src/shared/run-mode-catalog.ts');

const camps = [['', COPY.campDefault], ['survive', COPY.campSurvive], ['study', COPY.campStudy], ['score', COPY.campScore], ['evolve', COPY.campEvolve]];
const table = RUN_MODE_CATALOG.find((mode) => mode.id === 'pass_and_play');
if (!table) throw new Error('the catalog has no Pass and Play');

// The formats of `dailyDateLabel` and `weekRangeLabel`, a pattern a month: {0} is the day, {1} the year.
const pattern = (locale: string, month: number, options: Intl.DateTimeFormatOptions): string =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: 'UTC', ...options })
        .formatToParts(Date.UTC(2026, month, 15))
        .map((part) => (part.type === 'day' ? '{0}' : part.type === 'year' ? '{1}' : part.value))
        .join('');
const months = Array.from({ length: 12 }, (_, month) => month);
const locales = readdirSync('src/locales').filter((file) => /^[a-z]{2}(-[A-Za-z]+)?\.json$/u.test(file)).map((file) => file.replace('.json', '')).filter((id) => id !== 'en-XA').sort();

emit('rust/md-ui/src/data/setup_text.rs', 'gen-setup-text.mts', [
    'use super::{Dates, Kit};',
    '',
    '/// The Depth\'s rungs, the first being Depth 1: (name, its rule).',
    'pub const DEPTHS: &[(&str, &str)] = &[',
    ...DEPTH_RUNGS.map((rung) => `    (${q(rung.name)}, ${q(rung.line)}),`),
    '];',
    'pub const KITS: &[Kit] = &[',
    ...STARTING_KITS.map((kit) => `    Kit { id: ${q(kit.id)}, name: ${q(kit.title)}, words: ${q(kit.body)}, art: ${q(kit.art)} },`),
    '];',
    '/// What the camp spends on by itself: (its name in the run, "" for the usual; what it says).',
    'pub const CAMPS: &[(&str, &str)] = &[',
    ...camps.map(([id, name]) => `    (${q(id)}, ${q(name)}),`),
    '];',
    '/// Pass and Play: what it is, and what it leaves alone.',
    `pub const TABLE: &str = ${q(table.shortDescription)};`,
    `pub const TABLE_NOTE: &str = ${q(table.eligibilityNote ?? '')};`,
    'pub const DATES: &[Dates] = &[',
    ...locales.map((id) => `    Dates {\n        language: ${q(id)},\n        long: [${months.map((m) => q(pattern(id, m, { month: 'long', year: 'numeric' }))).join(', ')}],\n        `
        + `short: [${months.map((m) => q(pattern(id, m, { month: 'short' }))).join(', ')}],\n    },`),
    '];'
]);
