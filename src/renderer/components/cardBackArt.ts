import type { CardBackId } from '../../shared/cosmetic-ids';
import classicPlateUrl from '../assets/textures/cards/card-back-painted.webp';
import classicGlowUrl from '../assets/textures/cards/card-back-glow-runes.webp';
import classicSpinUrl from '../assets/textures/cards/card-back-spin.webp';
import classicNormalUrl from '../assets/textures/cards/back-normal.webp';
import lanternMothPlateUrl from '../assets/textures/cards/card-back-lantern-moth.webp';
import lanternMothGlowUrl from '../assets/textures/cards/card-back-lantern-moth-glow.webp';
import lanternMothSpinUrl from '../assets/textures/cards/card-back-lantern-moth-spin.webp';
import emberCrownPlateUrl from '../assets/textures/cards/card-back-ember-crown.webp';
import emberCrownGlowUrl from '../assets/textures/cards/card-back-ember-crown-glow.webp';
import emberCrownSpinUrl from '../assets/textures/cards/card-back-ember-crown-spin.webp';
import keepersKeysPlateUrl from '../assets/textures/cards/card-back-keepers-keys.webp';
import keepersKeysGlowUrl from '../assets/textures/cards/card-back-keepers-keys-glow.webp';
import keepersKeysSpinUrl from '../assets/textures/cards/card-back-keepers-keys-spin.webp';
import astrolabePlateUrl from '../assets/textures/cards/card-back-cartographer-astrolabe.webp';
import astrolabeGlowUrl from '../assets/textures/cards/card-back-cartographer-astrolabe-glow.webp';
import astrolabeSpinUrl from '../assets/textures/cards/card-back-cartographer-astrolabe-spin.webp';
import wardenSealPlateUrl from '../assets/textures/cards/card-back-warden-seal.webp';
import wardenSealGlowUrl from '../assets/textures/cards/card-back-warden-seal-glow.webp';
import wardenSealSpinUrl from '../assets/textures/cards/card-back-warden-seal-spin.webp';
import abyssSerpentPlateUrl from '../assets/textures/cards/card-back-abyss-serpent.webp';
import abyssSerpentGlowUrl from '../assets/textures/cards/card-back-abyss-serpent-glow.webp';
import abyssSerpentSpinUrl from '../assets/textures/cards/card-back-abyss-serpent-spin.webp';

/**
 * The art of every card back (the cosmetics' `card_back` slot): the painted plate, the cyan light keyed out of it
 * (`cut_card_back_glow.py`, it rises with the chain), and the medallion's ring of light the chain turns
 * (the classic's `--disc 0.5 0.487 0.315`; an earned back's disc is cut at its own ring and placed by `spinDisc`).
 *
 * Only the classic has a relief normal map (`back-normal.webp` is its labyrinth); the earned backs take the
 * procedural panel normal. The board loads only the equipped back's set (`setActiveCardBack` in `tileTextures.ts`).
 */
export interface CardBackArt {
    plate: string;
    glow: string;
    spin: string | null;
    /**
     * Where the turning disc was cut (`cut_card_back_glow.py --disc cx cy r`): its centre as fractions of the plate's
     * width and height, its radius as a fraction of the width, so the board turns it exactly over the painted ring.
     * Absent on the classic, whose disc keeps the placement it was tuned with (`CARD_BACK_SPIN_SIZE`, centred).
     */
    spinDisc?: CardBackSpinDisc;
    normal: string | null;
}

export interface CardBackSpinDisc {
    cx: number;
    cy: number;
    r: number;
}

// The discs are measured from each plate's ring of cyan runes (`card-backs.zimage.picks.json`); all but the astrolabe's
// are hollowed to the ring, so the emblem inside stays upright while its runes turn.
export const CARD_BACK_ART: Readonly<Record<CardBackId, CardBackArt>> = {
    card_back_classic: { plate: classicPlateUrl, glow: classicGlowUrl, spin: classicSpinUrl, normal: classicNormalUrl },
    card_back_lantern_moth: { plate: lanternMothPlateUrl, glow: lanternMothGlowUrl, spin: lanternMothSpinUrl, spinDisc: { cx: 0.495, cy: 0.506, r: 0.316 }, normal: null },
    card_back_ember_crown: { plate: emberCrownPlateUrl, glow: emberCrownGlowUrl, spin: emberCrownSpinUrl, spinDisc: { cx: 0.512, cy: 0.486, r: 0.328 }, normal: null },
    card_back_keepers_keys: { plate: keepersKeysPlateUrl, glow: keepersKeysGlowUrl, spin: keepersKeysSpinUrl, spinDisc: { cx: 0.496, cy: 0.482, r: 0.328 }, normal: null },
    card_back_cartographer_astrolabe: { plate: astrolabePlateUrl, glow: astrolabeGlowUrl, spin: astrolabeSpinUrl, spinDisc: { cx: 0.478, cy: 0.481, r: 0.319 }, normal: null },
    card_back_warden_seal: { plate: wardenSealPlateUrl, glow: wardenSealGlowUrl, spin: wardenSealSpinUrl, spinDisc: { cx: 0.501, cy: 0.484, r: 0.274 }, normal: null },
    card_back_abyss_serpent: { plate: abyssSerpentPlateUrl, glow: abyssSerpentGlowUrl, spin: abyssSerpentSpinUrl, spinDisc: { cx: 0.515, cy: 0.475, r: 0.349 }, normal: null }
};

export const cardBackPlateUrl = (id: CardBackId): string => CARD_BACK_ART[id].plate;
