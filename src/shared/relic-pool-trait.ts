import type { RelicId } from './contracts';
import type { RelicPoolHook } from './relic-pool-hooks';

/**
 * **The relic pool, trait family** (rules 114, ST-4; owner: agent A of the roster): the trait relics (Heavy, Conduit, Stasis, Echo): heavy_mallet, lead_apron, conduit_lens, conduit_coil, stasis_anchor, stasis_seal, echo_bell, echo_drum.
 *
 * Empty until a relic is built. To ship one: write its hooks here (types and helpers from `relic-pool-hooks.ts`, never a
 * value import of `relic-pool-rules.ts`), add an entry to `TRAIT_POOL_HOOKS`, and add its id to `TRAIT_POOL_READY` once its
 * hall room walks. A relic not in the ready list is never shelved and none of its hooks run (`relic-pool-rules.ts`).
 */

/** The relics of this family that ship: shelved from rules 114, their hooks live. */
export const TRAIT_POOL_READY: readonly RelicId[] = [];

/** One entry per relic of this family, keyed by its id. */
export const TRAIT_POOL_HOOKS: readonly RelicPoolHook[] = [];
