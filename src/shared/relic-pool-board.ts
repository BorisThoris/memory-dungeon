import type { RelicId } from './contracts';
import type { RelicPoolHook } from './relic-pool-hooks';

/**
 * **The relic pool, board family** (rules 114, ST-4; owner: agent B of the roster): the Hearts reworked (cinder_heart, bone_heart), information (chalk_mark, whisper_coin, spyglass) and position (cartographers_pin, cornerstone, keystone).
 *
 * Empty until a relic is built. To ship one: write its hooks here (types and helpers from `relic-pool-hooks.ts`, never a
 * value import of `relic-pool-rules.ts`), add an entry to `BOARD_POOL_HOOKS`, and add its id to `BOARD_POOL_READY` once its
 * hall room walks. A relic not in the ready list is never shelved and none of its hooks run (`relic-pool-rules.ts`).
 */

/** The relics of this family that ship: shelved from rules 114, their hooks live. */
export const BOARD_POOL_READY: readonly RelicId[] = [];

/** One entry per relic of this family, keyed by its id. */
export const BOARD_POOL_HOOKS: readonly RelicPoolHook[] = [];
