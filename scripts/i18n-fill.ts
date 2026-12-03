/**
 * Fill the translation catalogs from English with the local model (docs/LOCALIZATION_PLAN.md).
 *
 *   yarn i18n:fill            write en.json from the `tr` calls, drop keys no code uses, and draft every
 *                             missing or stale translation with the local Ollama model, one request per
 *                             language per batch, each draft held to the glossary and the checks below
 *   yarn i18n:fill --check    offline: fail when a catalog misses a key, keeps a dead one, or holds a
 *                             translation made from older English (the source hashes in scripts/i18n/sources.json)
 *   yarn i18n:fill --dry-run  draft and validate, print the drafts, write nothing
 *   yarn i18n:fill --calibrate        run the draft checks over the existing catalogs and report
 *   yarn i18n:fill --propose-glossary print the most frequent rendering of each glossary term
 *
 * The English text is the key, so changed English shows up as a new key plus a dead one. What the key
 * does not show is a plural's `one` form changing under the same `other` key, or a translation made
 * before a fix to en.json: the sidecar records, per key, a hash of the English it was translated from.
 *
 * A draft is written only if it keeps its placeholders, ICU selectors, `**` marks, line breaks and
 * edge whitespace, leaves no English word the catalog never uses, stays within the language's length
 * ratio of the English, and uses the glossary's rendering of every game term the English uses. A draft
 * that fails twice is not written and the run exits 1 naming it.
 *
 * The model: I18N_LLM_BASE_URL (default http://127.0.0.1:11434/v1, OpenAI-compatible) and
 * I18N_LLM_MODEL (default qwen3.8:27b-mtp-q4_K_M). Catalogs are edited line by line: keys are inserted
 * at their sorted place and dead ones deleted, never the whole file rewritten.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { join } from 'node:path';
import { SHIPPING_LOCALES } from '../src/shared/i18n';
import { extractKeys, placeholders, requiredKeysFor, type ExtractedKeys } from './i18n-catalog';

const ROOT = process.cwd();
const LOCALES_DIR = join(ROOT, 'src', 'locales');
export const SOURCES_PATH = join(ROOT, 'scripts', 'i18n', 'sources.json');
export const GLOSSARY_PATH = join(ROOT, 'scripts', 'i18n', 'glossary.json');

export const TARGET_LOCALES = SHIPPING_LOCALES.filter((locale) => locale !== 'en');

export const LANGUAGE_NAMES: Record<string, string> = {
    de: 'German',
    es: 'Spanish (Spain)',
    fr: 'French',
    'pt-BR': 'Brazilian Portuguese',
    ru: 'Russian',
    'zh-Hans': 'Simplified Chinese',
};

// ---------------------------------------------------------------- sources and the diff

const PLURAL_SEPARATOR = '#';

export const pluralBase = (key: string): string | null => {
    const at = key.lastIndexOf(PLURAL_SEPARATOR);
    if (at <= 0) {
        return null;
    }
    const category = key.slice(at + 1);
    return ['zero', 'one', 'two', 'few', 'many', 'other'].includes(category) ? key.slice(0, at) : null;
};

/** The English a key is translated from: the key itself, or a plural's `one` and `other` forms. */
export const sourceTextOf = (key: string, extracted: Pick<ExtractedKeys, 'plurals'>): string => {
    const base = pluralBase(key);
    const forms = base === null ? undefined : extracted.plurals.get(base);
    return forms ? `one: ${forms.one}\nother: ${forms.other}` : key;
};

export const sourceHash = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 12);

/** Every key some target catalog must hold, with the hash of the English it must be translated from. */
export const expectedSources = (extracted: ExtractedKeys, locales: readonly string[] = TARGET_LOCALES): Map<string, string> => {
    const expected = new Map<string, string>();
    for (const locale of locales) {
        for (const key of requiredKeysFor(locale, extracted)) {
            if (!expected.has(key)) {
                expected.set(key, sourceHash(sourceTextOf(key, extracted)));
            }
        }
    }
    return expected;
};

export interface LocaleDiff {
    readonly locale: string;
    /** Required and absent or empty. */
    readonly missing: string[];
    /** Present, but translated from English that has changed since. */
    readonly stale: string[];
    /** Present with no recorded source: a hand-added translation `fill` adopts as it is. */
    readonly unrecorded: string[];
    /** Present and required by no code. */
    readonly dead: string[];
    /**
     * Present, but with whitespace before or after it that the English does not have (or lacks what it has):
     * the value each should have. Paragraphs are joined end to end, so a dropped trailing space glues two
     * sentences together. Drafts are held to this by `validateDraft`; these slipped in by hand or by adoption.
     */
    readonly edges?: Readonly<Record<string, string>>;
}

/** `value` with exactly the whitespace `english` has at its two ends. */
export const withEnglishEdges = (english: string, value: string): string => {
    const [lead, tail] = edge(english);
    return `${lead}${value.trim()}${tail}`;
};

export const diffCatalog = (
    locale: string,
    catalog: Readonly<Record<string, string>>,
    required: readonly string[],
    sources: Readonly<Record<string, string>>,
    expected: ReadonlyMap<string, string>,
    englishOf: (key: string) => string = (key) => key
): LocaleDiff => {
    const requiredSet = new Set(required);
    const missing: string[] = [];
    const stale: string[] = [];
    const unrecorded: string[] = [];
    const edges: Record<string, string> = {};
    for (const key of required) {
        const value = catalog[key];
        if (value === undefined || value.trim() === '') {
            missing.push(key);
            continue;
        }
        if (sources[key] === undefined) {
            unrecorded.push(key);
        } else if (sources[key] !== expected.get(key)) {
            stale.push(key);
        }
        const repaired = withEnglishEdges(englishOf(key), value);
        if (repaired !== value) edges[key] = repaired;
    }
    const dead = Object.keys(catalog).filter((key) => !requiredSet.has(key));
    return { locale, missing, stale, unrecorded, dead, edges };
};

/** Every reason `--check` fails: missing, stale, unrecorded and dead keys, and sidecar entries no key has. */
export const checkProblems = (diffs: readonly LocaleDiff[], sources: Readonly<Record<string, string>>, expected: ReadonlyMap<string, string>): string[] => {
    const problems: string[] = [];
    for (const diff of diffs) {
        for (const key of diff.missing) problems.push(`${diff.locale}: missing ${JSON.stringify(key)}`);
        for (const key of diff.stale) problems.push(`${diff.locale}: stale (the English changed since it was translated) ${JSON.stringify(key)}`);
        for (const key of diff.unrecorded) problems.push(`${diff.locale}: no source hash recorded for ${JSON.stringify(key)}`);
        for (const key of diff.dead) problems.push(`${diff.locale}: dead key ${JSON.stringify(key)}`);
        for (const key of Object.keys(diff.edges ?? {})) {
            problems.push(`${diff.locale}: whitespace at the ends differs from the English (yarn i18n:fill repairs it) ${JSON.stringify(key)}`);
        }
    }
    for (const key of Object.keys(sources)) {
        if (!expected.has(key)) problems.push(`scripts/i18n/sources.json: entry for a key no catalog needs ${JSON.stringify(key)}`);
    }
    return problems;
};

// ---------------------------------------------------------------- line-wise catalog edits

export interface CatalogEdit {
    /** Keys to insert at their sorted place, or whose value to replace where they stand. */
    readonly set?: Readonly<Record<string, string>>;
    readonly remove?: ReadonlySet<string> | readonly string[];
}

const entryLine = (indent: string, key: string, value: string): string => `${indent}${JSON.stringify(key)}: ${JSON.stringify(value)}`;

/**
 * Apply an edit to a catalog's text without reformatting it: one entry per line, lines kept as they
 * are, new keys inserted before the first key that sorts after them, commas fixed only where an entry
 * became or stopped being the last.
 */
export const editCatalogText = (text: string, edit: CatalogEdit): string => {
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const trailing = text.endsWith(eol) ? eol : '';
    const lines = (trailing ? text.slice(0, -eol.length) : text).split(eol);
    if (lines[0] !== '{' || lines[lines.length - 1] !== '}') {
        throw new Error('catalog is not a one-entry-per-line JSON object');
    }
    const parsed = JSON.parse(text) as Record<string, string>;
    const entries = lines.slice(1, -1).map((line) => {
        const match = /^(\s*)(".*)$/u.exec(line);
        if (!match) {
            throw new Error(`catalog line is not an entry: ${line}`);
        }
        const entry = JSON.parse(`{${match[2].replace(/,\s*$/u, '')}}`) as Record<string, string>;
        const [key] = Object.keys(entry);
        if (key === undefined || Object.keys(entry).length !== 1) {
            throw new Error(`catalog line holds more than one entry: ${line}`);
        }
        return { key, indent: match[1], line: match[2].replace(/,\s*$/u, '') };
    });
    if (entries.length !== Object.keys(parsed).length) {
        throw new Error('catalog lines and catalog keys disagree (duplicate keys?)');
    }
    const indent = entries[0]?.indent ?? '  ';
    const remove = new Set(edit.remove ?? []);
    const set = new Map(Object.entries(edit.set ?? {}));
    let out = entries.filter((entry) => !remove.has(entry.key));
    out = out.map((entry) => {
        const value = set.get(entry.key);
        if (value === undefined) {
            return entry;
        }
        set.delete(entry.key);
        return { ...entry, line: entryLine('', entry.key, value) };
    });
    for (const [key, value] of [...set].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
        const at = out.findIndex((entry) => entry.key > key);
        const fresh = { key, indent, line: entryLine('', key, value) };
        if (at === -1) out.push(fresh);
        else out.splice(at, 0, fresh);
    }
    const body = out.map((entry, index) => `${entry.indent}${entry.line}${index < out.length - 1 ? ',' : ''}`);
    return ['{', ...body, '}'].join(eol) + trailing;
};

/** Sidecar text: sorted, one entry per line, so an addition is an added line. */
export const sourcesText = (sources: Readonly<Record<string, string>>): string => {
    const keys = Object.keys(sources).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return `{\n${keys.map((key, index) => `  ${JSON.stringify(key)}: ${JSON.stringify(sources[key])}${index < keys.length - 1 ? ',' : ''}`).join('\n')}\n}\n`;
};

// ---------------------------------------------------------------- the glossary

export interface GlossaryLocaleTerm {
    readonly term: string;
    readonly forms: readonly string[];
    readonly enforce?: boolean;
    readonly note?: string;
}

export interface GlossaryTerm {
    readonly en: string;
    /** Where the English uses the term in this sense (case-insensitive unless `caseSensitive`). */
    readonly pattern: string;
    readonly caseSensitive?: boolean;
    readonly note?: string;
    readonly locales: Readonly<Record<string, GlossaryLocaleTerm>>;
}

export interface Glossary {
    /** How each catalog addresses the player; `forbid` words betray the other form of address. */
    readonly register?: Readonly<Record<string, { readonly note: string; readonly forbid?: readonly string[] }>>;
    readonly keepEnglish: readonly string[];
    readonly lengthRatio: Readonly<Record<string, { readonly min: number; readonly max: number }>>;
    readonly terms: readonly GlossaryTerm[];
}

export const readGlossary = (path = GLOSSARY_PATH): Glossary => JSON.parse(readFileSync(path, 'utf8')) as Glossary;

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

const NO_WORD_BOUNDARY = new Set(['zh-Hans']);

/**
 * Does `text` use one of the accepted forms? Whole words; a trailing `*` lets the word go on (an
 * ending), a leading `*` lets it start inside a word (a German compound); Chinese by substring.
 */
export const usesForm = (locale: string, text: string, forms: readonly string[]): boolean => {
    const lower = text.toLocaleLowerCase(locale);
    return forms.some((form) => {
        const openEnd = form.endsWith('*');
        const openStart = form.startsWith('*');
        const word = form.slice(openStart ? 1 : 0, openEnd ? -1 : undefined).toLocaleLowerCase(locale);
        if (NO_WORD_BOUNDARY.has(locale)) {
            return lower.includes(word);
        }
        return new RegExp(`${openStart ? '' : '(?<![\\p{L}\\p{M}])'}${escapeRegExp(word)}${openEnd ? '' : '(?![\\p{L}\\p{M}])'}`, 'u').test(lower);
    });
};

export const termsUsedBy = (english: string, glossary: Pick<Glossary, 'terms'>): GlossaryTerm[] =>
    glossary.terms.filter((term) => new RegExp(term.pattern, term.caseSensitive ? 'u' : 'iu').test(english));

/** Glossary problems with a translation: an enforced term the English uses and the translation lacks. */
export const glossaryProblems = (locale: string, english: string, translation: string, glossary: Pick<Glossary, 'terms'>): string[] =>
    termsUsedBy(english, glossary).flatMap((term) => {
        const rendering = term.locales[locale];
        if (!rendering || rendering.enforce === false || usesForm(locale, translation, rendering.forms)) {
            return [];
        }
        return [`glossary: "${term.en}" must be rendered as "${rendering.term}"`];
    });

// ---------------------------------------------------------------- validation

/** ICU arguments other than plain `{0}` placeholders: `{n, plural, one {…} other {…}}` keeps its keyword and selectors. */
export const icuSignature = (text: string): string => {
    const parts: string[] = [];
    for (const match of text.matchAll(/\{\s*(\w+)\s*,\s*(plural|select|selectordinal)\s*,/gu)) {
        parts.push(`${match[1]}:${match[2]}`);
    }
    if (parts.length > 0) {
        for (const match of text.matchAll(/(?:^|[\s,}])(=\d+|zero|one|two|few|many|other)\s*\{(?!\d+\})/gu)) {
            parts.push(match[1]);
        }
    }
    return parts.sort().join(',');
};

const count = (text: string, needle: string): number => text.split(needle).length - 1;
const edge = (text: string): [string, string] => [/^\s*/u.exec(text)?.[0] ?? '', /\s*$/u.exec(text)?.[0] ?? ''];

/** Words of a catalog's translations, lower-cased: an English word the catalog already uses is a loanword it accepts. */
export const catalogVocabulary = (locale: string, catalog: Readonly<Record<string, string>>): Set<string> => {
    const words = new Set<string>();
    for (const value of Object.values(catalog)) {
        for (const word of value.toLocaleLowerCase(locale).split(/[^\p{L}\p{M}]+/u)) {
            if (word) words.add(word);
        }
    }
    return words;
};

const englishWords = (text: string): string[] =>
    text
        .replace(/\{[^}]*\}/gu, ' ')
        .split(/[^A-Za-z]+/u)
        .filter((word) => word.length >= 4);

export interface ValidationContext {
    readonly glossary: Glossary;
    /** Words the locale's catalog already uses. */
    readonly vocabulary: ReadonlySet<string>;
}

/**
 * Everything wrong with `translation` as the `locale` rendering of `english`. Empty means it may be written.
 */
export const validateDraft = (locale: string, english: string, translation: unknown, context: ValidationContext): string[] => {
    if (typeof translation !== 'string' || translation.trim() === '') {
        return ['empty or not a string'];
    }
    const problems: string[] = [];
    if (placeholders(translation) !== placeholders(english)) {
        problems.push(`placeholders: expected [${placeholders(english)}], got [${placeholders(translation)}]`);
    }
    if (icuSignature(translation) !== icuSignature(english)) {
        problems.push('ICU plural/select structure differs from the English');
    }
    if (count(translation, '**') !== count(english, '**')) {
        problems.push(`bold marks: expected ${count(english, '**')} "**", got ${count(translation, '**')}`);
    }
    if (count(translation, '\n') !== count(english, '\n')) {
        problems.push('line breaks differ from the English');
    }
    const [lead, tail] = edge(english);
    const [draftLead, draftTail] = edge(translation);
    if (lead !== draftLead || tail !== draftTail) {
        problems.push(`edge whitespace: the English has ${JSON.stringify(lead)} before and ${JSON.stringify(tail)} after; keep it exactly`);
    }
    const kept = new Set(context.glossary.keepEnglish.flatMap((name) => englishWords(name).map((word) => word.toLowerCase())));
    if (icuSignature(english) !== '') {
        for (const word of ['plural', 'select', 'selectordinal', 'zero', 'one', 'two', 'few', 'many', 'other']) kept.add(word);
    }
    const leftover = englishWords(english).filter((word) => {
        const lower = word.toLowerCase();
        return !kept.has(lower) && !context.vocabulary.has(lower) && new RegExp(`(?<![\\p{L}\\p{M}])${escapeRegExp(word)}(?![\\p{L}\\p{M}])`, 'iu').test(translation);
    });
    if (leftover.length > 0) {
        problems.push(`untranslated English: ${[...new Set(leftover)].join(', ')}`);
    } else if (translation.trim() === english.trim()) {
        // Short labels slip under the word and length thresholds; a copy of the English passes only if
        // every word in it is a kept name or a word the catalog already uses.
        const foreign = english
            .replace(/\{[^}]*\}/gu, ' ')
            .split(/[^A-Za-z]+/u)
            .filter((word) => word.length >= 2 && !kept.has(word.toLowerCase()) && !context.vocabulary.has(word.toLowerCase()));
        if (foreign.length > 0) {
            problems.push(`untranslated English: identical to the English (${foreign.join(', ')})`);
        }
    }
    const ratio = context.glossary.lengthRatio[locale];
    const bare = (text: string): number => text.replace(/\{\d+\}/gu, '').trim().length;
    if (ratio && bare(english) >= 12) {
        const value = bare(translation) / bare(english);
        if (value < ratio.min || value > ratio.max) {
            problems.push(`length: ${value.toFixed(2)}x the English, outside ${ratio.min}-${ratio.max}x`);
        }
    }
    const forbidden = (context.glossary.register?.[locale]?.forbid ?? []).filter((word) => usesForm(locale, translation, [word]) && !usesForm(locale, english, [word]));
    if (forbidden.length > 0) {
        problems.push(`register: ${forbidden.join(', ')}; ${context.glossary.register?.[locale]?.note ?? ''}`);
    }
    problems.push(...glossaryProblems(locale, english, translation, context.glossary));
    return problems;
};

/** The English a catalog key's translation renders: the key, or the plural form for its category. */
export const englishFor = (key: string, extracted: Pick<ExtractedKeys, 'plurals'>): string => {
    const base = pluralBase(key);
    if (base === null) {
        return key;
    }
    const forms = extracted.plurals.get(base);
    const category = key.slice(base.length + 1);
    return forms ? (category === 'one' ? forms.one : forms.other) : base;
};

// ---------------------------------------------------------------- drafting with the model

export interface DraftUnit {
    readonly id: string;
    /** Catalog keys this unit fills: one, or every plural category the locale needs. */
    readonly keys: readonly string[];
    readonly english?: string;
    readonly plural?: { readonly one: string; readonly other: string; readonly categories: readonly string[] };
    readonly where?: string;
    /** The translation a stale key had: the English changed, so it is revised rather than redone. */
    readonly previous?: string | Readonly<Record<string, string>>;
}

/**
 * Group a locale's to-do keys into units: a plain key each, a plural's categories together. A key the
 * catalog already holds (a stale one) carries its current translation along.
 */
export const draftUnits = (keys: readonly string[], extracted: ExtractedKeys, catalog: Readonly<Record<string, string>> = {}): DraftUnit[] => {
    const units: DraftUnit[] = [];
    const plurals = new Map<string, string[]>();
    for (const key of keys) {
        const base = pluralBase(key);
        if (base !== null && extracted.plurals.has(base)) {
            plurals.set(base, [...(plurals.get(base) ?? []), key]);
        } else {
            units.push({ id: String(units.length + 1), keys: [key], english: key, where: extracted.keys.get(key)?.[0], ...(catalog[key] ? { previous: catalog[key] } : {}) });
        }
    }
    for (const [base, pluralKeys] of plurals) {
        const forms = extracted.plurals.get(base);
        if (!forms) continue;
        const previous = Object.fromEntries(pluralKeys.filter((key) => catalog[key]).map((key) => [key.slice(base.length + 1), catalog[key] as string]));
        units.push({
            id: String(units.length + 1),
            keys: pluralKeys.sort(),
            plural: { one: forms.one, other: forms.other, categories: pluralKeys.map((key) => key.slice(base.length + 1)).sort() },
            ...(forms.where ? { where: forms.where } : {}),
            ...(Object.keys(previous).length > 0 ? { previous } : {}),
        });
    }
    return units;
};

export type ChatFn = (messages: readonly { role: 'system' | 'user'; content: string }[]) => Promise<string>;

const PLURAL_HELP: Record<string, string> = {
    ru: 'Russian plural categories: one = 1, 21, 31… (1 пара); few = 2-4, 22-24… (2 пары); many = 0, 5-20, 25-30… (5 пар); other = fractions.',
    'zh-Hans': 'Chinese has only the category "other".',
};

export const buildPrompt = (locale: string, units: readonly DraftUnit[], glossary: Glossary, retryNotes?: ReadonlyMap<string, string[]>): { system: string; user: string } => {
    const language = LANGUAGE_NAMES[locale] ?? locale;
    const englishOfUnits = units.map((unit) => unit.english ?? `${unit.plural?.one} ${unit.plural?.other}`).join('\n');
    const terms = termsUsedBy(englishOfUnits, glossary).filter((term) => term.locales[locale]);
    const glossaryLines = terms.map((term) => {
        const rendering = term.locales[locale];
        return `- ${term.en} -> ${rendering?.term}${term.note ? ` (${term.note})` : ''}${rendering?.note ? ` [${rendering.note}]` : ''}`;
    });
    const system = [
        `You translate the interface text of Memory Dungeon, a dark-fantasy memory-card roguelike, from English into ${language}.`,
        'Rules:',
        '- Translate every item fully and naturally, in the register of a game interface. Keep the meaning exact: do not add or drop information.',
        '- Keep every placeholder such as {0} or {1} exactly as written, the same number of times. Keep **bold marks** around the matching words.',
        '- Keep leading and trailing spaces and punctuation exactly as in the English.',
        ...(glossary.register?.[locale] ? [`- ${glossary.register[locale].note}`] : []),
        `- Keep these names in English: ${glossary.keepEnglish.join(', ')}.`,
        `- Use the game's own terms exactly as this glossary gives them (inflect them as the grammar needs):`,
        ...(glossaryLines.length > 0 ? glossaryLines : ['- (no glossary terms in this batch)']),
        `- For a plural item, give one translation per requested category, each a full sentence for that count. ${PLURAL_HELP[locale] ?? ''}`,
        '- An item with "where" names the source file and line that shows it: read the file name for the sense (a word like "dealt" means cards dealt, not damage).',
        '- An item with "previousTranslation" is a revision: its English changed slightly. Keep the previous wording and sense wherever the new English still says the same.',
        'Reply with only a JSON object: each item id mapped to its translation (a string), or for a plural item to an object of category -> translation.',
    ].join('\n');
    const items = units.map((unit) => {
        const notes = retryNotes?.get(unit.id);
        const base = unit.plural
            ? { id: unit.id, plural: { one: unit.plural.one, other: unit.plural.other }, categories: unit.plural.categories }
            : { id: unit.id, en: unit.english };
        const withContext = { ...base, ...(unit.where ? { where: unit.where } : {}), ...(unit.previous ? { previousTranslation: unit.previous } : {}) };
        return notes ? { ...withContext, previousAttemptRejected: notes } : withContext;
    });
    return { system, user: JSON.stringify({ items }, null, 1) };
};

const parseReply = (reply: string): Record<string, unknown> => {
    const start = reply.indexOf('{');
    const end = reply.lastIndexOf('}');
    if (start === -1 || end <= start) {
        throw new Error(`model reply is not JSON: ${reply.slice(0, 200)}`);
    }
    return JSON.parse(reply.slice(start, end + 1)) as Record<string, unknown>;
};

export interface DraftResult {
    readonly drafts: Record<string, string>;
    readonly failures: { key: string; problems: string[]; draft?: unknown }[];
}

const unitLength = (unit: DraftUnit): number => (unit.english ?? `${unit.plural?.one} ${unit.plural?.other}`).length;

/** Split units into requests of at most `maxUnits` items and about `maxChars` characters of English. */
export const batchUnits = (units: readonly DraftUnit[], maxUnits = 20, maxChars = 2500): DraftUnit[][] => {
    const batches: DraftUnit[][] = [];
    let current: DraftUnit[] = [];
    let chars = 0;
    for (const unit of units) {
        if (current.length > 0 && (current.length >= maxUnits || chars + unitLength(unit) > maxChars)) {
            batches.push(current);
            current = [];
            chars = 0;
        }
        current.push(unit);
        chars += unitLength(unit);
    }
    if (current.length > 0) batches.push(current);
    return batches;
};

/** Draft and validate units against the model, one request per batch, retrying failed units once. */
export const draftLocale = async (
    locale: string,
    units: readonly DraftUnit[],
    extracted: ExtractedKeys,
    context: ValidationContext,
    chat: ChatFn,
    batchSize = 20,
    log: (line: string) => void = () => {}
): Promise<DraftResult> => {
    const drafts: Record<string, string> = {};
    const failures: DraftResult['failures'] = [];
    const attempt = async (batch: readonly DraftUnit[], notes?: Map<string, string[]>): Promise<Map<string, { problems: string[]; draft?: unknown }>> => {
        const prompt = buildPrompt(locale, batch, context.glossary, notes);
        let reply: Record<string, unknown> = {};
        let transportError: string | null = null;
        try {
            reply = parseReply(await chat([{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }]));
        } catch (error) {
            transportError = (error as Error).message.slice(0, 300);
            log(`${locale}: ${transportError}`);
        }
        const failed = new Map<string, { problems: string[]; draft?: unknown }>();
        for (const unit of batch) {
            if (transportError !== null) {
                failed.set(unit.id, { problems: [`no draft: ${transportError}`] });
                continue;
            }
            const answer = reply[unit.id];
            const unitDrafts: Record<string, string> = {};
            const problems: string[] = [];
            for (const key of unit.keys) {
                const draft = unit.plural ? (answer as Record<string, unknown> | undefined)?.[key.slice(key.lastIndexOf('#') + 1)] : answer;
                const keyProblems = validateDraft(locale, englishFor(key, extracted), draft, context);
                if (keyProblems.length > 0) {
                    problems.push(...(unit.plural ? keyProblems.map((problem) => `${key.slice(key.lastIndexOf('#') + 1)}: ${problem}`) : keyProblems));
                } else {
                    unitDrafts[key] = draft as string;
                }
            }
            if (problems.length > 0) {
                failed.set(unit.id, { problems, draft: answer });
            } else {
                Object.assign(drafts, unitDrafts);
            }
        }
        return failed;
    };
    for (const [index, batch] of batchUnits(units, batchSize).entries()) {
        log(`${locale}: drafting batch ${index + 1} (${batch.length} item(s), ${units.length} in all)`);
        const failed = await attempt(batch);
        if (failed.size === 0) continue;
        const retry = batch.filter((unit) => failed.has(unit.id));
        log(`${locale}: retrying ${retry.length} rejected draft(s)`);
        const again = await attempt(retry, new Map([...failed].map(([id, value]) => [id, value.problems])));
        for (const unit of retry) {
            const result = again.get(unit.id);
            if (result) {
                for (const key of unit.keys) failures.push({ key, problems: result.problems, draft: result.draft });
            }
        }
    }
    return { drafts, failures };
};

/**
 * POST JSON over node:http, waiting as long as `timeoutMs`: a busy shared GPU can take minutes before
 * the first byte, past fetch's fixed five-minute header timeout.
 */
const postJson = (url: string, payload: unknown, timeoutMs: number): Promise<{ status: number; text: string }> =>
    new Promise((resolve, reject) => {
        const target = new URL(url);
        const send = target.protocol === 'https:' ? httpsRequest : httpRequest;
        const body = JSON.stringify(payload);
        const request = send(target, { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, (response) => {
            const chunks: Buffer[] = [];
            response.on('data', (chunk: Buffer) => chunks.push(chunk));
            response.on('end', () => resolve({ status: response.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
            response.on('error', reject);
        });
        request.setTimeout(timeoutMs, () => request.destroy(new Error(`local model: no reply within ${Math.round(timeoutMs / 1000)} s`)));
        request.on('error', (error) => reject(new Error(`local model unreachable at ${url}: ${error.message}`)));
        request.end(body);
    });

/** The OpenAI-compatible chat call to the local model, thinking off, JSON out. */
export const ollamaChat =
    (
        baseUrl = process.env.I18N_LLM_BASE_URL ?? 'http://127.0.0.1:11434/v1',
        model = process.env.I18N_LLM_MODEL ?? 'qwen3.8:27b-mtp-q4_K_M',
        timeoutMs = Number(process.env.I18N_LLM_TIMEOUT_MS ?? 30 * 60_000)
    ): ChatFn =>
    async (messages) => {
        const response = await postJson(
            `${baseUrl.replace(/\/$/u, '')}/chat/completions`,
            { model, messages, temperature: 0.2, reasoning_effort: 'none', response_format: { type: 'json_object' } },
            timeoutMs
        );
        if (response.status < 200 || response.status >= 300) {
            throw new Error(`local model: HTTP ${response.status} ${response.text}`);
        }
        const body = JSON.parse(response.text) as { choices?: { message?: { content?: string } }[] };
        return body.choices?.[0]?.message?.content ?? '';
    };

// ---------------------------------------------------------------- calibration and the glossary proposal

const readJson = <T>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : fallback);
const readCatalog = (locale: string): Record<string, string> => readJson(join(LOCALES_DIR, `${locale}.json`), {});

/** How often each catalog already renders each glossary term its own way. */
export const glossaryCompliance = (
    glossary: Pick<Glossary, 'terms'>,
    catalogs: Readonly<Record<string, Readonly<Record<string, string>>>>,
    extracted: Pick<ExtractedKeys, 'plurals'>
): { term: string; locale: string; uses: number; total: number }[] => {
    const rows: { term: string; locale: string; uses: number; total: number }[] = [];
    for (const term of glossary.terms) {
        const pattern = new RegExp(term.pattern, term.caseSensitive ? 'u' : 'iu');
        for (const [locale, rendering] of Object.entries(term.locales)) {
            const catalog = catalogs[locale] ?? {};
            let uses = 0;
            let total = 0;
            for (const [key, value] of Object.entries(catalog)) {
                if (!pattern.test(englishFor(key, extracted))) continue;
                total += 1;
                if (usesForm(locale, value, rendering.forms)) uses += 1;
            }
            rows.push({ term: term.en, locale, uses, total });
        }
    }
    return rows;
};

const calibrate = (extracted: ExtractedKeys): void => {
    const glossary = readGlossary();
    const catalogs = Object.fromEntries(TARGET_LOCALES.map((locale) => [locale, readCatalog(locale)]));
    for (const row of glossaryCompliance(glossary, catalogs, extracted)) {
        const enforce = glossary.terms.find((term) => term.en === row.term)?.locales[row.locale]?.enforce !== false;
        console.log(`glossary ${row.term.padEnd(10)} ${row.locale.padEnd(8)} ${row.uses}/${row.total} ${row.total ? ((100 * row.uses) / row.total).toFixed(0) : '-'}%${enforce ? '' : ' (not enforced)'}`);
    }
    for (const locale of TARGET_LOCALES) {
        const catalog = catalogs[locale] ?? {};
        const context = { glossary, vocabulary: catalogVocabulary(locale, catalog) };
        const byCheck = new Map<string, number>();
        const samples = new Map<string, string>();
        for (const [key, value] of Object.entries(catalog)) {
            for (const problem of validateDraft(locale, englishFor(key, extracted), value, context)) {
                const check = problem.split(':')[0] ?? problem;
                byCheck.set(check, (byCheck.get(check) ?? 0) + 1);
                if (!samples.has(check)) samples.set(check, `${JSON.stringify(key).slice(0, 90)} -> ${JSON.stringify(value).slice(0, 90)} (${problem})`);
            }
        }
        console.log(`${locale}: ${Object.keys(catalog).length} translations; failing checks: ${[...byCheck].map(([check, n]) => `${check} ${n}`).join(', ') || 'none'}`);
        for (const sample of samples.values()) console.log(`    e.g. ${sample}`);
    }
};

const proposeGlossary = (extracted: ExtractedKeys): void => {
    const glossary = readGlossary();
    const proposal: Record<string, Record<string, string>> = {};
    for (const term of glossary.terms) {
        const pattern = new RegExp(term.pattern, term.caseSensitive ? 'u' : 'iu');
        proposal[term.en] = {};
        for (const locale of TARGET_LOCALES) {
            const catalog = readCatalog(locale);
            const inside = new Map<string, number>();
            const outside = new Map<string, number>();
            let nInside = 0;
            let nOutside = 0;
            for (const [key, value] of Object.entries(catalog)) {
                const hit = pattern.test(englishFor(key, extracted));
                const words = new Set(
                    locale === 'zh-Hans'
                        ? [...value.matchAll(/[一-鿿]{1,3}/gu)].flatMap((m) => [...m[0]].map((_, i, chars) => chars.slice(i, i + 2).join('')))
                        : value.toLocaleLowerCase(locale).split(/[^\p{L}\p{M}]+/u).filter((word) => word.length > 1)
                );
                if (hit) nInside += 1;
                else nOutside += 1;
                for (const word of words) (hit ? inside : outside).set(word, ((hit ? inside : outside).get(word) ?? 0) + 1);
            }
            const best = [...inside]
                .map(([word, n]) => ({ word, n, score: n / Math.max(1, nInside) - (outside.get(word) ?? 0) / Math.max(1, nOutside) }))
                .sort((a, b) => b.score - a.score)[0];
            proposal[term.en][locale] = best ? `${best.word} (${best.n}/${nInside})` : '-';
        }
    }
    console.log(JSON.stringify(proposal, null, 2));
};

// ---------------------------------------------------------------- the command

const main = async (): Promise<void> => {
    const args = new Set(process.argv.slice(2));
    const extracted = extractKeys();
    if (args.has('--calibrate')) return calibrate(extracted);
    if (args.has('--propose-glossary')) return proposeGlossary(extracted);

    const expected = expectedSources(extracted);
    const sources = readJson<Record<string, string>>(SOURCES_PATH, {});
    const englishKeys = requiredKeysFor('en', extracted);
    const english = readCatalog('en');
    const englishStale = englishKeys.length !== Object.keys(english).length || englishKeys.some((key) => english[key] !== key);

    if (args.has('--check')) {
        const diffs = TARGET_LOCALES.map((locale) => diffCatalog(locale, readCatalog(locale), requiredKeysFor(locale, extracted), sources, expected, (key) => englishFor(key, extracted)));
        const problems = checkProblems(diffs, sources, expected);
        if (englishStale) problems.unshift('src/locales/en.json is stale');
        for (const problem of problems.slice(0, 40)) console.error(problem);
        if (problems.length > 0) {
            console.error(`i18n:fill --check: ${problems.length} problem(s); run yarn i18n:fill`);
            process.exit(1);
        }
        console.log(`i18n:fill --check: ${englishKeys.length} keys translated from the current English in ${TARGET_LOCALES.length} languages`);
        return;
    }

    const dryRun = args.has('--dry-run');
    const write = (path: string, text: string): void => {
        if (!dryRun) writeFileSync(path, text);
    };
    if (englishStale) {
        const enPath = join(LOCALES_DIR, 'en.json');
        const required = new Set(englishKeys);
        const set = Object.fromEntries(englishKeys.filter((key) => english[key] !== key).map((key) => [key, key]));
        const remove = Object.keys(english).filter((key) => !required.has(key));
        write(enPath, editCatalogText(readFileSync(enPath, 'utf8'), { set, remove }));
        console.log(`src/locales/en.json: ${Object.keys(set).length} key(s) added, ${remove.length} removed`);
    }

    const glossary = readGlossary();
    const chat = ollamaChat();
    const failedKeys = new Set<string>();
    let failureCount = 0;
    for (const locale of TARGET_LOCALES) {
        const path = join(LOCALES_DIR, `${locale}.json`);
        const catalog = readCatalog(locale);
        const diff = diffCatalog(locale, catalog, requiredKeysFor(locale, extracted), sources, expected, (key) => englishFor(key, extracted));
        const todo = [...diff.missing, ...diff.stale];
        const edges = diff.edges ?? {};
        if (todo.length === 0 && diff.dead.length === 0 && Object.keys(edges).length === 0) continue;
        console.log(`${locale}: ${diff.missing.length} missing, ${diff.stale.length} stale, ${diff.dead.length} dead, ${Object.keys(edges).length} with the wrong whitespace at the ends`);
        let result: DraftResult = { drafts: {}, failures: [] };
        if (todo.length > 0) {
            const context = { glossary, vocabulary: catalogVocabulary(locale, catalog) };
            result = await draftLocale(locale, draftUnits(todo, extracted, catalog), extracted, context, chat, 20, (line) => console.log(line));
        }
        for (const [key, value] of Object.entries(result.drafts)) {
            const category = pluralBase(key) === null ? '' : ` [${key.slice(key.lastIndexOf('#') + 1)}]`;
            console.log(`  ${locale}${category} ${JSON.stringify(englishFor(key, extracted))}\n      -> ${JSON.stringify(value)}`);
        }
        for (const failure of result.failures) {
            failedKeys.add(failure.key);
            failureCount += 1;
            console.error(`  ${locale} REJECTED ${JSON.stringify(failure.key)}: ${failure.problems.join('; ')}; draft ${JSON.stringify(failure.draft)}`);
        }
        write(path, editCatalogText(readFileSync(path, 'utf8'), { set: { ...edges, ...result.drafts }, remove: diff.dead }));
    }

    // Record a key's source once every catalog holds a translation of the current English.
    const after = Object.fromEntries(TARGET_LOCALES.map((locale) => [locale, dryRun ? {} : readCatalog(locale)]));
    const requiredBy = Object.fromEntries(TARGET_LOCALES.map((locale) => [locale, new Set(requiredKeysFor(locale, extracted))]));
    const next: Record<string, string> = {};
    for (const [key, hash] of expected) {
        const complete = TARGET_LOCALES.every((locale) => !requiredBy[locale]?.has(key) || (after[locale]?.[key] ?? '').trim() !== '');
        if (complete && !failedKeys.has(key)) next[key] = hash;
        else if (sources[key] !== undefined) next[key] = sources[key];
    }
    write(SOURCES_PATH, sourcesText(next));
    if (failureCount > 0) {
        console.error(`i18n:fill: ${failureCount} draft(s) rejected twice and not written; translate them by hand or rerun`);
        process.exit(1);
    }
    console.log(`i18n:fill: done${dryRun ? ' (dry run, nothing written)' : ''}`);
};

if (process.argv[1] && /i18n-fill\.ts$/u.test(process.argv[1])) {
    main().catch((error: unknown) => {
        console.error(error);
        process.exit(1);
    });
}
