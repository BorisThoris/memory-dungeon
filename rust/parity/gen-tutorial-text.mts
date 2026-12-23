/**
 * Writes `rust/md-ui/src/data/tutorial_text.rs`: the Tutorial Hall's lessons, their words, and the board each one starts on.
 * Usage (repo root): node_modules/.bin/tsx rust/parity/gen-tutorial-text.mts [--check]
 */
import { emit, q } from './gen-rust.mts';

await import('../../src/shared/game.ts');
const { createTutorialRun, TUTORIAL_LESSONS } = await import('../../src/shared/tutorial-hall.ts');
const { TUTORIAL_HALL_COPY: copy } = await import('../../src/renderer/copy/tutorialHallCopy.ts');
const { ELEMENT_NAMES } = await import('../../src/shared/element-alchemy-rules.ts');
const { getTileSuit } = await import('../../src/shared/tile-suit-rules.ts');

const rgb = (hex: string): string => {
    const parts = /^#(..)(..)(..)$/u.exec(hex);
    if (!parts) throw new Error(`an element's hue is not #rrggbb: ${hex}`);
    return `[${parts.slice(1).map((part) => parseInt(part, 16)).join(', ')}]`;
};
emit('rust/md-ui/src/data/tutorial_text.rs', 'gen-tutorial-text.mts', [
    'use super::Lesson;',
    '',
    ...(['complete', 'resolving', 'nextCard', 'title', 'practiceNote'] as const).map((key) =>
        `pub const ${key.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()}: &str = ${q(copy[key])};`),
    '/// (element, name, its colour)',
    'pub const ELEMENTS: &[(&str, &str, [u8; 3])] = &[',
    ...Object.entries(ELEMENT_NAMES).map(([id, name]) => `    (${q(id)}, ${q(name)}, ${rgb(getTileSuit(id as keyof typeof ELEMENT_NAMES).hue)}),`),
    '];',
    'pub const LESSONS: &[Lesson] = &[',
    ...TUTORIAL_LESSONS.flatMap((lesson) => {
        const run = createTutorialRun(lesson);
        return [
            `    Lesson { id: ${q(lesson.id)}, title: ${q(lesson.title)}, category: ${q(lesson.category)}, elements: &[${lesson.elements.map(q).join(', ')}], `
                + `outcome: ${q(lesson.outcome)}, reaction: ${q(lesson.reaction ?? '')}, realm: ${q(String(run.realmId))}, steps: &[`,
            ...lesson.steps.map((step) => `        ([${step.cards.map(q).join(', ')}], ${q(step.instruction)}, ${q(step.result)}),`),
            '    ],',
            `    tiles: ${q(JSON.stringify(run.board!.tiles))},`,
            `    ground: ${q(JSON.stringify(run.board!.elementalGround))} },`
        ];
    }),
    '];'
]);
