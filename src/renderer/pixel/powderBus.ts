import type { TileSuit } from '../../shared/contracts';
import type { PowderFate } from './powderSim';

/**
 * What the board hands the pixel matter layer (`PixelPowderLayer`): a card leaving (its rectangle on the screen,
 * its element and face, when it goes) or a pinch of element thrown at a point (a press). Screen rectangles are
 * CSS pixels, so the layer maps them onto its own grid whatever the board's pixel ratio.
 */
export type PowderEvent =
  | {
      kind: 'card';
      key: string;
      suit: TileSuit | null;
      /** Pixel face (0..79) the card shows. */
      face: number;
      left: number;
      top: number;
      width: number;
      height: number;
      delayMs: number;
    }
  | { kind: 'spray'; suit: TileSuit | null; x: number; y: number; delayMs: number };

type Listener = (event: PowderEvent) => void;
const listeners = new Set<Listener>();

export const emitPowder = (event: PowderEvent): void => {
  for (const listener of listeners) listener(event);
};

export const subscribePowder = (listener: Listener): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** How each element's card comes apart. */
export const powderFateOf = (suit: TileSuit | null | undefined): PowderFate =>
  suit === 'ember' ? 'burn' : suit === 'tide' ? 'liquefy' : suit === 'moss' ? 'grow' : 'crumble';
