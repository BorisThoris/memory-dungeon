import type { TileSuit } from '../../shared/contracts';

/**
 * The element backs' body colours (`ElementCardBack.tsx`). Each element also carries its rune
 * (`tile-suit-rules.ts`: a triangle, a wave, a flower, a diamond), and the rune is what tells them
 * apart: under deuteranopia the ember and moss bodies are dE00 2.5 apart, one dark olive. The
 * colour-clarity gate (`colourClarity.test.ts`) reads these as the ground every mark must read on.
 */
export const ELEMENT_CARD_BACK_BASE: Readonly<Record<TileSuit, string>> = {
    ember: '#291b18',
    tide: '#152734',
    bone: '#34444c',
    moss: '#1d2b20'
};

/** The rune, carved low on the material: dark cut with a lit edge, so it reads on any element. */
export const ELEMENT_CARD_BACK_RUNE_INK: Readonly<Record<TileSuit, { cut: string; edge: string }>> = {
    ember: { cut: 'rgba(30, 6, 0, 0.9)', edge: 'rgba(255, 210, 120, 1)' },
    tide: { cut: 'rgba(2, 20, 40, 0.85)', edge: 'rgba(200, 245, 255, 1)' },
    bone: { cut: 'rgba(30, 70, 110, 0.85)', edge: 'rgba(255, 255, 255, 1)' },
    moss: { cut: 'rgba(10, 30, 6, 0.85)', edge: 'rgba(220, 250, 150, 1)' }
};
