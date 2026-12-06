import type { ReactElement } from 'react';
import { tr } from '../../shared/i18n';
import { useLastInput, type GamepadGlyphFamily } from '../input/lastInputDevice';
import styles from './GamepadGlyph.module.css';

/**
 * Controller button glyphs for prompts (SR-C2): simple original shapes, drawn inline.
 *
 * Inline SVG on purpose: nothing is fetched, so the glyphs cannot stream in mid-run and need no
 * place in the boot preload (`preloadRunAssets.ts`); letters are set in the inherited UI face,
 * which that preload already loads. The shapes are plain geometry in `currentColor`, not any
 * platform's artwork: a ring with a letter for a face button, a tab for a bumper, a cross for the
 * d-pad, the three bars and two squares Menu and View are commonly drawn with.
 */

export type GamepadGlyphId = 'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'menu' | 'view' | 'dpad' | 'leftStick';

/** What a screen reader says for each glyph, and the tooltip a pointer gets. */
export const gamepadGlyphName = (id: GamepadGlyphId, family: GamepadGlyphFamily = 'xbox'): string => {
    switch (id) {
        case 'a':
            return tr.s('A button');
        case 'b':
            return tr.s('B button');
        case 'x':
            return tr.s('X button');
        case 'y':
            return tr.s('Y button');
        case 'lb':
            return family === 'deck' ? tr.s('L1 bumper') : tr.s('Left bumper');
        case 'rb':
            return family === 'deck' ? tr.s('R1 bumper') : tr.s('Right bumper');
        case 'menu':
            return tr.s('Menu button');
        case 'view':
            return tr.s('View button');
        case 'dpad':
            return tr.s('D-pad');
        case 'leftStick':
            return tr.s('Left stick');
    }
};

const bumperText = (id: 'lb' | 'rb', family: GamepadGlyphFamily): string =>
    family === 'deck' ? (id === 'lb' ? 'L1' : 'R1') : id === 'lb' ? 'LB' : 'RB';

const faceButton = (letter: string): ReactElement => (
    <>
        <circle cx="12" cy="12" fill="none" r="10" stroke="currentColor" strokeWidth="2" />
        <text className={styles.letter} dominantBaseline="central" textAnchor="middle" x="12" y="12.5">
            {letter}
        </text>
    </>
);

const shape = (id: GamepadGlyphId, family: GamepadGlyphFamily): ReactElement => {
    switch (id) {
        case 'a':
        case 'b':
        case 'x':
        case 'y':
            return faceButton(id.toUpperCase());
        case 'lb':
        case 'rb':
            return (
                <>
                    <path
                        d={id === 'lb' ? 'M3 18 V9 Q3 5 8 5 H21 V18 Z' : 'M21 18 V9 Q21 5 16 5 H3 V18 Z'}
                        fill="none"
                        stroke="currentColor"
                        strokeLinejoin="round"
                        strokeWidth="2"
                    />
                    <text className={styles.small} dominantBaseline="central" textAnchor="middle" x="12" y="12">
                        {bumperText(id, family)}
                    </text>
                </>
            );
        case 'menu':
            return (
                <>
                    <circle cx="12" cy="12" fill="none" r="10" stroke="currentColor" strokeWidth="2" />
                    <path d="M7.5 8.5 H16.5 M7.5 12 H16.5 M7.5 15.5 H16.5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
                </>
            );
        case 'view':
            return (
                <>
                    <circle cx="12" cy="12" fill="none" r="10" stroke="currentColor" strokeWidth="2" />
                    <rect fill="none" height="6" rx="1" stroke="currentColor" strokeWidth="1.6" width="7" x="6.5" y="7.5" />
                    <rect fill="currentColor" height="6" rx="1" width="7" x="10.5" y="10.5" />
                </>
            );
        case 'dpad':
            return (
                <>
                    <path
                        d="M9 3 H15 V9 H21 V15 H15 V21 H9 V15 H3 V9 H9 Z"
                        fill="none"
                        stroke="currentColor"
                        strokeLinejoin="round"
                        strokeWidth="2"
                    />
                    <circle cx="12" cy="12" fill="currentColor" r="1.6" />
                </>
            );
        case 'leftStick':
            return (
                <>
                    <circle cx="12" cy="12" fill="none" r="10" stroke="currentColor" strokeWidth="2" />
                    <circle cx="12" cy="12" fill="none" r="5.5" stroke="currentColor" strokeWidth="1.6" />
                    <text className={styles.small} dominantBaseline="central" textAnchor="middle" x="12" y="12">
                        L
                    </text>
                </>
            );
    }
};

export interface GamepadGlyphProps {
    readonly id: GamepadGlyphId;
    /** Draw a particular face; by default the face of the pad the player last touched. */
    readonly family?: GamepadGlyphFamily;
    readonly className?: string;
}

/** One button, drawn as a glyph with its name for assistive tech. */
export const GamepadGlyph = ({ id, family, className }: GamepadGlyphProps): ReactElement => {
    const lastInput = useLastInput();
    const face = family ?? lastInput.family;
    const name = gamepadGlyphName(id, face);
    return (
        <svg
            aria-label={name}
            className={[styles.glyph, className].filter(Boolean).join(' ')}
            data-glyph-family={face}
            data-testid={`gamepad-glyph-${id}`}
            role="img"
            viewBox="0 0 24 24"
        >
            <title>{name}</title>
            {shape(id, face)}
        </svg>
    );
};

/** Several buttons for one action ("D-pad or left stick"), side by side. */
export const GamepadGlyphs = ({ ids, className }: { readonly ids: readonly GamepadGlyphId[]; readonly className?: string }): ReactElement => (
    <span className={[styles.group, className].filter(Boolean).join(' ')} data-testid="gamepad-glyphs">
        {ids.map((id) => (
            <GamepadGlyph id={id} key={id} />
        ))}
    </span>
);
