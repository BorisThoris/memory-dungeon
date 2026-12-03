import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractKeys, requiredKeysFor, type ExtractedKeys } from '../../scripts/i18n-catalog';
import {
    batchUnits,
    buildPrompt,
    checkProblems,
    diffCatalog,
    draftLocale,
    draftUnits,
    editCatalogText,
    englishFor,
    expectedSources,
    glossaryCompliance,
    glossaryProblems,
    readGlossary,
    sourceHash,
    sourceTextOf,
    sourcesText,
    TARGET_LOCALES,
    usesForm,
    validateDraft,
    withEnglishEdges,
    type ChatFn,
    type Glossary,
} from '../../scripts/i18n-fill';

/*
 * yarn i18n:fill (scripts/i18n-fill.ts): the diff against en.json, stale detection through the
 * source hashes, the checks every model draft must pass, the glossary, and line-wise catalog edits.
 * The model is mocked; the last block holds the real catalogs to `--check`.
 */

const extracted = (keys: string[], plurals: Record<string, { one: string; other: string; where?: string }> = {}): ExtractedKeys => ({
    keys: new Map(keys.map((key) => [key, ['src/x.ts:1']])),
    plurals: new Map(Object.entries(plurals)),
});

const GLOSSARY: Glossary = {
    keepEnglish: ['Memory Dungeon', 'Codex'],
    lengthRatio: { de: { min: 0.4, max: 2.6 }, 'zh-Hans': { min: 0.1, max: 1.4 } },
    terms: [
        {
            en: 'floor',
            pattern: '\\bfloors?\\b',
            locales: { de: { term: 'Ebene', forms: ['*ebene*'] }, 'zh-Hans': { term: '层', forms: ['层'] }, ru: { term: 'этаж', forms: ['этаж*'] } },
        },
        { en: 'flip', pattern: '\\bflips?\\b', locales: { de: { term: 'Aufdecken', forms: ['*deck*'], enforce: false } } },
    ],
};
const context = { glossary: GLOSSARY, vocabulary: new Set(['combo', 'run']) };

describe('the diff and stale detection', () => {
    const source = extracted(['Floor {0} cleared.', 'Descend'], { '{0} pairs': { one: '{0} pair', other: '{0} pairs' } });

    it('requires every plural category the language has', () => {
        expect(requiredKeysFor('ru', source)).toContain('{0} pairs#few');
        expect(requiredKeysFor('de', source)).not.toContain('{0} pairs#few');
    });

    it("hashes a plural by both its forms, so a changed `one` under the same key goes stale", () => {
        const changed = extracted(['Floor {0} cleared.', 'Descend'], { '{0} pairs': { one: '{0} single pair', other: '{0} pairs' } });
        expect(sourceTextOf('Descend', source)).toBe('Descend');
        expect(sourceHash(sourceTextOf('{0} pairs#one', source))).not.toBe(sourceHash(sourceTextOf('{0} pairs#one', changed)));
        const before = expectedSources(source, ['de']);
        const after = expectedSources(changed, ['de']);
        const sources = Object.fromEntries(before);
        const catalog = { 'Floor {0} cleared.': 'Ebene {0} geschafft.', Descend: 'Hinab', '{0} pairs#one': '{0} Paar', '{0} pairs#other': '{0} Paare' };
        const diff = diffCatalog('de', catalog, requiredKeysFor('de', changed), sources, after);
        expect(diff.stale.sort()).toEqual(['{0} pairs#one', '{0} pairs#other']);
        expect(diff.missing).toEqual([]);
    });

    it('sorts keys into missing, unrecorded and dead', () => {
        const expected = expectedSources(source, ['de']);
        const sources = { 'Floor {0} cleared.': expected.get('Floor {0} cleared.') ?? '', 'Gone key': 'abc' };
        const catalog = { 'Floor {0} cleared.': 'Ebene {0} geschafft.', Descend: 'Hinab', 'Old copy': 'Alt', '{0} pairs#one': '   ' };
        const diff = diffCatalog('de', catalog, requiredKeysFor('de', source), sources, expected);
        expect(diff.missing.sort()).toEqual(['{0} pairs#one', '{0} pairs#other']);
        expect(diff.unrecorded).toEqual(['Descend']);
        expect(diff.dead).toEqual(['Old copy']);
        const problems = checkProblems([diff], sources, expected);
        expect(problems).toContain('de: dead key "Old copy"');
        expect(problems.some((line) => line.includes('"Gone key"'))).toBe(true);
    });

    it('repairs the whitespace at the ends of a translation to the English', () => {
        const expected = expectedSources(source, ['de']);
        const sources = Object.fromEntries(expected);
        const catalog = { 'Floor {0} cleared.': 'Ebene {0} geschafft. ', Descend: 'Hinab', '{0} pairs#one': '{0} Paar', '{0} pairs#other': '{0} Paare' };
        const spaced = extracted(['Floor {0} cleared.', 'Descend '], { '{0} pairs': { one: '{0} pair', other: '{0} pairs' } });
        const diff = diffCatalog('de', { ...catalog, 'Descend ': 'Hinab' }, ['Floor {0} cleared.', 'Descend '], sources, expected, (key) => englishFor(key, spaced));
        expect(diff.edges).toEqual({ 'Floor {0} cleared.': 'Ebene {0} geschafft.', 'Descend ': 'Hinab ' });
        expect(checkProblems([diff], {}, new Map()).filter((line) => line.includes('whitespace'))).toHaveLength(2);
        expect(withEnglishEdges(' a ', 'b')).toBe(' b ');
    });
});

describe('line-wise catalog edits', () => {
    const catalog = '{\n  "Alpha": "A",\n  "Delta": "D",\n  "Kappa": "K"\n}\n';

    it('inserts keys at their sorted place and leaves every other line as it was', () => {
        const next = editCatalogText(catalog, { set: { Beta: 'B', Zeta: 'Z' } });
        expect(next).toBe('{\n  "Alpha": "A",\n  "Beta": "B",\n  "Delta": "D",\n  "Kappa": "K",\n  "Zeta": "Z"\n}\n');
        expect(JSON.parse(next)).toEqual({ Alpha: 'A', Beta: 'B', Delta: 'D', Kappa: 'K', Zeta: 'Z' });
    });

    it('replaces a value in place and removes keys, fixing only the last comma', () => {
        expect(editCatalogText(catalog, { set: { Delta: 'δ "quoted"' }, remove: ['Kappa'] })).toBe('{\n  "Alpha": "A",\n  "Delta": "δ \\"quoted\\""\n}\n');
    });

    it('keeps an unsorted file in its own order and keeps CRLF', () => {
        const unsorted = '{\r\n    "b": "1",\r\n    "a": "2"\r\n}';
        expect(editCatalogText(unsorted, { set: { c: '3' } })).toBe('{\r\n    "b": "1",\r\n    "a": "2",\r\n    "c": "3"\r\n}');
    });

    it('refuses a catalog that is not one entry per line rather than reformat it', () => {
        expect(() => editCatalogText('{"a": "1", "b": "2"}', { set: { c: '3' } })).toThrow();
    });

    it('writes the sidecar sorted, one entry per line', () => {
        expect(sourcesText({ b: '2', a: '1' })).toBe('{\n  "a": "1",\n  "b": "2"\n}\n');
    });
});

describe('draft validation', () => {
    it('passes a faithful draft', () => {
        expect(validateDraft('de', 'Floor {0} cleared.', 'Ebene {0} geschafft.', context)).toEqual([]);
        expect(validateDraft('zh-Hans', 'Floor {0} cleared.', '第 {0} 层已清空。', context)).toEqual([]);
    });

    it('rejects dropped, invented or duplicated placeholders', () => {
        expect(validateDraft('de', 'Floor {0} of {1}', 'Ebene {0}', context).join()).toMatch(/placeholders/u);
        expect(validateDraft('de', 'Floor {0}', 'Ebene {0} {0}', context).join()).toMatch(/placeholders/u);
    });

    it('rejects a broken ICU plural', () => {
        const english = '{n, plural, one {# floor} other {# floors}}';
        expect(validateDraft('de', english, '{n, plural, one {# Ebene} other {# Ebenen}}', context)).toEqual([]);
        expect(validateDraft('de', english, '{n} Ebenen', context).join()).toMatch(/ICU/u);
    });

    it('keeps edge whitespace, bold marks and line breaks', () => {
        expect(validateDraft('de', ' (+{0} floor)', '(+{0} Ebene)', context).join()).toMatch(/edge whitespace/u);
        expect(validateDraft('de', '**Floor** cleared', 'Ebene geschafft', context).join()).toMatch(/bold/u);
        expect(validateDraft('de', 'Floor one\nFloor two', 'Ebene eins Ebene zwei', context).join()).toMatch(/line breaks/u);
    });

    it('rejects English left untranslated, but not a kept name or a loanword the catalog uses', () => {
        expect(validateDraft('de', 'Floor cleared, nicely done', 'Ebene cleared, nicely done', context).join()).toMatch(/untranslated English: cleared, nicely/u);
        expect(validateDraft('de', 'Open the Codex', 'Öffne den Codex', context)).toEqual([]);
        expect(validateDraft('de', 'Keep the combo', 'Halte die Combo', context)).toEqual([]);
    });

    it('rejects a short label copied as it is, unless the catalog already uses the word', () => {
        expect(validateDraft('de', 'Map', 'Map', context).join()).toMatch(/identical to the English \(Map\)/u);
        expect(validateDraft('de', 'Run', 'Run', context)).toEqual([]);
        expect(validateDraft('de', '+{0}', '+{0}', context)).toEqual([]);
    });

    it('splits drafting into requests by item count and by length', () => {
        const units = draftUnits(['a'.repeat(1000), 'b'.repeat(1000), 'c'.repeat(1000), 'd', 'e'], extracted([]));
        expect(batchUnits(units, 20, 2500).map((batch) => batch.length)).toEqual([2, 3]);
        expect(batchUnits(units, 2, 99_999).map((batch) => batch.length)).toEqual([2, 2, 1]);
    });

    it('names a transport failure instead of calling it a bad draft', async () => {
        const source = extracted(['The last floor']);
        const result = await draftLocale('de', draftUnits(['The last floor'], source), source, context, async () => {
            throw new Error('local model: HTTP 500 out of memory');
        });
        expect(result.failures[0]?.problems).toEqual(['no draft: local model: HTTP 500 out of memory']);
    });

    it('rejects a draft far longer or shorter than the English', () => {
        expect(validateDraft('de', 'A long sentence about the floor.', 'Ebene.', context).join()).toMatch(/length/u);
        expect(validateDraft('de', 'Floor cleared.', `Die Ebene ist ${'sehr '.repeat(10)}gründlich geschafft.`, context).join()).toMatch(/length/u);
    });

    it("holds enforced glossary terms and skips unenforced ones", () => {
        expect(glossaryProblems('de', 'The last floor', 'Die letzte Etage', GLOSSARY)).toEqual(['glossary: "floor" must be rendered as "Ebene"']);
        expect(glossaryProblems('de', 'A boss floor', 'Eine Bossebene', GLOSSARY)).toEqual([]);
        expect(glossaryProblems('de', 'Your next flip', 'Dein nächster Zug', GLOSSARY)).toEqual([]);
        expect(glossaryProblems('ru', 'Floors cleared', 'Этажи пройдены', GLOSSARY)).toEqual([]);
    });

    it('rejects the wrong form of address and tells the model which one to use', () => {
        const withRegister: Glossary = { ...GLOSSARY, register: { fr: { note: 'Address the player with tu.', forbid: ['vous', 'votre'] } } };
        const registerContext = { glossary: withRegister, vocabulary: new Set<string>() };
        expect(validateDraft('fr', 'Keep your peek', 'Gardez votre coup d’œil', registerContext).join()).toMatch(/register: votre/u);
        expect(validateDraft('fr', 'Keep your peek', 'Garde ton coup d’œil', registerContext)).toEqual([]);
        expect(buildPrompt('fr', draftUnits(['Keep your peek'], extracted(['Keep your peek'])), withRegister).system).toContain('Address the player with tu.');
    });

    it('matches forms as whole words, prefixes, compounds or Chinese substrings', () => {
        expect(usesForm('pt-BR', 'para o andar', ['par', 'pares'])).toBe(false);
        expect(usesForm('pt-BR', 'um par', ['par', 'pares'])).toBe(true);
        expect(usesForm('ru', 'на этаже', ['этаж*'])).toBe(true);
        expect(usesForm('de', 'Kartenpaar', ['*paar*'])).toBe(true);
        expect(usesForm('zh-Hans', '第三层', ['层'])).toBe(true);
    });
});

describe('drafting with the model (mocked)', () => {
    const source = extracted(['The last floor', 'Floor {0} cleared.'], { '{0} floors': { one: '{0} floor', other: '{0} floors' } });

    const replyFrom = (answers: (items: { id: string; en?: string; plural?: unknown }[]) => Record<string, unknown>): ChatFn => async (messages) => {
        const items = (JSON.parse(messages[1]?.content ?? '{}') as { items: { id: string; en?: string }[] }).items;
        return `Sure:\n${JSON.stringify(answers(items))}`;
    };

    it('groups a plural into one unit with the categories the language needs', () => {
        const units = draftUnits(requiredKeysFor('ru', source), source);
        const plural = units.find((unit) => unit.plural);
        expect(plural?.plural?.categories).toEqual(['few', 'many', 'one', 'other']);
        expect(units.filter((unit) => !unit.plural)).toHaveLength(2);
    });

    it('sends a stale key with its previous translation, and a plural with where it is used', () => {
        const withWhere = extracted(['The last floor'], { '{0} floors': { one: '{0} floor', other: '{0} floors', where: 'src/hud.ts:9' } });
        const units = draftUnits(['The last floor', '{0} floors#one', '{0} floors#other'], withWhere, { 'The last floor': 'Die letzte Ebene', '{0} floors#one': '{0} Ebene' });
        const items = (JSON.parse(buildPrompt('de', units, GLOSSARY).user) as { items: Record<string, unknown>[] }).items;
        expect(items[0]).toMatchObject({ en: 'The last floor', previousTranslation: 'Die letzte Ebene', where: 'src/x.ts:1' });
        expect(items[1]).toMatchObject({ where: 'src/hud.ts:9', previousTranslation: { one: '{0} Ebene' } });
    });

    it('puts the glossary terms the batch uses into the prompt', () => {
        const prompt = buildPrompt('de', draftUnits(['The last floor'], source), GLOSSARY);
        expect(prompt.system).toContain('floor -> Ebene');
        expect(prompt.system).not.toContain('flip');
        expect(prompt.system).toContain('German');
    });

    it('writes drafts that pass, retries a rejected one with the reason, and reports a second failure', async () => {
        let calls = 0;
        const prompts: string[] = [];
        const chat: ChatFn = async (messages) => {
            calls += 1;
            prompts.push(messages[1]?.content ?? '');
            const items = (JSON.parse(messages[1]?.content ?? '{}') as { items: { id: string; en?: string }[] }).items;
            const answer: Record<string, unknown> = {};
            for (const item of items) {
                if (item.en === 'Floor {0} cleared.') answer[item.id] = 'Ebene {0} geschafft.';
                if (item.en === 'The last floor') answer[item.id] = 'Die letzte Etage';
                if (!item.en) answer[item.id] = { one: '{0} Ebene', other: '{0} Ebenen' };
            }
            return JSON.stringify(answer);
        };
        const result = await draftLocale('de', draftUnits(requiredKeysFor('de', source), source), source, context, chat);
        expect(calls).toBe(2);
        expect(prompts[1]).toContain('must be rendered as');
        expect(result.drafts).toEqual({ 'Floor {0} cleared.': 'Ebene {0} geschafft.', '{0} floors#one': '{0} Ebene', '{0} floors#other': '{0} Ebenen' });
        expect(result.failures.map((failure) => failure.key)).toEqual(['The last floor']);
    });

    it('accepts a retry that fixes the draft', async () => {
        let round = 0;
        const chat = replyFrom((items) => {
            round += 1;
            return Object.fromEntries(items.map((item) => [item.id, round === 1 ? 'Die letzte Etage' : 'Die letzte Ebene']));
        });
        const result = await draftLocale('de', draftUnits(['The last floor'], source), source, context, chat);
        expect(result).toEqual({ drafts: { 'The last floor': 'Die letzte Ebene' }, failures: [] });
    });

    it('fails every unit of a batch whose reply is not JSON rather than guess', async () => {
        const result = await draftLocale('de', draftUnits(['The last floor'], source), source, context, async () => 'no json here');
        expect(result.drafts).toEqual({});
        expect(result.failures[0]?.problems.join()).toMatch(/no draft: model reply is not JSON/u);
    });
});

describe('the reviewed glossary and the real catalogs', () => {
    const glossary = readGlossary();
    const real = extractKeys();

    it('gives every term a rendering in every target language', () => {
        for (const term of glossary.terms) {
            expect(Object.keys(term.locales).sort(), term.en).toEqual([...TARGET_LOCALES].sort());
        }
    });

    it('enforces only renderings the catalogs themselves use at least 85% of the time', () => {
        const catalogs = Object.fromEntries(TARGET_LOCALES.map((locale) => [locale, JSON.parse(readFileSync(join(process.cwd(), `src/locales/${locale}.json`), 'utf8')) as Record<string, string>]));
        const weak = glossaryCompliance(glossary, catalogs, real).filter((row) => {
            const enforced = glossary.terms.find((term) => term.en === row.term)?.locales[row.locale]?.enforce !== false;
            return enforced && row.total > 0 && row.uses / row.total < 0.85;
        });
        expect(weak).toEqual([]);
    }, 60_000);

    it('every catalog holds every key, translated from the current English (yarn i18n:fill --check)', () => {
        const expected = expectedSources(real);
        const sources = JSON.parse(readFileSync(join(process.cwd(), 'scripts/i18n/sources.json'), 'utf8')) as Record<string, string>;
        const diffs = TARGET_LOCALES.map((locale) =>
            diffCatalog(locale, JSON.parse(readFileSync(join(process.cwd(), `src/locales/${locale}.json`), 'utf8')) as Record<string, string>, requiredKeysFor(locale, real), sources, expected, (key) => englishFor(key, real))
        );
        expect(checkProblems(diffs, sources, expected).slice(0, 20)).toEqual([]);
    }, 60_000);
});
