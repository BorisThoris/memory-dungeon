import type { RelicId, RunState } from './contracts';
import { decodeRelicBans, encodeRelicBans } from './relic-ban-rules';
import { decodeStartingKit, encodeStartingKit, STARTING_KITS_FROM, type StartingKitId } from './starting-kit-rules';

/**
 * The recipe that reproduces a run on another machine.
 *
 * `buildRunShareKey` in `run-history.ts` predates this and records only `mode:rules:seed`. There is
 * one mode, so that is not enough to reproduce what the player played: chaos, practice, a scholar
 * contract and a pin vow are all setup-sheet choices on the same mode, and every one of them would
 * produce a key that replays as a plain Classic run on the same board. A key that hands someone a
 * different run under the same name is worse than no key, so this carries the variant a player
 * actually set up.
 *
 * The `md1` prefix is a version marker. When the shape has to change, old keys can still be read
 * or refused deliberately instead of silently parsing into something else. Three variants have
 * been refused that way: `showcase` went with the dungeon layer, `meditation` with the mode
 * collapse, and `gauntlet` with the clock, which the thesis rules out. A key naming one of them
 * parses as nothing rather than as a Classic run on the same seed, because it never was one.
 *
 * A run with a ban list (`relic-ban-rules.ts`) carries it as a segment **before the seed**, `md1:classic:120:b1f0:12345`:
 * a bit per relic in `RELIC_BAN_ORDER`, in hex. Before the seed on purpose: a build older than the ban list reads keys
 * with a pattern that ends at the seed and ignores whatever follows, so a trailing segment would be dropped and the seed
 * played with every relic on the shelf - a different run under the same key. Placed here, that build finds no seed where
 * it expects one and refuses the key. A run without bans writes no segment, so its key is exactly what it always was.
 *
 * A run with a starting kit (`starting-kit-rules.ts`) carries it the same way, as `k<code>` after the ban segment and before
 * the seed (`md1:classic:123:k2:12345`, the code the kit's index in the append-only `STARTING_KIT_ORDER`), for the same
 * reason: a build without kits refuses the key rather than play the seed from the plain start. A kit on rules older than
 * `STARTING_KITS_FROM`, or a code this build does not ship, is refused too.
 */

export const RUN_SHARE_KEY_PREFIX = 'md1';

export type RunShareVariant = 'classic' | 'wild' | 'practice' | 'scholar' | 'pin_vow';

export interface RunShareKey {
    readonly campPreference?: RunState['campPreference'];
    /** The Depths (`depth-rules.ts`): only above 0, so older keys read as they always did. */
    readonly depth?: number;
    readonly variant: RunShareVariant;
    readonly rulesVersion: number;
    readonly seed: number;
    /** The ban list (`relic-ban-rules.ts`): only when the run banned something, so older keys read as they always did. */
    readonly relicBans?: readonly RelicId[];
    /** The starting kit (`starting-kit-rules.ts`): only when the run started with one, so older keys read as they always did. */
    readonly startingKit?: StartingKitId;
}

/**
 * Why a run cannot be handed over, in the words the player is shown.
 *
 * Nothing refuses today — the daily and the puzzle board were the only two runs a seed could not
 * reproduce, and both went with the mode collapse. The daily came back on 2026-12-11 as a seed
 * (`daily-seed.ts`), so its key is a plain Classic key and needs no refusal: pasted, it replays the
 * day's board without counting as the day's attempt. The type stays because `describeRunShareKey`
 * returns a union the callers already branch on, and the next unshareable run should refuse here
 * rather than hand out a key that replays as something else.
 */
export type RunShareRefusal = 'This run cannot be reproduced from a seed.';

const variantOf = (run: RunState): RunShareVariant | RunShareRefusal => {
    // Same precedence as `createRestartRun`, so a key and a retry never disagree.
    // A seed replays at the normal pace: a test-pace run (`descent-pace-rules.ts`) cannot be shared.
    if (run.descentPace === 'fast') {
        return 'This run cannot be reproduced from a seed.';
    }
    if (run.activeContract?.maxPinsTotalRun != null) {
        return 'pin_vow';
    }
    if (run.wildMenuRun) {
        return 'wild';
    }
    if (run.practiceMode) {
        return 'practice';
    }
    if (run.activeContract?.noShuffle === true) {
        return 'scholar';
    }
    return 'classic';
};

const isRefusal = (value: RunShareVariant | RunShareRefusal): value is RunShareRefusal => value.includes(' ');

export const describeRunShareKey = (run: RunState): { key: RunShareKey } | { refusal: RunShareRefusal } => {
    const variant = variantOf(run);
    if (isRefusal(variant)) {
        return { refusal: variant };
    }
    const seed = run.lastRunSummary?.runSeed ?? run.runSeed;
    const rulesVersion = run.lastRunSummary?.runRulesVersion ?? run.runRulesVersion;
    return {
        key: {
            rulesVersion,
            seed,
            variant,
            ...(rulesVersion >= 64 && run.campPreference ? { campPreference: run.campPreference } : {}),
            ...(run.depth ? { depth: run.depth } : {}),
            ...(run.relicBans && run.relicBans.length > 0 ? { relicBans: [...run.relicBans] } : {}),
            ...(run.startingKit ? { startingKit: run.startingKit } : {})
        }
    };
};

export const encodeRunShareKey = (key: RunShareKey): string =>
    `${RUN_SHARE_KEY_PREFIX}:${key.variant}:${key.rulesVersion}:${key.relicBans && key.relicBans.length > 0 ? `b${encodeRelicBans(key.relicBans)}:` : ''}${key.startingKit ? `k${encodeStartingKit(key.startingKit)}:` : ''}${key.seed}${key.rulesVersion >= 64 && key.campPreference ? `:${key.campPreference}` : ''}${key.depth ? `:d${key.depth}` : ''}`;

const VARIANTS: ReadonlySet<string> = new Set<RunShareVariant>(['classic', 'pin_vow', 'practice', 'scholar', 'wild']);

/**
 * Reads a key out of whatever the player pasted. The copy button puts a whole sentence on the
 * clipboard, and people paste the sentence, so the key is found inside the text rather than
 * required to be the whole of it.
 */
export const parseRunShareKey = (input: string): RunShareKey | null => {
    // The camp segment is one of its words, so a Depth segment (`:d5`) is never read as a camp.
    // The ban segment (`:b<hex>`) sits before the seed, where an older build's pattern refuses it (see the header).
    const match = /md1:([a-z_]+):(\d+):(?:b([0-9a-f]+):)?(?:k(\d+):)?(\d+)(?::(survive|study|score|evolve))?(?::d(\d+))?/iu.exec(input.trim());
    if (!match) {
        return null;
    }
    const [, rawVariant = '', rawRules = '', rawBans, rawKit, rawSeed = '', rawCamp, rawDepth] = match;
    const variant = rawVariant.toLowerCase();
    if (!VARIANTS.has(variant)) {
        return null;
    }
    const rulesVersion = Number.parseInt(rawRules, 10);
    const seed = Number.parseInt(rawSeed, 10);
    if (!Number.isSafeInteger(rulesVersion) || !Number.isSafeInteger(seed)) {
        return null;
    }
    if (rawCamp && !['survive', 'study', 'score', 'evolve'].includes(rawCamp.toLowerCase())) return null;
    const depth = rawDepth ? Number.parseInt(rawDepth, 10) : 0;
    // A ban segment naming a relic this build does not have is refused: the run it names cannot be played here.
    const relicBans = rawBans ? decodeRelicBans(rawBans.toLowerCase()) : [];
    if (relicBans === null) return null;
    // A kit this build does not ship, or one on rules before kits, names a run that cannot be played here.
    const startingKit = rawKit ? decodeStartingKit(rawKit) : null;
    if (rawKit && (startingKit === null || rulesVersion < STARTING_KITS_FROM)) return null;
    return { rulesVersion, seed, variant: variant as RunShareVariant,
        ...(rulesVersion >= 64 && rawCamp ? { campPreference: rawCamp.toLowerCase() as RunState['campPreference'] } : {}),
        ...(Number.isSafeInteger(depth) && depth > 0 ? { depth } : {}),
        ...(relicBans.length > 0 ? { relicBans } : {}),
        ...(startingKit ? { startingKit } : {}) };
};
