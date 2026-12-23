/**
 * Writes `rust/md-ui/src/data/settings_text.rs`: every control of the TypeScript settings screen (its category, tab,
 * heading, label, note, range and choices) and the words around them, read from `SettingsScreen.tsx` and its copy files so
 * the two cannot drift. The screen's JSX is parsed, never run.
 * Usage (repo root): node_modules/.bin/tsx rust/parity/gen-settings-text.mts [--check]
 */
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { emit, keyed, q } from './gen-rust.mts';
import { tr } from '../../src/shared/i18n.ts';
import { SETTINGS_NUMERIC_RANGES } from '../../src/shared/save-data.ts';
import { SETTINGS_FOOTER_HINT, SETTINGS_HINTS } from '../../src/renderer/copy/settingsHints.ts';
import { pairProximityUiStrings } from '../../src/renderer/ui/strings/pairProximityUi.ts';
import { SETTINGS_CATEGORIES, SETTINGS_SUBSECTIONS } from '../../src/renderer/components/settingsNavigationModel.ts';
import { COMPONENT_PROSE } from '../../src/renderer/copy/componentProse.ts';
import { KEY_ACTION_LABELS, KEY_BINDINGS_COPY } from '../../src/renderer/copy/keyBindingsCopy.ts';
import { DEFAULT_KEY_BINDINGS, KEY_ACTION_IDS, RESERVED_KEY_CODES } from '../../src/shared/key-bindings.ts';
import { PATCH_NOTES } from '../../src/renderer/copy/patchNotesCopy.ts';
import { CREDIT_GROUPS } from '../../src/renderer/copy/aboutCopy.ts';

const file = 'src/renderer/components/SettingsScreen.tsx';
const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
/** An attribute's value, worked out from the constants the screen itself imports. */
const scope = { tr, SETTINGS_HINTS, SETTINGS_NUMERIC_RANGES, pairProximityUiStrings, KEY_BINDINGS_COPY };
const value = (text: string): unknown => new Function(...Object.keys(scope), `return (${text})`)(...Object.values(scope));

const rows: string[] = [];
const visit = (node: ts.Node, at: { category: string; tab: string; heading: string }): void => {
    let here = at;
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || ts.isConditionalExpression(node)) {
        const test = (ts.isConditionalExpression(node) ? node.condition : node.left).getText(source);
        const category = /activeCategory === '(\w+)'/.exec(test)?.[1];
        if (category) here = { ...here, category, tab: /showSubsection\('(\w+)'\)/.exec(test)?.[1] ?? 'effects' };
    }
    if (ts.isJsxOpeningLikeElement(node)) {
        const attrs = new Map(node.attributes.properties.filter(ts.isJsxAttribute).map((a) => {
            const init = a.initializer;
            return [a.name.getText(source), !init ? 'true' : ts.isJsxExpression(init) ? init.expression!.getText(source) : init.getText(source)] as const;
        }));
        const name = node.tagName.getText(source);
        if (['ToggleRow', 'SliderRow', 'SegmentedControl'].includes(name)) {
            const key = /patchSettings\('(\w+)'/.exec(attrs.get('onChange')!)?.[1] ?? 'comboPopEffects';
            const kind = name === 'ToggleRow'
                ? 'Kind::Toggle'
                : name === 'SliderRow'
                  ? `Kind::Slider { min: ${f(value(attrs.get('min')!))}, max: ${f(value(attrs.get('max')!))}, step: ${f(value(attrs.get('step')!))}, percent: ${attrs.get('valueLabel')!.includes('%')} }`
                  : `Kind::Choice(&[${(value(attrs.get('options')!) as Array<{ label: string; value: string }>).map((o) => `(${q(o.value)}, ${q(o.label)})`).join(', ')}])`;
            rows.push(`    Row { category: ${q(here.category)}, tab: ${q(here.tab)}, heading: ${q(here.heading)}, key: ${q(key)}, label: ${q(value(attrs.get('label')!) as string)}, hint: ${q(value(attrs.get('hint')!) as string)}, kind: ${kind} },`);
        }
    }
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === 'SettingsSection') {
        const title = node.openingElement.attributes.properties.filter(ts.isJsxAttribute).find((a) => a.name.getText(source) === 'title')!.initializer!;
        try {
            here = { ...here, heading: value((title as ts.JsxExpression).expression!.getText(source)) as string };
        } catch { /* About's headings come from its own copy and hold no control. */ }
    }
    ts.forEachChild(node, (child) => visit(child, here));
};
const f = (n: unknown): string => (Number.isInteger(n) ? `${n as number}.0` : String(n));
visit(source, { category: '', tab: '', heading: '' });
if (rows.length < 25 || rows.some((row) => row.includes('category: ""') || row.includes('heading: ""'))) throw new Error(`the screen's shape changed: ${rows.length} controls\n${rows.join('\n')}`);

const words: Record<string, string> = {
    VERSION: (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version,
    FOOTER_HINT: SETTINGS_FOOTER_HINT,
    COLOUR_VISION: SETTINGS_HINTS.colourVision,
    TAP_TWO_CARDS: COMPONENT_PROSE.settingsScreenTapTwoCardsTo,
    PAUSES: keyed((key) => tr`${key} pauses.`),
    LANGUAGE_IN_RUN: COMPONENT_PROSE.languageRowChangeTheLanguageFrom,
    NOTHING_IS_SENT: COMPONENT_PROSE.settingsScreenNothingAboutHowYou,
    SAVES_STAY: COMPONENT_PROSE.settingsScreenSavesStayOnThis,
    RESET_LEAD: COMPONENT_PROSE.settingsScreenPutsEverySettingBack,
    KEYS_TITLE: KEY_BINDINGS_COPY.title,
    KEYS_LEAD: KEY_BINDINGS_COPY.lead,
    KEYS_CHANGE: KEY_BINDINGS_COPY.change,
    KEYS_LISTENING: KEY_BINDINGS_COPY.listening,
    KEYS_LISTENING_HINT: KEY_BINDINGS_COPY.listeningHint,
    KEYS_RESET: KEY_BINDINGS_COPY.reset,
    KEYS_RESERVED: keyed(KEY_BINDINGS_COPY.reserved),
    // The holder is said twice, and the catalog numbers each place on its own.
    KEYS_TAKEN: keyed(KEY_BINDINGS_COPY.taken).replace('{1} another', '{2} another'),
    KEYS_SAVED: keyed(KEY_BINDINGS_COPY.saved)
};

emit('rust/md-ui/src/data/settings_text.rs', 'gen-settings-text.mts', [
    'use super::{Credit, Kind, Row};',
    '',
    '/// (id, name, note) of each category, in the ladder\'s order.',
    'pub const CATEGORIES: &[(&str, &str, &str)] = &[',
    ...SETTINGS_CATEGORIES.map((c) => `    (${q(c.id)}, ${q(c.label)}, ${q(c.note)}),`),
    '];',
    '/// (category, id, name) of each tab.',
    'pub const TABS: &[(&str, &str, &str)] = &[',
    ...Object.entries(SETTINGS_SUBSECTIONS).flatMap(([category, tabs]) => tabs.map((t) => `    (${q(category)}, ${q(t.id)}, ${q(t.label)}),`)),
    '];',
    '/// Every control the TypeScript screen has, shown here or not (`screens/settings.rs`).',
    'pub const ROWS: &[Row] = &[',
    ...rows,
    '];',
    '/// (action, name, its default key as `KeyboardEvent.code`).',
    'pub const KEY_ACTIONS: &[(&str, &str, &str)] = &[',
    ...KEY_ACTION_IDS.map((id) => `    (${q(id)}, ${q(KEY_ACTION_LABELS[id])}, ${q(DEFAULT_KEY_BINDINGS[id])}),`),
    '];',
    `pub const RESERVED_KEYS: &[&str] = &[${[...RESERVED_KEY_CODES].map(q).join(', ')}];`,
    '/// What\'s new: (the week\'s Monday, its lines), newest first.',
    'pub const PATCH_NOTES: &[(&str, &[&str])] = &[',
    ...PATCH_NOTES.map((n) => `    (${q(n.week)}, &[${n.items.map(q).join(', ')}]),`),
    '];',
    `pub const WEEK_OF: &str = ${q(keyed((week) => tr`Week of ${week}`))};`,
    '/// Who made the game and its art and sound. The software licences are not here: they are the TypeScript build\'s.',
    'pub const CREDITS: &[(&str, &[Credit])] = &[',
    ...CREDIT_GROUPS.map((g) => `    (${q(g.title)}, &[${g.lines.map((l) => `(${q(l.what)}, ${q(l.who)}, ${q(l.note ?? '')})`).join(', ')}]),`),
    '];',
    ...Object.entries(words).map(([name, text]) => `pub const ${name}: &str = ${q(text)};`)
]);
