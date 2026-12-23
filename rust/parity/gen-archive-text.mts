/**
 * Writes `rust/md-ui/src/data/archive_text.rs`: what the Codex, the Collection and the Profile list, at rules 127 - every
 * Codex entry by section, the feats, honors and cosmetics with what earns them, and the relics a player may ban.
 * Usage (repo root): node_modules/.bin/tsx rust/parity/gen-archive-text.mts [--check]
 */
import { emit, pieces, q } from './gen-rust.mts';

await import('../../src/shared/game.ts');
const catalog = await import('../../src/shared/game-catalog.ts');
const traits = await import('../../src/shared/tile-trait-codex.ts');
const codex = await import('../../src/renderer/components/codexScreenModel.ts');
const { FEATS, featTag } = await import('../../src/shared/feat-unlocks.ts');
const honors = await import('../../src/shared/honorUnlocks.ts');
const { getCosmeticCatalogRows } = await import('../../src/shared/cosmetics.ts');
const { AUTHORED_CHALLENGES } = await import('../../src/shared/authored-challenges.ts');
const bans = await import('../../src/shared/relic-ban-rules.ts');
const { relicText } = await import('../../src/shared/run-relic-rules.ts');
const { relicRarity } = await import('../../src/shared/stop-choice-rules.ts');
const RULES = 127;

interface Entry { id: string; title: string; description: string }
const sections: Record<string, readonly [string, readonly Entry[]]> = {
    core: ['Core system', catalog.CODEX_CORE_TOPICS],
    powers: ['Power', catalog.ENCYCLOPEDIA_POWER_TOPICS],
    scoring: ['Scoring', catalog.ENCYCLOPEDIA_SCORING_AND_SURVIVAL_TOPICS],
    settings: ['Assist', catalog.ENCYCLOPEDIA_SETTINGS_AND_ASSISTS_TOPICS],
    pickups: ['Board', catalog.ENCYCLOPEDIA_PICKUP_AND_BOARD_TOPICS],
    traits: ['Trait', [...traits.getTileTraitCodexRows(), ...traits.getTileTraitInteractionCodexRows()]],
    residents: ['Resident', codex.buildCodexResidentRows()],
    contracts: ['Contract', catalog.ENCYCLOPEDIA_CONTRACT_TOPICS],
    'featured-runs': ['Featured run', catalog.ENCYCLOPEDIA_FEATURED_RUN_TOPICS],
    modes: ['Mode', codex.buildCodexModeRows()],
    achievements: ['Achievement', catalog.ACHIEVEMENTS],
    mutators: ['Mutator', codex.buildCodexMutatorRows()]
};
// The Codex screen's own table (`CodexScreen.tsx`): a section it lists that is not here stops this script.
const toc = codex.CODEX_TOC.map((item) => {
    const id = item.href.replace('#codex-', '');
    if (!sections[id]) throw new Error(`the Codex has a section this script does not know: ${id}`);
    return { id, label: item.label, kicker: sections[id][0], entries: sections[id][1] };
});
// The backs lead, then the crests, then the titles, as the Collection sorts them.
const slots = ['card_back', 'crest', 'title'];
const cosmetics = [...getCosmeticCatalogRows()].sort((a, b) => slots.indexOf(a.slot) - slots.indexOf(b.slot));
emit('rust/md-ui/src/data/archive_text.rs', 'gen-archive-text.mts', [
    'use super::{BanRelic, CodexSection, Cosmetic};',
    '',
    `pub const CODEX_VERSION: &str = ${q(String(catalog.ENCYCLOPEDIA_VERSION))};`,
    '/// The Codex: a section and its entries (id, name, words; **bold** marks what the TypeScript',
    '/// sets in bold, U+001F parts what it joined from pieces).',
    'pub const CODEX: &[CodexSection] = &[',
    ...toc.flatMap((section) => [
        `    CodexSection { id: ${q(section.id)}, label: ${q(section.label)}, kicker: ${q(section.kicker)}, entries: &[`,
        ...section.entries.map((entry) => `        (${q(entry.id)}, ${q(pieces(entry.title))}, ${q(pieces(entry.description))}),`),
        '    ] },'
    ]),
    '];',
    '/// (its tag in the save, name, how it is earned, what it opens).',
    'pub const FEATS: &[(&str, &str, &str, &str)] = &[',
    ...FEATS.map((feat) => `    (${q(featTag(feat.id))}, ${q(feat.name)}, ${q(feat.condition)}, ${q(feat.unlocks)}),`),
    '];',
    '/// (its tag in the save, name, how it is earned).',
    'pub const HONORS: &[(&str, &str, &str)] = &[',
    ...honors.HONOR_UNLOCK_ORDER.map((id) => `    (${q(honors.honorUnlockTag(id))}, ${q(honors.HONOR_UNLOCK_CATALOG[id].title)}, ${q(honors.HONOR_UNLOCK_CATALOG[id].description)}),`),
    '];',
    'pub const COSMETICS: &[Cosmetic] = &[',
    ...cosmetics.map((c) => `    Cosmetic { id: ${q(c.id)}, slot: ${q(c.slot)}, label: ${q((c as { title?: string }).title ?? c.label)}, words: ${q(c.description)}, from: ${q(c.unlockSource)}, `
        + `owned: ${c.defaultOwned === true}, achievement: ${q(c.earnedByAchievement ?? '')}, challenge: ${q(c.earnedByChallenge ?? '')} },`),
    '];',
    `pub const CHALLENGES: &[&str] = &[${AUTHORED_CHALLENGES.map((c) => q(c.id)).join(', ')}];`,
    '/// The relics the shelf may be told to leave out, in the ban list\'s order.',
    'pub const BANNABLE: &[BanRelic] = &[',
    ...bans.bannableRelics(RULES).map((id) => {
        const words = relicText(id, { runRulesVersion: RULES });
        return `    BanRelic { id: ${q(id)}, name: ${q(words.title)}, words: ${q(words.body)}, rarity: ${q(relicRarity(id, RULES))} },`;
    }),
    '];',
    `pub const BAN_CAP: usize = ${bans.relicBanCap(RULES)};`
]);
