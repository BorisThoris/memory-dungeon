import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GAMEPAD_SHORTCUT_ROWS, gameplayShortcutRows } from '../keyboard/gameplayShortcuts';
import { resetLastInputForTests, setLastInputDevice } from '../input/lastInputDevice';
import { GamepadGlyph, GamepadGlyphs, gamepadGlyphName, type GamepadGlyphId } from './GamepadGlyph';

/** Every glyph id, held exhaustive by the type: a new id that is not listed here fails to compile. */
const EVERY_GLYPH = { a: true, b: true, x: true, y: true, lb: true, rb: true, menu: true, view: true, dpad: true, leftStick: true } satisfies Record<
    GamepadGlyphId,
    true
>;
const GAMEPAD_GLYPH_IDS = Object.keys(EVERY_GLYPH) as GamepadGlyphId[];

afterEach(() => {
    resetLastInputForTests();
});

describe('GamepadGlyph', () => {
    it('draws every glyph as a named image with something in it', () => {
        for (const id of GAMEPAD_GLYPH_IDS) {
            const { container, unmount } = render(<GamepadGlyph id={id} />);
            const svg = container.querySelector('svg');
            expect(svg?.getAttribute('role')).toBe('img');
            expect(svg?.getAttribute('aria-label')).toBe(gamepadGlyphName(id));
            expect(svg?.getAttribute('data-testid')).toBe(`gamepad-glyph-${id}`);
            expect(svg?.querySelectorAll('circle, path, rect').length).toBeGreaterThan(0);
            unmount();
        }
    });

    it('names each glyph differently', () => {
        const names = GAMEPAD_GLYPH_IDS.map((id) => gamepadGlyphName(id));
        expect(new Set(names).size).toBe(names.length);
    });

    it('labels the bumpers for the face of the pad last touched', () => {
        render(<GamepadGlyph id="lb" />);
        expect(screen.getByTestId('gamepad-glyph-lb').textContent).toContain('LB');
        act(() => setLastInputDevice('gamepad', 'deck'));
        const bumper = screen.getByTestId('gamepad-glyph-lb');
        expect(bumper.textContent).toContain('L1');
        expect(bumper.getAttribute('data-glyph-family')).toBe('deck');
    });

    it('puts a group of glyphs side by side in order', () => {
        render(<GamepadGlyphs ids={['dpad', 'leftStick']} />);
        const group = screen.getByTestId('gamepad-glyphs');
        expect(Array.from(group.querySelectorAll('svg')).map((svg) => svg.getAttribute('data-testid'))).toEqual([
            'gamepad-glyph-dpad',
            'gamepad-glyph-leftStick'
        ]);
    });
});

describe('the controller shortcut rows', () => {
    it('name only glyphs that exist, and every row draws at least one', () => {
        for (const row of GAMEPAD_SHORTCUT_ROWS) {
            expect(row.glyphs.length).toBeGreaterThan(0);
            for (const glyph of row.glyphs) expect(GAMEPAD_GLYPH_IDS).toContain(glyph);
        }
    });

    it('cover every pad action the input layer maps (move, confirm, back, pause, help, step)', () => {
        const drawn = new Set(GAMEPAD_SHORTCUT_ROWS.flatMap((row) => row.glyphs));
        for (const id of ['dpad', 'a', 'b', 'menu', 'y', 'lb', 'rb'] as const) expect(drawn).toContain(id);
    });

    it('leave the keyboard rows as words', () => {
        for (const row of gameplayShortcutRows()) expect(row.glyphs).toBeUndefined();
    });
});
