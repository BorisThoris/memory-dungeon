import type { AchievementId } from './contracts';

/**
 * Steamworks `achievement.activate` expects the **API Name** from the Steamworks Partner site
 * (Stats & Achievements). Most are identical to `AchievementId`. Where an id's number no longer
 * states its rule, the API name does instead, and `AchievementId` and save data stay put: an API
 * name with a number in it is held to that rule's threshold by `steam-partner-config.test.ts`.
 *
 * SR-B1 (2026-12-07, before any row was entered on the Partner site): the score ids are older than
 * their thresholds. `ACH_SCORE_THOUSAND` asks for 10,000 points and is `ACH_SCORE_TEN_THOUSAND` on
 * Steam; `ACH_SCORE_TEN_THOUSAND` asks for 100,000 and is `ACH_SCORE_HUNDRED_THOUSAND`. Note the
 * reuse: the in-game id `ACH_SCORE_TEN_THOUSAND` is not the Steam API name `ACH_SCORE_TEN_THOUSAND`.
 * `ACH_CHUNK_SIX` ("Fourfold") asks four pairs from one break since the pop was capped, and is
 * `ACH_CHUNK_FOUR` on Steam. Once players unlock these on Steam the API names can never change again.
 *
 * This lives in `shared/` rather than beside the adapter because the adapter imports the native
 * `steamworks.js` binding, which nothing under test can load. The map is the part that has to be
 * checked against `ACHIEVEMENT_IDS`, so it has to be reachable without the binding.
 */
export const STEAM_ACHIEVEMENT_API_NAME = {
    ACH_ENDLESS_CYCLE: 'ACH_ENDLESS_CYCLE',
    ACH_ENDLESS_TEN: 'ACH_ENDLESS_TEN',
    ACH_ENDLESS_TWENTY: 'ACH_ENDLESS_TWENTY',
    ACH_FIRST_CLEAR: 'ACH_FIRST_CLEAR',
    ACH_LAST_LIFE: 'ACH_LAST_LIFE',
    ACH_LEVEL_FIVE: 'ACH_LEVEL_FIVE',
    ACH_FIRST_FEVER: 'ACH_FIRST_FEVER',
    ACH_CHUNK_SIX: 'ACH_CHUNK_FOUR',
    ACH_EXTREME_FEVER: 'ACH_EXTREME_FEVER',
    ACH_NOTHING_HELD_IT: 'ACH_NOTHING_HELD_IT',
    ACH_CHAIN_REACTION: 'ACH_CHAIN_REACTION',
    ACH_RUNS_FIVE: 'ACH_RUNS_FIVE',
    ACH_RUNS_TEN: 'ACH_RUNS_TEN',
    ACH_RUNS_TWENTY_FIVE: 'ACH_RUNS_TWENTY_FIVE',
    ACH_RUNS_FIFTY: 'ACH_RUNS_FIFTY',
    ACH_RUNS_HUNDRED: 'ACH_RUNS_HUNDRED',
    ACH_NO_POWERS_TEN: 'ACH_NO_POWERS_TEN',
    ACH_PERFECT_CLEAR: 'ACH_PERFECT_CLEAR',
    ACH_SCORE_TEN_THOUSAND: 'ACH_SCORE_HUNDRED_THOUSAND',
    ACH_SCORE_THOUSAND: 'ACH_SCORE_TEN_THOUSAND',
    ACH_STREAK_TEN: 'ACH_STREAK_TEN',
    ACH_TRAIT_SCHOLAR: 'ACH_TRAIT_SCHOLAR',
    ACH_REACH_KEEPER: 'ACH_REACH_KEEPER',
    ACH_REACH_CARTOGRAPHER: 'ACH_REACH_CARTOGRAPHER',
    ACH_REACH_WARDEN: 'ACH_REACH_WARDEN',
    ACH_WARDEN_FELLED: 'ACH_WARDEN_FELLED',
    ACH_ENDLESS_ENTERED: 'ACH_ENDLESS_ENTERED',
    ACH_DEPTH_FIVE: 'ACH_DEPTH_FIVE',
    ACH_DEPTH_TEN: 'ACH_DEPTH_TEN',
    ACH_DEPTH_FIFTEEN: 'ACH_DEPTH_FIFTEEN',
    ACH_DEPTH_TWENTY: 'ACH_DEPTH_TWENTY',
    ACH_KIT_KEEPER: 'ACH_KIT_KEEPER',
    ACH_KIT_EVERY: 'ACH_KIT_EVERY',
    ACH_DAILY_CLEAR: 'ACH_DAILY_CLEAR',
    ACH_DAILY_WARDEN: 'ACH_DAILY_WARDEN',
    ACH_BANNED_WARDEN: 'ACH_BANNED_WARDEN',
    ACH_FULL_HANDS: 'ACH_FULL_HANDS',
    ACH_RELIC_CHORUS: 'ACH_RELIC_CHORUS',
    ACH_PENDULUM_FULL: 'ACH_PENDULUM_FULL',
    ACH_KEEPER_NO_MISS: 'ACH_KEEPER_NO_MISS',
    ACH_CARTOGRAPHER_NO_MISS: 'ACH_CARTOGRAPHER_NO_MISS',
    ACH_WARDEN_NO_MISS: 'ACH_WARDEN_NO_MISS',
    ACH_CHAIN_THIRTY: 'ACH_CHAIN_THIRTY',
    ACH_THREE_MUTATORS_NO_MISS: 'ACH_THREE_MUTATORS_NO_MISS',
    ACH_PAR_FIFTEEN_UNDER: 'ACH_PAR_FIFTEEN_UNDER',
    ACH_ZONE_FOUR_PERFECT: 'ACH_ZONE_FOUR_PERFECT',
    ACH_CONFLUENCE_NO_MISS: 'ACH_CONFLUENCE_NO_MISS',
    ACH_REALM_DEPTH_TEN: 'ACH_REALM_DEPTH_TEN',
    ACH_FLOOR_GOLD_HUNDRED: 'ACH_FLOOR_GOLD_HUNDRED'
} as const satisfies Record<AchievementId, string>;
