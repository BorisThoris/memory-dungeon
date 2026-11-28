import { CHAIN_MULT } from './chunk-break-rules';
import type { ChainTier } from './chain-tier-rules';

/**
 * What a rung is worth.
 *
 * The chain meter said where the player stood on the ladder and never what standing there was
 * worth, so a new player had no way to discover that holding a pair is a strategy except by
 * accident (thesis §30.2, §30.3a).
 *
 * Gen 186 answered it in pairs and Gen 189 corrected that. Pairs are the ladder's *input*: measured
 * by `simulatePopReach` the rungs take 1.91 / 3.19 / 3.50 / 6.95 pairs, which reads as a ladder with
 * a dead middle - Sharp finding a third of a pair more than Clean. But the tier multiplies what it
 * finds, so the same rungs pay 70 / 226 / 506 / 2036 score: **x3.2, x2.2, x4.0**. Every rung more
 * than doubles the payoff. The ladder was never thin; the measurement was, and the interface
 * inherited it. What the meter shows is the multiplier, because that is what the player is paid.
 */
// Getters, not a copy: this module is reached inside an import cycle of chunk-break-rules (rules 111's floor clear
// imports combo-pay-rules), where `CHAIN_MULT` is not yet initialised when this file loads.
export const CHAIN_RUNG_SCORE_MULTIPLIER: Readonly<Record<ChainTier, number>> = {
    get none() {
        return CHAIN_MULT.none;
    },
    get clean() {
        return CHAIN_MULT.clean;
    },
    get sharp() {
        return CHAIN_MULT.sharp;
    },
    get fever() {
        return CHAIN_MULT.fever;
    }
};

/**
 * The pairs a break takes at each rung, measured by `simulatePopReach` over eight seeds and twelve
 * levels and rounded. Kept because the sentence a player reads on hover is more useful with both -
 * what a rung finds and what it pays - but the number on screen is the multiplier.
 *
 * Measured at Gen 198, with the pop touching-only and the pair halves dealt apart: none 1.68,
 * clean 2.17, sharp 5.88, fever 8.74. (Gen 197, before the deal changed: 1.46, 2.10, 5.79, 8.46.
 * Gen 193, with the partner reach and the halo still in: 1.47, 2.61, 3.04, 7.55. Gen 186, before
 * any of it: 1.91, 3.19, 3.50, 6.95.)
 *
 * Clean and Sharp used to both round to three - the dead middle Gen 189 answered by showing the
 * multiplier instead of the pairs. Sharp has since moved well clear of Clean, because it is where
 * the bridge starts and a break stops being one clump. It is the *bottom* two that now round
 * together, and for a different and better reason: laying a pair's halves apart (Gen 198) put more
 * whole pairs inside every wave, so a chain-one pop climbed from 1.46 pairs to 1.68 and closed most
 * of the gap to Clean on its own. Clean still pays twice per pair, which is what the meter shows.
 */
/*
 * Gen 204 re-baselined this against the shuffled deal: measured none 1.52, clean 2.08, sharp 5.57,
 * fever 7.28, so the promise reads 2 / 2 / 6 / 7. Only Fever moved, from 9 - a mixed board has no
 * painted region left for the top rung to swallow whole, so Fever's take is what its waves and
 * bridges reach rather than what the deal had already stacked. The rest of the ladder came back
 * intact once every tier counted corner contact.
 */
/**
 * Gen 260 moved Fever from seven pairs to eight, because the boards under it changed.
 *
 * Giving the recovery floor a two-suit deal (`SUIT_DEAL_PROFILE_BY_ARCHETYPE`) put four more floors
 * per cycle on the narrow palette, and one suit over half a board is one suit in bigger clumps - so a
 * break that reaches the whole clump takes more pairs with it. Measured fresh by `sim:pop`: 1.63 /
 * 2.40 / 6.12 / 7.70 against the 2 / 2 / 6 / 7 stated here, which put Fever 0.70 out and past
 * `CHAIN_RUNG_PAIRS_TOLERANCE`. The meter says "about eight pairs" now because that is what a Fever
 * break takes; the test below is what made it say so rather than quietly understating the rung.
 */
/**
 * 2026-09-23: the pop was reworked. A lone match takes nothing but the drop, and a break is capped
 * by rung (`BREAK_PAIR_CAP`: 1 / 2 / 4). Measured fresh by `sim:pop` at each rung on the
 * scheduled floors: none 0.00, clean 0.66, sharp 0.95, fever 2.34 - so the sentence says 0 / 1 /
 * 1 / 2, and the score ladder it explains reads x16 / x3.2 / x7.0 rung over rung.
 */
export const CHAIN_RUNG_PAIRS: Readonly<Record<ChainTier, number>> = {
    none: 0,
    clean: 1,
    sharp: 1,
    // Rules 51's scheduled-floor sample measured 2.63 popped pairs at Fever. Rules 69 (2026-10-19)
    // measures 2.39 over the test's eight seeds and 2.37 over thirty-two (rules 68: 2.46 / 2.43): the
    // deal settled a fifth of a pair under the old three, 0.6 out, so the promise reads two.
    fever: 2
};

/**
 * How far the constant above may sit from a fresh measurement before it is lying. Half a pair plus
 * a tenth: wide enough that the rounding boundary at Sharp (3.50) does not trip on noise, tight
 * enough that a rung which quietly halves is caught.
 */
export const CHAIN_RUNG_PAIRS_TOLERANCE = 0.6;

/** What a break at this rung multiplies its score by: the ladder as the player is paid it. */
// Read through the live binding at call time: floor-clear-transition reaches this module inside an import cycle of chunk-break-rules.
export const chainRungScoreMultiplier = (tier: ChainTier): number => CHAIN_MULT[tier];

/** The pairs a break at this rung takes, for the sentence that explains the multiplier. */
export const chainRungPairs = (tier: ChainTier): number => CHAIN_RUNG_PAIRS[tier];
