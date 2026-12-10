import { applySpiralTurn } from './spiral-rules';
import { countElementMatch, heartGoldFor } from './snowball-relic-rules';
import { applySleeperTurn } from './sleeper-rules';
import { recordRepriseTurn } from './reprise-rules';
import { applyCartographerTurn } from './cartographer-rules';
import { applyKeeperTurn } from './keeper-rules';
import { spendCarveOnPop } from './carve-rules';
import { hasEvolution } from './relic-evolution-rules';
import { applyLayerTurn } from './board-layers-rules';
import { claimCurio } from './curio-rules';
import { applyWardenTurn } from './warden-rules';
import { applyHoldTurn } from './hold-rules';
import {
    type BoardState,
    type FindableKind,
    type RunState,
    type Tile,
    type TileSuit
} from './contracts';
import { chunkBreakMomentumPairs } from './chunk-break-rules';
import { higherChainTier, runChainTier } from './chain-tier-rules';
import { comboColossusBlows, comboRungGold } from './combo-pay-rules';
import { isBoardComplete } from './board-inspection';
import { WILD_PAIR_KEY } from './tile-identity';
import { tilesArePairMatch } from './scoring-rules';
import { clearResolveState } from './run-timer-rules';
import { rotateRunShiftingSpotlight } from './shifting-spotlight-rules';
import { LANTERN_MAX_LIT, resolveLanternLight } from './lantern-light-rules';
import { comboHeatPerksActive, runComboHeatPerks } from './combo-heat-perks';
import { hasRelic, relicRank, CANDLE_RANKS_FROM } from './run-relic-rules';
import { ANCHOR_BONUS_LINKS, resolveAnchorAfterMatch } from './n-back-anchor-rules';
import { applyRestlessDrift, resolveRestlessDrift } from './restless-floor-rules';
import { lookingGlassSwaps, lookingGlassTurnsOnMatch } from './looking-glass-rules';
import { hasMutator } from './mutators';
import { applyRealmTurnToRun, resolveRealmTurn } from './realm-weather-rules';
import { deriveMatchClaimContext } from './match-claim-rules';
import { selectGambitMatchedPair } from './gambit-match-rules';
import { resolveMismatchTurnTransition } from './turn-mismatch-rules';
import { comboCashInActive, potMatch } from './combo-cash-in-rules';
import { applyMissBudget } from './miss-bank';
import { applyRelicMatch } from './relic-match-rules';
import { relicRework, tallowCandleMatchesFrom110 } from './relic-rework-rules';
import { relicStreak, tallowCandleMatchesFrom112 } from './relic-streak-rules';
import { takePairOffBoard } from './board-power-actions';
import { onPoolMatch, onPoolStasisLock, poolComboLinks, poolKinPairs } from './relic-pool-rules';
import { armKinshipKnot } from './relic-pool-loom';
import { resolveTurnMatchFollowup } from './turn-match-followup-rules';
import { resolveTurnMatchBoardCleanup, selectStickyFingersBlockIndex } from './turn-match-board-cleanup-rules';
import { resolveTurnMatchProgress } from './turn-match-progress-rules';
import { resolveTurnMatchBoardResolution } from './turn-match-board-resolution-rules';
import { resolveTurnMatchScoringSummary } from './turn-match-scoring-summary-rules';
import { releaseStrandedStasisBlock, resolveTileTraitEffects } from './tile-trait-rules';
import { appendGameplayJournal } from './gameplay-journal';
import type { GameplayCommand, GameplayEvent } from './gameplay-core-contracts';
import { addTileTraitCountStats, normalizeSessionStats } from './session-stats-rules';
import { runFilteredStringArrayOrNull, runStringArray } from './run-array-guards';
import { runNonNegativeInteger } from './run-number-guards';
import { applyColossusTurnToRun, resolveColossusTurn } from './colossus-rules';
import { applyOddCardTurnToRun, resolveOddCardTurn } from './odd-card-rules';
import { applyWandererTurn } from './wanderer-rules';
import { swaySuitOf } from './realm-sway-rules';
import type { TileTraitInteractionTag } from './tile-trait-rules';
import { isTripleKey, pendingTripleKey, rekeyElementPair, tilesMatchOnBoard } from './match-rule-rules';

const GAMBIT_FAIL_EXTRA_TRIES = 1;

export interface BoardTurnFindableRewardResult {
    commands: GameplayCommand[];
    events: GameplayEvent[];
    scoreGain: number;
    migrated: boolean;
}

export interface BoardTurnWildMatchResult {
    run: RunState;
    commands: GameplayCommand[];
    events: GameplayEvent[];
}

export interface BoardTurnTransitionDependencies {
    finalizeLevel: (
        run: RunState,
        board: BoardState,
        execution?: BoardTurnExecutionContext
    ) => RunState;
    resolveFindableMatchReward: (
        run: RunState,
        findableKind: FindableKind | null,
        commandId: string,
        execution?: BoardTurnExecutionContext
    ) => BoardTurnFindableRewardResult;
    consumeWildMatch: (
        run: RunState,
        wildTileId: string,
        pairedTileId: string,
        commandId: string,
        execution?: BoardTurnExecutionContext
    ) => BoardTurnWildMatchResult;
}

export interface BoardTurnExecutionContext {
    commandId: string;
    events: GameplayEvent[];
    /**
     * Collects the trait interaction tags produced while resolving the turn. The
     * transition returns only a RunState, and the tags are not persisted on it, so
     * without this the board.turn_resolved event could not report which synergies
     * actually fired - and the build-strategy simulation asserts on exactly that.
     */
    traitInteractionTags?: TileTraitInteractionTag[];
}

const flippedTileIdsForRun = (run: RunState): string[] | null =>
    runFilteredStringArrayOrNull(run.board?.flippedTileIds);

interface ResolvedMatchInput {
    run: RunState;
    board: BoardState;
    firstTile: Tile;
    secondTile: Tile;
    thirdTileId?: string;
    /** Triples (`match-rule-rules.ts`): the third card is the three's third, claimed with the other two. */
    claimThird?: boolean;
    encorePairKeys: string[];
    /** Suffix on the command ids the turn issues, so a gambit match and a plain match never collide. */
    commandTag: 'gambit' | 'match';
    execution?: BoardTurnExecutionContext;
}

/*
 * The miss budget (`miss-bank.ts`) is applied after every resolved turn: a miss spends one, and a
 * miss with none left ends the run. Nothing else ends a run mid-floor.
 */

export const createResolveBoardTurnTransition = ({
    finalizeLevel,
    resolveFindableMatchReward: resolveFindableMatchRewardThroughGameplayCore,
    consumeWildMatch: consumeWildMatchThroughGameplayCore
}: BoardTurnTransitionDependencies) => {
    /**
     * A matched pair, whether it came from two flips or from the gambit's three. What a match
     * claims, what its pop takes with it, what it pays, and the run counters it moves.
     */
    const resolveMatchedPair = ({
        run,
        board: sourceBoard,
        firstTile,
        secondTile,
        thirdTileId,
        claimThird,
        encorePairKeys,
        commandTag,
        execution
    }: ResolvedMatchInput): RunState => {
        const {
            claimedFindableKind,
            findableScoreBonus,
            findablesClaimedDelta,
            matchedPairKey,
            usedWild
        } = deriveMatchClaimContext(firstTile, secondTile);
        if (claimedFindableKind === 'meteor_shard') {
            run = { ...run, meteorCharges: runNonNegativeInteger(run.meteorCharges) + 1 };
        }
        if (claimedFindableKind === 'curio') {
            run = claimCurio(run, sourceBoard.level, firstTile.pairKey);
        }
        const matchResolutions = runNonNegativeInteger(run.matchResolutionsThisFloor);
        const findableReward = resolveFindableMatchRewardThroughGameplayCore(
            run,
            claimedFindableKind,
            `findable-match:${run.runSeed}:${sourceBoard.level}:${matchResolutions}:${matchedPairKey}:${commandTag}`,
            execution
        );
        const resolvedFindableScoreBonus = findableReward.migrated ? findableReward.scoreGain : findableScoreBonus;

        const { board, chunkBreak } = resolveTurnMatchBoardResolution({
            run,
            board: sourceBoard,
            firstTileId: firstTile.id,
            secondTileId: secondTile.id,
            thirdTileId,
            claimThird
        });
        /*
         * A findable that went with the chunk is paid the way a matched findable is paid, through
         * the same adapter with its own command id, so its score lands in the same sum.
         */
        const chunkFindable = chunkBreak.claimedFindableKind
            ? resolveFindableMatchRewardThroughGameplayCore(
                  run,
                  chunkBreak.claimedFindableKind,
                  `findable-chunk:${run.runSeed}:${sourceBoard.level}:${matchResolutions}:${matchedPairKey}`,
                  execution
              )
            : { scoreGain: 0, migrated: false, commands: [], events: [] };
        const traitReward = resolveTileTraitEffects({
            run,
            board: sourceBoard,
            sourceTiles: [firstTile, secondTile],
            source: 'match',
            gameplayEffectContext: execution
        });
        const scoring = resolveTurnMatchScoringSummary({
            run,
            sourceBoard,
            resolvedBoard: board,
            matchedPairKey,
            encorePairKeys,
            findableScoreBonus: resolvedFindableScoreBonus + traitReward.scoreBonus,
            chunkScore: chunkBreak.score + chunkFindable.scoreGain
        });
        execution?.traitInteractionTags?.push(...traitReward.interactionTags);
        const wildMatch = usedWild && runNonNegativeInteger(run.wildMatchesRemaining) > 0
            ? consumeWildMatchThroughGameplayCore(
                  run,
                  firstTile.pairKey === WILD_PAIR_KEY ? firstTile.id : secondTile.id,
                  firstTile.pairKey === WILD_PAIR_KEY ? secondTile.id : firstTile.id,
                  `wild-match:${run.runSeed}:${sourceBoard.level}:${matchResolutions}:${commandTag}`,
                  execution
              )
            : { run, commands: [], events: [] };

        const spun = rotateRunShiftingSpotlight(run, board);
        const followup = resolveTurnMatchFollowup({
            run,
            encoreKey: scoring.encoreKey
        });
        const boardCleanup = resolveTurnMatchBoardCleanup({
            run,
            matchedTileIds: [firstTile.id, secondTile.id],
            recallBonus: scoring.recallBonus
        });
        const progress = resolveTurnMatchProgress({
            run,
            cursedMatchedEarly: scoring.cursedMatchedEarly,
            findablesClaimedDelta: findablesClaimedDelta + (chunkBreak.claimedFindableKind ? 1 : 0),
            chunkPairsBroken: chunkBreak.brokenPairKeys.length,
            chunkScore: chunkBreak.score + chunkFindable.scoreGain,
            chunkTier: chunkBreak.tier,
            chainAfter: scoring.currentStreak,
            chunkDroppedPairs: chunkBreak.droppedPairKeys.length,
            chunkMomentumPairs: chunkBreakMomentumPairs(chunkBreak),
            chunkRippleWaves: chunkBreak.waves
        });
        /*
         * The restless floor moves last, on the board the turn actually produced, once the turn
         * count it keys on has ticked. It never touches a pinned card.
         */
        const drift = hasMutator(run, 'restless_floor')
            ? resolveRestlessDrift({
                  board: spun.board,
                  turnsThisFloor: progress.turnsThisFloor,
                  driftsBefore: runNonNegativeInteger(run.restlessDriftsThisFloor),
                  pinnedTileIds: boardCleanup.pinnedTileIds,
                  runSeed: run.runSeed,
                  rulesVersion: run.runRulesVersion
              })
            : null;
        const boardAfterRestless = drift?.kind === 'drift' ? applyRestlessDrift(spun.board, drift.swaps) : spun.board;
        /*
         * The looking glass turns on every third match of the floor, before anything that reads
         * where cards are (the lantern, the realm, the anchor, sticky fingers), so they all read the
         * mirrored board. The pair just matched and every pair the pop took are still burning where
         * they were taken, and pinned cards are paid for: those stay (`looking-glass-rules.ts`).
         */
        const glassTurns = hasMutator(run, 'looking_glass') && lookingGlassTurnsOnMatch(progress.matchResolutionsThisFloor);
        const glassStays = glassTurns
            ? [
                  firstTile.id,
                  secondTile.id,
                  ...sourceBoard.tiles.filter((tile) => chunkBreak.brokenPairKeys.includes(tile.pairKey)).map((tile) => tile.id)
              ]
            : [];
        const boardAfterDrift = glassTurns
            ? applyRestlessDrift(boardAfterRestless, lookingGlassSwaps(boardAfterRestless, boardCleanup.pinnedTileIds, glassStays))
            : boardAfterRestless;
        /*
         * The lantern lights last, on the board the player will look at: after the pop has taken
         * what it takes and any drift has moved what it moves, so a lit face is where it will be.
         */
        // The lantern hall lights every match; the Tallow Candle relic lights a floor's first one;
        // the combo's afterglow lights one to three from Hot (`combo-heat-perks.ts`), on the heat
        // the run carried into the turn.
        // From rules 77 the Candle has ranks: it lights the floor's first one, two or three matches (DGE-014).
        // From rules 110 it lights the floor's first five matches, one more a rank, counted as matches made rather
        // than pairs gone, so a pop does not spend it (`relic-rework-rules.ts`). From rules 112 one fewer (`relic-streak-rules.ts`).
        const candleMatches = relicStreak(run) ? tallowCandleMatchesFrom112(relicRank(run, 'tallow_candle')) : relicRework(run) ? tallowCandleMatchesFrom110(relicRank(run, 'tallow_candle')) : (run.runRulesVersion ?? 0) >= CANDLE_RANKS_FROM ? relicRank(run, 'tallow_candle') : 1;
        const candleCount = relicRework(run) ? runNonNegativeInteger(run.matchResolutionsThisFloor) : runNonNegativeInteger(sourceBoard.matchedPairs);
        const candleLit = hasRelic(run, 'tallow_candle') && candleCount < candleMatches;
        const heatPerks = runComboHeatPerks(run);
        const lanternLights = hasMutator(run, 'lantern_light') || candleLit;
        const lanternMax = lanternLights ? LANTERN_MAX_LIT : heatPerks.afterglow;
        const lanternLit =
            lanternMax > 0
                ? resolveLanternLight({
                      board: boardAfterDrift,
                      matchedTileIds: [firstTile.id, secondTile.id],
                      turnsThisFloor: progress.turnsThisFloor,
                      runSeed: run.runSeed,
                      rulesVersion: run.runRulesVersion,
                      maxLit: lanternMax
                  })
                : [];
        /*
         * The realm answers last (`realm-weather-rules.ts`): an omen's reaction, a doused fire, cut
         * vines, the clocks, and on its turn the weather, on the board the player will look at.
         */
        // The sway's input (`realm-sway-rules.ts`): the pair matched and every pair the pop took, by suit.
        const pairsBySuit: Partial<Record<TileSuit, number>> = {};
        const swayPairs = [firstTile.pairKey, ...chunkBreak.brokenPairKeys];
        for (const pairKey of swayPairs) {
            const suit = swaySuitOf(sourceBoard.tiles.find((tile) => tile.pairKey === pairKey));
            if (suit) pairsBySuit[suit] = (pairsBySuit[suit] ?? 0) + 1;
        }
        // The group that casts its element: the matched pair and every card the pop took.
        const castPairs = new Set(swayPairs);
        const groupTileIds = sourceBoard.tiles.filter((tile) => castPairs.has(tile.pairKey)).map((tile) => tile.id);
        const realmTurn = resolveRealmTurn({
            run,
            board: boardAfterDrift,
            pairsBySuit,
            groupTileIds,
            outcome: 'match',
            tileIds: [firstTile.id, secondTile.id],
            sourceTiles: [firstTile, secondTile],
            turnsThisFloor: progress.turnsThisFloor,
            pinnedTileIds: boardCleanup.pinnedTileIds
        });
        const boardAfterRealm = realmTurn.board;
        const stats = normalizeSessionStats(run.stats);
        /*
         * The anchor (Anchor Chain): read on the board the player will look at next. A matched anchor
         * pays an extra chain link, which the rungs and the miss bank read like any other.
         */
        const anchor = hasMutator(run, 'n_back_anchor')
            ? resolveAnchorAfterMatch({
                  board: boardAfterRealm,
                  anchorPairKeyBefore: run.nBackAnchorPairKey,
                  matchesSinceAnchorBefore: runNonNegativeInteger(run.nBackMatchCounter),
                  matchedPairKey: firstTile.pairKey,
                  runSeed: run.runSeed,
                  rulesVersion: run.runRulesVersion,
                  matchResolutions: runNonNegativeInteger(run.matchResolutionsThisFloor)
              })
            : null;
        // Rules 114 (`relic-pool-rules.ts`): a pool relic may count the match as more links (Conduit Lens, Keystone), as the anchor does.
        const poolLinks = poolComboLinks(run, [firstTile, secondTile]);
        const streakAfter = runNonNegativeInteger(scoring.currentStreak) + (anchor?.anchorMatched ? ANCHOR_BONUS_LINKS : 0) + poolLinks;

        const journaledRun = execution
            ? wildMatch.run
            : appendGameplayJournal(
                  wildMatch.run,
                  [...wildMatch.commands, ...findableReward.commands, ...(traitReward.gameplayCommands ?? [])],
                  [...wildMatch.events, ...findableReward.events, ...(traitReward.gameplayEvents ?? [])]
              );
        const nextRun: RunState = {
            ...journaledRun,
            status: 'playing',
            board: boardAfterRealm,
            shiftingSpotlightNonce: spun.shiftingSpotlightNonce,
            restlessDriftsThisFloor:
                runNonNegativeInteger(run.restlessDriftsThisFloor) + (drift?.kind === 'drift' ? 1 : 0),
            lookingGlassTurnsThisFloor: runNonNegativeInteger(run.lookingGlassTurnsThisFloor) + (glassTurns ? 1 : 0),
            // Lantern of Recall (`relic-evolution-rules.ts`): what was lit stays lit for the floor, the new light added to it.
            lanternLitTileIds: hasEvolution(run, 'lantern_of_recall')
                ? [...new Set([...(run.lanternLitTileIds ?? []), ...lanternLit])].filter((id) => boardAfterRealm.tiles.some((tile) => tile.id === id && tile.state === 'hidden'))
                : lanternLit,
            // The lantern's own count: the afterglow is counted by the heat perks, not here.
            lanternLightsThisFloor: runNonNegativeInteger(run.lanternLightsThisFloor) + (lanternLights && lanternLit.length > 0 ? 1 : 0),
            heatPerkTurnsThisFloor: runNonNegativeInteger(run.heatPerkTurnsThisFloor) + (comboHeatPerksActive(heatPerks) ? 1 : 0),
            powersUsedThisRun: usedWild ? true : run.powersUsedThisRun,
            wildMatchesRemaining: runNonNegativeInteger(journaledRun.wildMatchesRemaining),
            peekCharges: runNonNegativeInteger(run.peekCharges) + runNonNegativeInteger(traitReward.peekChargeGain),
            // No trait pays in these any more; they are carried through normalized, as every other
            // counter a resolved match writes back is.
            shuffleCharges: runNonNegativeInteger(run.shuffleCharges),
            regionShuffleCharges: runNonNegativeInteger(run.regionShuffleCharges),
            flashPairCharges: runNonNegativeInteger(run.flashPairCharges),
            nBackMatchCounter: anchor ? anchor.matchesSinceAnchor : followup.nBackMatchCounter,
            nBackAnchorPairKey: anchor ? anchor.anchorPairKey : null,
            anchorClaimsThisFloor: runNonNegativeInteger(run.anchorClaimsThisFloor) + (anchor?.anchorMatched ? 1 : 0),
            matchedPairKeysThisRun: [...runStringArray(run.matchedPairKeysThisRun), scoring.encoreKey],
            // The Hearts' count (`snowball-relic-rules.ts`): every match of an element this run, held or not.
            ...countElementMatch({ relics: run.relics, runRulesVersion: run.runRulesVersion, elementMatchesThisRun: run.elementMatchesThisRun }, firstTile.suit),
            pinnedTileIds: boardCleanup.pinnedTileIds,
            recallFocus: boardCleanup.recallFocus,
            recallMatchesThisFloor: boardCleanup.recallMatchesThisFloor,
            recallBonusScoreThisFloor: boardCleanup.recallBonusScoreThisFloor,
            forgottenTileIdsThisFloor: boardCleanup.forgottenTileIdsThisFloor,
            stickyBlockIndex: traitReward.stickyBlockIndex ?? selectStickyFingersBlockIndex(run, boardAfterRealm, firstTile.id),
            ...progress,
            stats: {
                ...stats,
                totalScore: runNonNegativeInteger(scoring.totalScore),
                currentLevelScore: runNonNegativeInteger(scoring.currentLevelScore),
                bestScore: Math.max(runNonNegativeInteger(scoring.bestScore), runNonNegativeInteger(scoring.totalScore)),
                matchesFound: runNonNegativeInteger(stats.matchesFound) + 1,
                currentStreak: streakAfter,
                bestStreak: Math.max(runNonNegativeInteger(stats.bestStreak), streakAfter),
                highestLevel: Math.max(runNonNegativeInteger(stats.highestLevel), runNonNegativeInteger(board.level)),
                tileTraitMatches: addTileTraitCountStats(stats.tileTraitMatches, [firstTile, secondTile])
            },
            timerState: clearResolveState(run)
        };

        // The Gilded Heart (`snowball-relic-rules.ts`, rules 102): a match of a held Heart's element pays gold.
        const heartGold = heartGoldFor(run, firstTile.suit);
        if (heartGold > 0) nextRun.gold = runNonNegativeInteger(nextRun.gold) + heartGold;
        // The combo pays (`combo-pay-rules.ts`, rules 106): a step of the multiplier reached is gold.
        const rungGold = comboRungGold(run, nextRun);
        if (rungGold > 0) {
            nextRun.gold = runNonNegativeInteger(nextRun.gold) + rungGold;
            nextRun.comboRungGold = runNonNegativeInteger(run.comboRungGold) + rungGold;
        }
        // Cash in (`combo-cash-in-rules.ts`, `?combo2=1` only): the multiplier's share and the rung gold wait in the pot.
        if (comboCashInActive(run)) Object.assign(nextRun, potMatch(run, nextRun, scoring.matchScore, scoring.comboMultiplier, rungGold));

        Object.assign(nextRun, applyRealmTurnToRun(nextRun, realmTurn));
        /*
         * The Colossus takes the turn last (`colossus-rules.ts`), on the board everything else has
         * finished with: a hit for a pair of the element it was showing, a chip for any other, and
         * its clock. From rules 107 a hit at Fever lands twice (`comboColossusBlows`).
         */
        if (nextRun.board) {
            Object.assign(
                nextRun,
                applyColossusTurnToRun(nextRun, resolveColossusTurn({ board: nextRun.board, outcome: 'match', pairsBySuit, turnsThisFloor: progress.turnsThisFloor, blows: comboColossusBlows(nextRun) }))
            );
            // The odd cards after it: a Turncoat matched this turn counted as what it was (`odd-card-rules.ts`).
            Object.assign(nextRun, applyOddCardTurnToRun(nextRun, resolveOddCardTurn({ board: nextRun.board!, turnsThisFloor: progress.turnsThisFloor })));
        }
        // The rung the HUD now shows, read the way it reads it, kept as the floor's and the run's peak.
        const shownTier = runChainTier(nextRun);
        // Relics that decide the run (`relic-match-rules.ts`, rules 109): the Hearts answer their element's match.
        const cleanedNextRun = applyRelicMatch(run, releaseStrandedStasisBlock({
            ...nextRun,
            peakChainTierThisFloor: higherChainTier(run.peakChainTierThisFloor, shownTier),
            peakChainTierThisRun: higherChainTier(run.peakChainTierThisRun, shownTier)
        }), {
            suit: firstTile.suit,
            matchedTileIds: [firstTile.id, secondTile.id],
            candleLitTileIds: candleLit && !hasMutator(run, 'lantern_light') ? lanternLit : []
        });
        // Rules 114 (`relic-pool-rules.ts`): the pool's relics answer the match, a clearing one too (`clears`), and a Stasis lock it set.
        const clears = isBoardComplete(cleanedNextRun.board ?? spun.board);
        const pooledRun = onPoolMatch(run, cleanedNextRun, { tiles: [firstTile, secondTile], clears, extraLinks: poolLinks, takePair: takePairOffBoard, ...(chunkBreak.relicPop ? { relicPop: chunkBreak.relicPop } : {}) });
        const lockedRun = traitReward.stickyBlockIndex != null ? onPoolStasisLock(run, pooledRun, traitReward.stickyBlockIndex) : pooledRun;
        const completionBoard = lockedRun.board ?? spun.board;
        return isBoardComplete(completionBoard) ? finalizeLevel(lockedRun, completionBoard, execution) : lockedRun;
    };

    const resolveGambitThree = (
        run: RunState,
        encorePairKeys: string[],
        execution?: BoardTurnExecutionContext
    ): RunState => {
        const flippedTileIds = flippedTileIdsForRun(run);
        if (!run.board || !flippedTileIds || flippedTileIds.length !== 3) {
            return run;
        }
        const [aId, bId, cId] = flippedTileIds;
        const ta = run.board.tiles.find((t) => t.id === aId);
        const tb = run.board.tiles.find((t) => t.id === bId);
        const tc = run.board.tiles.find((t) => t.id === cId);
        if (!ta || !tb || !tc) {
            return run;
        }
        const selection = selectGambitMatchedPair(run.board);

        if (selection) {
            const { firstTileId: matchA, secondTileId: matchB, thirdTileId: thirdId } = selection;
            const tileMatchA = run.board.tiles.find((t) => t.id === matchA);
            const tileMatchB = run.board.tiles.find((t) => t.id === matchB);
            if (!tileMatchA || !tileMatchB) {
                return run;
            }
            // The gambit is spent before the match resolves, so a floor clear inside the match
            // sees it spent and can hand the next floor a fresh one.
            return resolveMatchedPair({
                run: {
                    ...run,
                    gambitThirdFlipUsed: true,
                    gambitAvailableThisFloor: false,
                    powersUsedThisRun: true
                },
                board: run.board,
                firstTile: tileMatchA,
                secondTile: tileMatchB,
                thirdTileId: thirdId,
                encorePairKeys,
                commandTag: 'gambit',
                execution
            });
        }

        const mismatch = resolveMismatchTurnTransition({
            run,
            board: run.board,
            tileIds: [aId, bId, cId],
            sourceTiles: [ta, tb, tc],
            triesDelta: GAMBIT_FAIL_EXTRA_TRIES,
        });
        return {
            ...mismatch,
            gambitThirdFlipUsed: true,
            gambitAvailableThisFloor: false,
            powersUsedThisRun: true
        };
    };

    /**
     * Triples (`match-rule-rules.ts`): the third card of a turn whose first two were one three. The three's
     * third (or the joker, standing in for it) claims all three as one match; any other card is a miss, and all
     * three turn back.
     */
    const resolveTripleThird = (
        run: RunState,
        encorePairKeys: string[],
        execution?: BoardTurnExecutionContext
    ): RunState => {
        const [aId, bId, cId] = flippedTileIdsForRun(run) ?? [];
        const ta = run.board?.tiles.find((t) => t.id === aId);
        const tb = run.board?.tiles.find((t) => t.id === bId);
        const tc = run.board?.tiles.find((t) => t.id === cId);
        if (!run.board || !ta || !tb || !tc) {
            return run;
        }
        if (tilesArePairMatch(ta, tc)) {
            const counted = { ...run, triplesClaimedThisFloor: runNonNegativeInteger(run.triplesClaimedThisFloor) + 1 };
            // A joker third is the pair's second card, so the joker's own rules see it, and stands in for the one left.
            const [first, second, third] = tc.pairKey === WILD_PAIR_KEY ? [ta, tc, tb] : [ta, tb, tc];
            return resolveMatchedPair({
                run: counted,
                board: run.board,
                firstTile: first,
                secondTile: second,
                thirdTileId: third.id,
                claimThird: true,
                encorePairKeys,
                commandTag: 'match',
                execution
            });
        }
        return resolveMismatchTurnTransition({
            run,
            board: run.board,
            tileIds: [aId!, bId!, cId!],
            sourceTiles: [ta, tb, tc],
            triesDelta: 1,
        });
    };

    const resolveTwoFlippedTiles = (
        run: RunState,
        encorePairKeys: string[],
        execution?: BoardTurnExecutionContext
    ): RunState => {
        const flippedTileIds = flippedTileIdsForRun(run);
        if (!run.board || !flippedTileIds || flippedTileIds.length !== 2) {
            return run;
        }
        const [firstId, secondId] = flippedTileIds;
        const firstTile = run.board.tiles.find((tile) => tile.id === firstId);
        const secondTile = run.board.tiles.find((tile) => tile.id === secondId);

        if (!firstTile || !secondTile) {
            return run;
        }

        // Triples: two of a three resolved with no third turned (the Zone's replay, a turn cut short) go back down, a
        // miss - and so do two of a Sequences three turned out of order.
        if (pendingTripleKey(run.board) != null || (firstTile.pairKey === secondTile.pairKey && isTripleKey(run.board, firstTile.pairKey))) {
            return resolveMismatchTurnTransition({
                run,
                board: run.board,
                tileIds: [firstId!, secondId!],
                sourceTiles: [firstTile, secondTile],
                triesDelta: 1,
            });
        }

        // Element pairs (`match-rule-rules.ts`): two plain cards of one element, of different pairs, are made one
        // pair first - their old partners take the key left over - and then match as any pair does.
        // Rules 123 (built as 121) (`relic-pool-loom.ts`): the Kinship Knot pairs by element on a floor with no match rule, once armed.
        const kin = run.board.matchRule == null && poolKinPairs(run);
        if (!tilesArePairMatch(firstTile, secondTile) && tilesMatchOnBoard(run.board, firstTile, secondTile, tilesArePairMatch, kin)) {
            const board = rekeyElementPair(run.board, firstTile.id, secondTile.id);
            const rekeyed = kin
                ? { ...armKinshipKnot(run, run.board, firstTile.id, secondTile.id), board }
                : { ...run, board, elementPairsRekeyedThisFloor: runNonNegativeInteger(run.elementPairsRekeyedThisFloor) + 1 };
            return resolveMatchedPair({
                run: rekeyed,
                board,
                firstTile: board.tiles.find((tile) => tile.id === firstTile.id)!,
                secondTile: board.tiles.find((tile) => tile.id === secondTile.id)!,
                encorePairKeys,
                commandTag: 'match',
                execution
            });
        }
        if (tilesArePairMatch(firstTile, secondTile)) {
            return resolveMatchedPair({
                run,
                board: run.board,
                firstTile,
                secondTile,
                encorePairKeys,
                commandTag: 'match',
                execution
            });
        }

        return resolveMismatchTurnTransition({
            run,
            board: run.board,
            tileIds: [firstId, secondId],
            sourceTiles: [firstTile, secondTile],
            triesDelta: 1,
        });
    };

    const resolveBoardTurn = (
        run: RunState,
        encorePairKeys: string[] = [],
        execution?: BoardTurnExecutionContext
    ): RunState => {
        if (run.status === 'gameOver') {
            return run;
        }
        if (!run.board) {
            return run;
        }
        const flippedTileIds = flippedTileIdsForRun(run);
        if (!flippedTileIds) {
            return run;
        }
        if (flippedTileIds.length === 3) {
            // A third card after two of a three is the three's turn, not the Gambit's.
            const three = pendingTripleKey({ ...run.board, flippedTileIds: flippedTileIds.slice(0, 2) }) != null;
            const resolved = three ? resolveTripleThird(run, encorePairKeys, execution) : resolveGambitThree(run, encorePairKeys, execution);
            return applySpiralTurn(run, recordRepriseTurn(run, spendCarveOnPop(run, applyWardenTurn(run, applyLayerTurn(run, applyWandererTurn(run, applyCartographerTurn(run, applyKeeperTurn(run, applySleeperTurn(run, applyHoldTurn(run, applyMissBudget(run, resolved)))))))))), (survived) => finalizeLevel(survived, survived.board!, execution));
        }
        if (flippedTileIds.length !== 2) {
            return run;
        }
        return applySpiralTurn(run, recordRepriseTurn(run, spendCarveOnPop(run, applyWardenTurn(run, applyLayerTurn(run, applyWandererTurn(run, applyCartographerTurn(run, applyKeeperTurn(run, applySleeperTurn(run, applyHoldTurn(run, applyMissBudget(run, resolveTwoFlippedTiles(run, encorePairKeys, execution))))))))))), (survived) => finalizeLevel(survived, survived.board!, execution));
    };
    return resolveBoardTurn;
};
