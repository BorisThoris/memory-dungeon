import { tr } from '../../shared/i18n';
import type { RunState } from '../../shared/contracts';
import { getChainTier, type ChainTier } from '../../shared/chain-tier-rules';
import { descentLengthFor } from '../../shared/descent-length-rules';
import { runDepth } from '../../shared/depth-rules';
import { REALMS, runRealmId } from '../../shared/realm-rules';
import { heldRelicIds, relicDefinition } from '../../shared/run-relic-rules';
import { describeRunModeIdentity } from '../../shared/run-mode-identity';
import { describeRunShareKey, encodeRunShareKey } from '../../shared/run-share-key';
import { runNonNegativeInteger } from '../../shared/run-number-guards';
import { CHAIN_TIER_LABELS } from '../copy/chainBeat';
import { RUN_SHELL_LABELS } from '../copy/runDialogCopy';

/**
 * What the results screen's "Save image" card says about a run (1200x630, `runShareCardCanvas.ts`
 * draws it). Pure: the run in, the words and numbers out, so a test can read the card without a
 * canvas. It reads the same sources the screen and the share line do - the key from
 * `run-share-key.ts`, the Descent's length from `descent-length-rules.ts`, the assist from the
 * flag the global record reads - so the image never claims what the screen does not.
 */

export const RUN_SHARE_CARD_WIDTH = 1200;
export const RUN_SHARE_CARD_HEIGHT = 630;

export interface RunShareCard {
    readonly title: string;
    /** The run's mode as the screen names it (Classic Dungeon, Wild Run, Practice...). */
    readonly modeLabel: string;
    readonly floor: number;
    /** The Warden's floor for this run's rules: 40 from rules 93, 60 before. */
    readonly descentLength: number;
    readonly wardenFell: boolean;
    /** "Floor 23 of 40", or the Warden's fall. */
    readonly floorLine: string;
    readonly score: string;
    /** The Depths (`depth-rules.ts`); 0 is the game as it was. */
    readonly depth: number;
    /** Relic names held at the end, in the order they were taken. */
    readonly relics: readonly string[];
    /** The realm the run ended in, by its place name; null before realms or between them. */
    readonly realm: string | null;
    /** The realm's colour, for the card's accent; null without a realm. */
    readonly accent: string | null;
    /** The highest rung the chain reached (Clean, Sharp, Fever); null when it never reached one. */
    readonly comboTier: string | null;
    readonly bestChain: number;
    /** The `md1` key, or null when the run cannot be handed over. */
    readonly seedKey: string | null;
    /** "Play this seed" with the key, or why there is none. */
    readonly seedLine: string;
    /** A test-pace run (`descent-pace-rules.ts`): the card wears the TEST tag. */
    readonly testPace: boolean;
    /** Pair-distance hints were on (the flag the global record reads): the card says it is off the record. */
    readonly assisted: boolean;
    /** The tags along the card's top edge, in order: TEST, then the assist. */
    readonly tags: readonly string[];
}

const GAME_TITLE = tr.s('Memory Dungeon');

export const runShareCardLabels = {
    score: tr.s('Score'),
    depth: tr.s('Depth'),
    relics: tr.s('Relics'),
    noRelics: tr.s('None held'),
    realm: tr.s('Realm'),
    noRealm: tr.s('No realm'),
    bestCombo: tr.s('Best combo'),
    noCombo: tr.s('No rung reached'),
    assisted: tr.s('Assisted: off the record')
};

const floorLineFor = (floor: number, length: number, wardenFell: boolean): string => {
    if (wardenFell && floor > length) return tr`Floor ${floor}: past the Warden, ${length} floors down`;
    if (wardenFell) return tr`The Warden fell: floor ${floor} of ${length}`;
    return tr`Floor ${floor} of ${length}`;
};

const peakTier = (run: RunState): ChainTier => {
    const recorded = run.lastRunSummary?.peakChainTier ?? run.peakChainTierThisRun;
    if (recorded) return recorded;
    // Summaries from before the peak was recorded: the best chain against the standard rungs.
    return getChainTier(runNonNegativeInteger(run.lastRunSummary?.bestChain ?? run.bestChainThisRun));
};

export const buildRunShareCard = (run: RunState): RunShareCard => {
    const summary = run.lastRunSummary;
    const rulesVersion = summary?.runRulesVersion ?? run.runRulesVersion;
    const descentLength = descentLengthFor(rulesVersion);
    const floor = Math.max(1, runNonNegativeInteger(summary?.highestLevel ?? run.stats.highestLevel), runNonNegativeInteger(run.board?.level));
    const endReason = summary?.runEndReason ?? run.runEndReason;
    // A run is in Endless only once it chose to go on past a cleared Warden (`descendIntoEndless`,
    // `warden-rules.ts`), the flag the screen's Warden line reads too; the floor check keeps an older save honest.
    const wardenFell = endReason === 'warden_cleared' || run.endless === true || floor > descentLength;
    const realmId = runRealmId(run);
    const tier = peakTier(run);
    const bestChain = runNonNegativeInteger(summary?.bestChain ?? Math.max(runNonNegativeInteger(run.bestChainThisRun), runNonNegativeInteger(run.bestChainThisFloor)));
    const recipe = describeRunShareKey(run);
    const seedKey = 'key' in recipe ? encodeRunShareKey(recipe.key) : null;
    const testPace = run.descentPace === 'fast';
    const assisted = summary?.assisted === true || run.assisted === true;
    return {
        title: GAME_TITLE,
        modeLabel: describeRunModeIdentity(run).label,
        floor,
        descentLength,
        wardenFell,
        floorLine: floorLineFor(floor, descentLength, wardenFell),
        score: (summary?.totalScore ?? run.stats.totalScore).toLocaleString('en-US'),
        depth: runDepth(run),
        relics: heldRelicIds(run).map((id) => relicDefinition(id).title),
        realm: realmId ? REALMS[realmId].place : null,
        accent: realmId ? REALMS[realmId].color : null,
        comboTier: tier === 'none' ? null : CHAIN_TIER_LABELS[tier],
        bestChain,
        seedKey,
        seedLine: seedKey ? tr`Play this seed: ${seedKey}` : 'refusal' in recipe ? recipe.refusal : '',
        testPace,
        assisted,
        tags: [...(testPace ? [RUN_SHELL_LABELS.testPace.toUpperCase()] : []), ...(assisted ? [runShareCardLabels.assisted] : [])]
    };
};

/** The file a saved card is written as: the game, the floor and the seed, nothing the OS would refuse. */
export const runShareCardFileName = (card: RunShareCard, runSeed: number): string =>
    `memory-dungeon-floor-${card.floor}-${runNonNegativeInteger(runSeed)}.png`;
