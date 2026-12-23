/**
 * Writes `rust/md-ui/src/data/run_end_text.rs`: what the results screen names a run by at rules 127 - the acts and their
 * bosses by floor, the Dread tiers, the mutators, the relics that answer a death, and the achievements.
 * Usage (repo root): node_modules/.bin/tsx rust/parity/gen-run-end-text.mts [--check]
 */
import { emit, q } from './gen-rust.mts';

await import('../../src/shared/game.ts');
const { descentActForLevel, DESCENT_ACTS } = await import('../../src/shared/floor-mutator-schedule.ts');
const { nextMilestone } = await import('../../src/shared/milestone-rules.ts');
const { DREAD_TIERS } = await import('../../src/shared/dread-rules.ts');
const { MUTATOR_CATALOG } = await import('../../src/shared/game-catalog.ts');
const { RELIC_DESIGN } = await import('../../src/shared/relic-design-rules.ts');
const { ACHIEVEMENTS } = await import('../../src/shared/achievements.ts');
const { ACHIEVEMENT_IDS } = await import('../../src/shared/save-data.ts');
const { RUN_END_VERDICT } = await import('../../src/renderer/copy/runEndStamp.ts');
const { descentLengthFor } = await import('../../src/shared/descent-length-rules.ts');
const RULES = 127;
/** Endless goes on without end; past this floor its acts have long reached their shortest. */
const LAST = 400;

const places: string[] = [];
let before = '';
for (let floor = 1; floor <= LAST; floor += 1) {
    const act = descentActForLevel(floor, RULES);
    const ahead = nextMilestone(floor, RULES);
    const place = `${DESCENT_ACTS.findIndex((a) => a.id === act.id)}, ${q(ahead.name)}, ${ahead.floor}`;
    if (place !== before) places.push(`    (${floor}, ${place}),`);
    before = place;
}
emit('rust/md-ui/src/data/run_end_text.rs', 'gen-run-end-text.mts', [
    `pub const WARDEN_FLOOR: u32 = ${descentLengthFor(RULES)};`,
    '/// (id, name) of the Descent\'s acts, in order.',
    'pub const ACTS: &[(&str, &str)] = &[',
    ...DESCENT_ACTS.map((act) => `    (${q(act.id)}, ${q(act.title)}),`),
    '];',
    '/// (from floor, act by its place in `ACTS`, the boss it walks to, that boss\'s floor), up to the next row\'s floor.',
    'pub const PLACES: &[(u32, usize, &str, u32)] = &[', ...places, '];',
    '/// (id, name, from what Dread).',
    'pub const DREAD_TIERS: &[(&str, &str, f64)] = &[',
    ...DREAD_TIERS.map((tier) => `    (${q(tier.id)}, ${q(tier.name)}, ${tier.from}.0),`),
    '];',
    'pub const VERDICTS: &[(&str, &str)] = &[',
    ...Object.entries(RUN_END_VERDICT).map(([reason, words]) => `    (${q(reason)}, ${q(words)}),`),
    '];',
    'pub const MUTATORS: &[(&str, &str)] = &[',
    ...Object.entries(MUTATOR_CATALOG).map(([id, mutator]) => `    (${q(id)}, ${q(mutator.title)}),`),
    '];',
    '/// (relic, what it acts on): the relics the results may name as what would have helped.',
    'pub const RELIC_ACTS_ON: &[(&str, &str)] = &[',
    ...Object.entries(RELIC_DESIGN).map(([id, design]) => `    (${q(id)}, ${q(design!.actsOn)}),`),
    '];',
    '/// (id, name, how it is earned).',
    'pub const ACHIEVEMENTS: &[(&str, &str, &str)] = &[',
    ...ACHIEVEMENT_IDS.map((id) => ACHIEVEMENTS.find((a) => a.id === id)!).map((a) => `    (${q(a.id)}, ${q(a.title)}, ${q(a.description)}),`),
    '];'
]);
