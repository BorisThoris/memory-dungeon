import { plural, tr } from './i18n';
import { applyStillBell, STILL_BELL_SOURCE_ID, stillBellFeedbackLine } from './still-bell-rules';
import { missBankCap as purseBankCap, missesLeft as purseMissesLeft } from './miss-bank';
import { runComboMultiplier } from './combo-pay-rules';
import { MISERS_PURSE_SOURCE_ID, takeMisersPurse } from './misers-purse-rules';
import { runRealmId } from './realm-rules';
import { applyStormGlass, STORM_GLASS_SOURCE_ID, stormGlassFeedbackLine } from './storm-glass-rules';
import { applyCrucible, CRUCIBLE_SOURCE_ID, crucibleFeedbackLine } from './crucible-rules';
import { reflowRunBoard } from './board-layout-rules';
import { revealFinalPair } from './final-pair-rules';
import {
    applyFlashPair,
    applyBomb,
    applyPeek,
    applyRegionShuffle,
    applyShuffle,
    applyTileSwap,
    cancelResolvingWithUndo
} from './board-power-actions';
import { maxPinnedTilesForRun, togglePinnedTile } from './board-power-state';
import { callMeteor, meteorCharges } from './meteor-rules';
import type { TileTraitInteractionTag } from './tile-trait-rules';
import { createFlipTileTransition } from './flip-tile-transition';
import { applyInscribe, applySweep, sweepTargetPair } from './trait-charge-rules';
import { TILE_TRAIT_COPY } from './tile-trait-rules';
import { type FindableKind, type RunState } from './contracts';
import {
    gameplayCommandSchema,
    getGameplayContentDefinition,
    type GameplayCommand,
    type GameplayContentDefinition,
    type GameplayEvent,
    type GameplayFacts,
    type GameplaySource
} from './gameplay-core-contracts';
import { getBoardTurnAnnouncementFacts } from './board-turn-event-facts';
import { finishMemorizePhase } from './memorize-phase-rules';
import { MEMORIZE_SKIP_FEEDBACK_COPY } from './memorize-skip-reward-rules';
import { disableDebugPeek, enableDebugPeek, pauseRun, resumeRun } from './run-timer-rules';
import {
    getRunInventoryItemQuantity,
    useRunInventoryItem
} from './run-inventory';
import {
    applyGameplayDefinitionTransition,
    makeGameplayEventWriter as makeEventWriter,
} from './gameplay-effect-transition';
import { runNonNegativeInteger } from './run-number-guards';
import { runStringArray } from './run-array-guards';
import { normalizeSessionStats } from './session-stats-rules';
import { tilesArePairMatch } from './scoring-rules';
import {
    GAMEPLAY_FEEDBACK_CRITICAL_FIELDS,
    getGameplayFeedbackCriticalSnapshot
} from './gameplay-feedback-facts';
import { WILD_PAIR_KEY } from './tile-identity';
import { isBoardComplete } from './board-inspection';
import { getSafeBoardColumns } from './board-grid-dimensions';
import {
    canGreetFloorCurio,
    floorCurioGreetingReply,
    greetFloorCurio,
    runFloorCurioGreeting
} from './floor-curio-greeting-rules';
import { advanceToNextLevel } from './next-floor-transition-rules';
import {
    createResolveBoardTurnTransition,
    type BoardTurnExecutionContext,
    type BoardTurnFindableRewardResult,
    type BoardTurnWildMatchResult
} from './board-turn-transition';
import { finalizeLevel } from './floor-clear-transition';

export interface GameplayCommandResult {
    run: RunState;
    command: GameplayCommand | null;
    events: GameplayEvent[];
    accepted: boolean;
}

export interface GameplayReplayResult {
    run: RunState;
    events: GameplayEvent[];
    acceptedCommandIds: string[];
    rejectedCommandIds: string[];
}

const SYSTEM_SOURCE: GameplaySource = { kind: 'system', id: 'gameplay-core' };
const PEEK_SOURCE: GameplaySource = { kind: 'power', id: 'peek' };
const BOMB_SOURCE: GameplaySource = { kind: 'power', id: 'bomb' };
const SWEEP_SOURCE: GameplaySource = { kind: 'power', id: 'sweep' };
const INSCRIBE_SOURCE: GameplaySource = { kind: 'power', id: 'inscribe' };
const CRUCIBLE_SOURCE: GameplaySource = { kind: 'power', id: CRUCIBLE_SOURCE_ID };
const STORM_GLASS_SOURCE: GameplaySource = { kind: 'power', id: STORM_GLASS_SOURCE_ID };
const STILL_BELL_SOURCE: GameplaySource = { kind: 'power', id: STILL_BELL_SOURCE_ID };
const MISERS_PURSE_SOURCE: GameplaySource = { kind: 'power', id: MISERS_PURSE_SOURCE_ID };
const PIN_SOURCE: GameplaySource = { kind: 'power', id: 'pin' };
const GAMBIT_SOURCE: GameplaySource = { kind: 'power', id: 'gambit' };
const SHUFFLE_SOURCE: GameplaySource = { kind: 'power', id: 'shuffle' };
const REGION_SHUFFLE_SOURCE: GameplaySource = { kind: 'power', id: 'region_shuffle' };
const TILE_SWAP_SOURCE: GameplaySource = { kind: 'power', id: 'tile_swap' };
const FLASH_PAIR_SOURCE: GameplaySource = { kind: 'power', id: 'flash_pair' };
const UNDO_RESOLVE_SOURCE: GameplaySource = { kind: 'power', id: 'undo_resolve' };
const CURIO_GREET_SOURCE: GameplaySource = { kind: 'system', id: 'floor_curio' };
const TILE_FLIP_SOURCE: GameplaySource = { kind: 'system', id: 'tile_flip' };
const MEMORIZE_SOURCE: GameplaySource = { kind: 'system', id: 'memorize' };
const RUN_TIMER_SOURCE: GameplaySource = { kind: 'system', id: 'run_timer' };
const FLOOR_ADVANCE_SOURCE: GameplaySource = { kind: 'system', id: 'floor_advance' };
const DEBUG_REVEAL_SOURCE: GameplaySource = { kind: 'system', id: 'debug_reveal' };
const WILD_JOKER_SOURCE: GameplaySource = { kind: 'system', id: 'wild_joker' };
const BOARD_TURN_SOURCE: GameplaySource = { kind: 'system', id: 'board_turn' };
const rejectedResult = (
    run: RunState,
    commandId: string,
    reason: string,
    command: GameplayCommand | null
): GameplayCommandResult => {
    const events: GameplayEvent[] = [];
    makeEventWriter(commandId, SYSTEM_SOURCE, events)({ type: 'command.rejected', reason });
    return { run, command, events, accepted: false };
};

const applyDefinition = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'effects.apply' }>,
    definition: GameplayContentDefinition,
    events: GameplayEvent[] = []
): GameplayCommandResult => {
    const transition = applyGameplayDefinitionTransition(
        run,
        command.commandId,
        definition,
        command.facts,
        events
    );
    return {
        run: transition.run,
        command,
        events: transition.events,
        accepted: transition.accepted
    };
};
/**
 * A tile, named for a player. The feedback line a command writes is shown on the HUD and read by
 * a screen reader, and a tile id like `3-1-A` is meaningless to both. A face-down tile is its
 * place on the grid, so a pin or a swap does not say what is under it; a tile the command has
 * just turned over is its symbol.
 */
const tilePlace = (run: RunState, tileId: string): string => {
    const board = run.board;
    const index = board?.tiles.findIndex((tile) => tile.id === tileId) ?? -1;
    if (!board || index < 0) {
        return tr.s('a tile');
    }
    const columns = getSafeBoardColumns(board);
    return tr`row ${Math.floor(index / columns) + 1}, column ${(index % columns) + 1}`;
};

const tileName = (run: RunState, tileId: string): string =>
    run.board?.tiles.find((tile) => tile.id === tileId)?.label ?? tr.s('a tile');

const chargesLeft = (count: number, noun: string): string =>
    count === 1 ? tr`1 ${noun} remains` : tr`${count} ${noun}s remain`;

const applyPinToggleCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.pin_toggle' }>
): GameplayCommandResult => {
    const nextRun = togglePinnedTile(run, command.targetTileId);
    if (nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('Pin toggle is not legal for the current run and target.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, PIN_SOURCE, events);
    const before = runStringArray(run.pinnedTileIds);
    const after = runStringArray(nextRun.pinnedTileIds);
    const pinned = after.includes(command.targetTileId);
    writeEvent({
        type: 'board.pin_changed',
        targetTileId: command.targetTileId,
        pinned,
        pinnedCountBefore: before.length,
        pinnedCountAfter: after.length,
        pinCapacity: maxPinnedTilesForRun(nextRun)
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.pin.toggled',
        message: tr`Tile at ${tilePlace(run, command.targetTileId)} ${pinned ? 'pinned' : 'unpinned'}; ${after.length}/${maxPinnedTilesForRun(nextRun)} pins active.`,
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyPeekCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.peek' }>
): GameplayCommandResult => {
    const nextRun = applyPeek(run, command.targetTileId);
    if (nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('Peek is not legal for the current run and target.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, PEEK_SOURCE, events);
    const before = runNonNegativeInteger(run.peekCharges);
    const after = runNonNegativeInteger(nextRun.peekCharges);
    writeEvent({
        type: 'inventory.changed',
        itemId: 'peek_charge',
        operation: 'consume',
        requested: 1,
        applied: after - before,
        before,
        after
    });
    writeEvent({
        type: 'board.peeked',
        targetTileId: command.targetTileId,
        peekChargesBefore: before,
        peekChargesAfter: after,
        recallFocusBefore: runNonNegativeInteger(run.recallFocus),
        recallFocusAfter: runNonNegativeInteger(nextRun.recallFocus)
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.peek.used',
        message: tr`Peek revealed ${tileName(run, command.targetTileId)} at ${tilePlace(run, command.targetTileId)}; ${chargesLeft(after, 'charge')}.`,
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyBombCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.bomb' }>
): GameplayCommandResult => {
    const nextRun = applyBomb(run, command.targetTileId);
    if (nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('A bomb needs one card face up whose pair is not the last on the floor.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, BOMB_SOURCE, events);
    const before = runNonNegativeInteger(run.bombCharges);
    const after = runNonNegativeInteger(nextRun.bombCharges);
    const pairKey = run.board?.tiles.find((tile) => tile.id === command.targetTileId)?.pairKey ?? 'unknown';
    writeEvent({
        type: 'board.bombed',
        targetTileId: command.targetTileId,
        pairKey,
        bombChargesBefore: before,
        bombChargesAfter: after
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.bomb.used',
        message: tr`Bomb took that card and its twin off the board; ${chargesLeft(after, 'bomb')}.`,
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

/** A Sweep (`trait-charge-rules.ts`, rules 115): one face-down pair of the named trait leaves the board. */
const applySweepCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.sweep' }>
): GameplayCommandResult => {
    const pairKey = sweepTargetPair(run, command.trait);
    const nextRun = applySweep(run, command.trait);
    if (nextRun === run || !pairKey) {
        return rejectedResult(run, command.commandId, tr.s('A sweep needs nothing face up and a face-down pair of that trait that is not the last on the floor.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, SWEEP_SOURCE, events);
    const after = runNonNegativeInteger(nextRun.sweepCharges);
    writeEvent({
        type: 'board.swept',
        trait: command.trait,
        pairKey,
        tileIds: (run.board?.tiles ?? []).filter((tile) => tile.pairKey === pairKey).map((tile) => tile.id),
        sweepChargesBefore: runNonNegativeInteger(run.sweepCharges),
        sweepChargesAfter: after
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.sweep.used',
        message: tr`Sweep took a ${TILE_TRAIT_COPY[command.trait].label} pair off the board; ${chargesLeft(after, 'sweep')}.`,
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

/** An Inscription (rules 115): a trait written onto a face-down pair both of whose cards the player has turned this floor. */
const applyInscribeCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.inscribe' }>
): GameplayCommandResult => {
    const nextRun = applyInscribe(run, command.targetTileId, command.trait);
    if (nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('An inscription needs nothing face up and a face-down pair with no trait whose two cards you have turned this floor.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, INSCRIBE_SOURCE, events);
    const after = runNonNegativeInteger(nextRun.inscribeCharges);
    writeEvent({
        type: 'board.inscribed',
        targetTileId: command.targetTileId,
        pairKey: run.board?.tiles.find((tile) => tile.id === command.targetTileId)?.pairKey ?? 'unknown',
        trait: command.trait,
        inscribeChargesBefore: runNonNegativeInteger(run.inscribeCharges),
        inscribeChargesAfter: after
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.inscribe.used',
        message: tr`That pair now carries ${TILE_TRAIT_COPY[command.trait].label}; ${chargesLeft(after, 'inscription')}.`,
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyTakeRelicCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'run.take_relic' }>
): GameplayCommandResult => {
    const nextRun = takeMisersPurse(run, command.replaceRelicId);
    if (!nextRun) {
        return rejectedResult(run, command.commandId, tr.s("There is no Miser's Purse on offer, or no relic named to make room for it."), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, MISERS_PURSE_SOURCE, events);
    const before = purseMissesLeft(run) ?? 0;
    const after = purseMissesLeft(nextRun) ?? 0;
    writeEvent({ type: 'run.relic_taken', relicId: 'misers_purse', missesBefore: before, missesAfter: after });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.misers_purse.taken',
        message: tr`You took up the Miser's Purse: clears pay double gold, and the bank holds ${purseBankCap(nextRun)}${after < before ? tr`; ${before - after} miss went to make room` : ''}.`,
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyStillBellCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.still_bell' }>
): GameplayCommandResult => {
    const result = applyStillBell(run);
    if (!result) {
        return rejectedResult(run, command.commandId, tr.s('A still bell needs a realm floor in play, nothing face up, and a card the realm is holding.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, STILL_BELL_SOURCE, events);
    const after = runNonNegativeInteger(result.run.stillBellCharges);
    writeEvent({
        type: 'realm.stilled',
        realmId: runRealmId(run) ?? 'none',
        freedTileIds: [...result.freedTileIds],
        answerKind: result.answer?.kind ?? null,
        answerTileIds: [...(result.answer?.tileIds ?? [])],
        stillBellChargesBefore: runNonNegativeInteger(run.stillBellCharges),
        stillBellChargesAfter: after
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.still_bell.used',
        message: stillBellFeedbackLine(result.freedTileIds.length, result.answer?.kind ?? null, after),
        tone: 'information'
    });
    return { run: result.run, command, events, accepted: true };
};

const applyStormGlassCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.storm_glass' }>
): GameplayCommandResult => {
    const result = applyStormGlass(run);
    if (!result) {
        return rejectedResult(run, command.commandId, tr.s('A storm glass needs a realm floor in play with nothing face up.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, STORM_GLASS_SOURCE, events);
    const after = runNonNegativeInteger(result.run.stormGlassCharges);
    writeEvent({
        type: 'realm.weather_called',
        realmId: runRealmId(run) ?? 'none',
        weatherKind: result.event.kind,
        touchedTileIds: [...result.event.tileIds],
        litTileIds: [...result.litTileIds],
        stormGlassChargesBefore: runNonNegativeInteger(run.stormGlassCharges),
        stormGlassChargesAfter: after
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.storm_glass.used',
        message: stormGlassFeedbackLine(result.event.kind, result.event.tileIds.length, result.litTileIds.length, after),
        tone: 'information'
    });
    return { run: result.run, command, events, accepted: true };
};

const applyCrucibleCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.crucible' }>
): GameplayCommandResult => {
    const result = applyCrucible(run, command.targetTileId);
    if (!result) {
        return rejectedResult(run, command.commandId, tr.s('A crucible needs one card face up whose pair is not the last on the floor.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, CRUCIBLE_SOURCE, events);
    const after = runNonNegativeInteger(result.run.crucibleCharges);
    writeEvent({
        type: 'board.transmuted',
        targetTileId: command.targetTileId,
        meltedTileIds: [...result.meltedTileIds],
        recastTileIds: [...result.recastTileIds],
        fromSuit: result.fromSuit,
        toSuit: result.toSuit,
        crucibleChargesBefore: runNonNegativeInteger(run.crucibleCharges),
        crucibleChargesAfter: after
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.crucible.used',
        message: crucibleFeedbackLine(result.fromSuit, result.toSuit, result.recastTileIds.length / 2, after),
        tone: 'information'
    });
    return { run: result.run, command, events, accepted: true };
};

const applyGambitCommitCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.gambit_commit' }>
): GameplayCommandResult => {
    const flippedTileIds = run.board?.flippedTileIds;
    const target = run.board?.tiles.find((tile) => tile.id === command.targetTileId);
    if (
        run.status !== 'resolving' ||
        !run.gambitAvailableThisFloor ||
        run.gambitThirdFlipUsed ||
        !Array.isArray(flippedTileIds) ||
        flippedTileIds.length !== 2 ||
        flippedTileIds.some((tileId) => typeof tileId !== 'string') ||
        !target ||
        target.state !== 'hidden' ||
        flippedTileIds.includes(command.targetTileId)
    ) {
        return rejectedResult(run, command.commandId, tr.s('Gambit cannot commit this third tile.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, GAMBIT_SOURCE, events);
    const committedTileIds: [string, string, string] = [
        flippedTileIds[0]!,
        flippedTileIds[1]!,
        command.targetTileId
    ];
    writeEvent({
        type: 'board.gambit_commit.requested',
        targetTileId: command.targetTileId,
        committedTileIds
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.gambit.committed',
        message: tr`Gambit committed the tile at ${tilePlace(run, command.targetTileId)} as a three-tile rescue.`,
        tone: 'warning'
    });
    return { run, command, events, accepted: true };
};

const applyShuffleCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.shuffle' }>
): GameplayCommandResult => {
    const nextRun = applyShuffle(run);
    if (nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('Full-board shuffle is not legal for the current run.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, SHUFFLE_SOURCE, events);
    const beforeCharges = runNonNegativeInteger(run.shuffleCharges);
    const afterCharges = runNonNegativeInteger(nextRun.shuffleCharges);
    writeEvent({
        type: 'inventory.changed',
        itemId: 'shuffle_charge',
        operation: 'consume',
        requested: 1,
        applied: afterCharges - beforeCharges,
        before: beforeCharges,
        after: afterCharges
    });
    writeEvent({
        type: 'board.shuffled',
        affectedTileIds: (run.board?.tiles ?? [])
            .filter((tile) => tile.state === 'hidden')
            .map((tile) => tile.id),
        shuffleNonceBefore: runNonNegativeInteger(run.shuffleNonce),
        shuffleNonceAfter: runNonNegativeInteger(nextRun.shuffleNonce)
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.shuffle.used',
        message: tr`Full-board shuffle committed; ${chargesLeft(afterCharges, 'charge')}.`,
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyRegionShuffleCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.region_shuffle' }>
): GameplayCommandResult => {
    const nextRun = applyRegionShuffle(run, command.rowIndex);
    if (nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('Row shuffle is not legal for the current run and row.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, REGION_SHUFFLE_SOURCE, events);
    const beforeCharges = runNonNegativeInteger(run.regionShuffleCharges);
    const afterCharges = runNonNegativeInteger(nextRun.regionShuffleCharges);
    const columns = runNonNegativeInteger(run.board?.columns);
    writeEvent({
        type: 'inventory.changed',
        itemId: 'region_shuffle_charge',
        operation: 'consume',
        requested: 1,
        applied: afterCharges - beforeCharges,
        before: beforeCharges,
        after: afterCharges
    });
    writeEvent({
        type: 'board.region_shuffled',
        rowIndex: command.rowIndex,
        affectedTileIds: (run.board?.tiles ?? [])
            .filter((tile, index) => tile.state === 'hidden' && columns > 0 && Math.floor(index / columns) === command.rowIndex)
            .map((tile) => tile.id),
        shuffleNonceBefore: runNonNegativeInteger(run.shuffleNonce),
        shuffleNonceAfter: runNonNegativeInteger(nextRun.shuffleNonce)
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.region_shuffle.used',
        message: tr`Row ${command.rowIndex + 1} shuffled; ${chargesLeft(afterCharges, tr.s('row/swap charge'))}.`,
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyTileSwapCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.tile_swap' }>
): GameplayCommandResult => {
    const nextRun = applyTileSwap(run, command.firstTileId, command.secondTileId);
    if (nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('Tile swap is not legal for the current run and targets.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, TILE_SWAP_SOURCE, events);
    const beforeCharges = runNonNegativeInteger(run.regionShuffleCharges);
    const afterCharges = runNonNegativeInteger(nextRun.regionShuffleCharges);
    writeEvent({
        type: 'inventory.changed',
        itemId: 'region_shuffle_charge',
        operation: 'consume',
        requested: 1,
        applied: afterCharges - beforeCharges,
        before: beforeCharges,
        after: afterCharges
    });
    writeEvent({
        type: 'board.tiles_swapped',
        firstTileId: command.firstTileId,
        secondTileId: command.secondTileId,
        shuffleNonceBefore: runNonNegativeInteger(run.shuffleNonce),
        shuffleNonceAfter: runNonNegativeInteger(nextRun.shuffleNonce)
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.tile_swap.used',
        message: tr`Tile at ${tilePlace(run, command.firstTileId)} swapped with tile at ${tilePlace(run, command.secondTileId)}; ${chargesLeft(afterCharges, tr.s('row/swap charge'))}.`,
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyFlashPairCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.flash_pair' }>
): GameplayCommandResult => {
    const nextRun = applyFlashPair(run);
    if (nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('Flash Pair is not legal for the current run.'), command);
    }
    const revealedTileIds = runStringArray(nextRun.flashPairRevealedTileIds);
    if (revealedTileIds.length !== 2) {
        return rejectedResult(run, command.commandId, tr.s('Flash Pair did not reveal exactly one pair.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, FLASH_PAIR_SOURCE, events);
    const beforeCharges = runNonNegativeInteger(run.flashPairCharges);
    const afterCharges = runNonNegativeInteger(nextRun.flashPairCharges);
    writeEvent({
        type: 'inventory.changed',
        itemId: 'flash_pair_charge',
        operation: 'consume',
        requested: 1,
        applied: afterCharges - beforeCharges,
        before: beforeCharges,
        after: afterCharges
    });
    writeEvent({
        type: 'board.flash_pair_revealed',
        revealedTileIds: [revealedTileIds[0]!, revealedTileIds[1]!],
        flashChargesBefore: beforeCharges,
        flashChargesAfter: afterCharges,
        shuffleNonceBefore: runNonNegativeInteger(run.shuffleNonce),
        shuffleNonceAfter: runNonNegativeInteger(nextRun.shuffleNonce)
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.flash_pair.used',
        message: tr`Flash Pair revealed the ${tileName(run, revealedTileIds[0]!)} pair; ${chargesLeft(afterCharges, 'charge')}.`,
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyGreetCurioCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.curio_greet' }>
): GameplayCommandResult => {
    const greeting = canGreetFloorCurio(run) ? runFloorCurioGreeting(run) : null;
    const nextRun = greetFloorCurio(run);
    if (!greeting || nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('There is nobody on this floor to greet.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, CURIO_GREET_SOURCE, events);
    writeEvent({
        type: 'board.curio_greeted',
        curioId: greeting.curioId,
        peekChargesBefore: runNonNegativeInteger(run.peekCharges),
        peekChargesAfter: runNonNegativeInteger(nextRun.peekCharges),
        undoUsesBefore: runNonNegativeInteger(run.undoUsesThisFloor),
        undoUsesAfter: runNonNegativeInteger(nextRun.undoUsesThisFloor)
    });
    writeEvent({
        type: 'feedback.requested',
        cue: `curio.${greeting.curioId}.greeted`,
        message: floorCurioGreetingReply(greeting, run),
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyUndoResolveCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.undo_resolve' }>
): GameplayCommandResult => {
    const restoredTileIds = runStringArray(run.board?.flippedTileIds);
    const nextRun = cancelResolvingWithUndo(run);
    if (nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('Undo is not legal for the current resolving turn.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, UNDO_RESOLVE_SOURCE, events);
    const beforeUses = runNonNegativeInteger(run.undoUsesThisFloor);
    const afterUses = runNonNegativeInteger(nextRun.undoUsesThisFloor);
    writeEvent({
        type: 'inventory.changed',
        itemId: 'undo_charge',
        operation: 'consume',
        requested: 1,
        applied: afterUses - beforeUses,
        before: beforeUses,
        after: afterUses
    });
    writeEvent({
        type: 'board.resolve_undone',
        restoredTileIds,
        undoUsesBefore: beforeUses,
        undoUsesAfter: afterUses,
        recallFocusBefore: runNonNegativeInteger(run.recallFocus),
        recallFocusAfter: runNonNegativeInteger(nextRun.recallFocus)
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'power.undo_resolve.used',
        message: tr`Pending flip cancelled; ${chargesLeft(afterUses, tr.s('undo use'))} this floor.`,
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyFloorAdvanceCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'floor.advance' }>
): GameplayCommandResult => {
    if (run.status !== 'levelComplete' || !run.board) {
        return rejectedResult(run, command.commandId, tr.s('Floor advancement requires a cleared floor.'), command);
    }
    const fromFloor = run.board.level;
    const events: GameplayEvent[] = [];
    const nextRun = advanceToNextLevel(run);

    const nextBoard = nextRun.status === 'memorize' ? nextRun.board : null;
    const writeEvent = makeEventWriter(command.commandId, FLOOR_ADVANCE_SOURCE, events);
    writeEvent({
        type: 'floor.advanced',
        fromFloor,
        toFloor: fromFloor + 1,
        outcome: nextRun.status === 'gameOver' ? 'game_over' : 'memorize',
        nextFloorTag: nextBoard?.floorTag ?? null,
        nextFloorArchetypeId: nextBoard?.floorArchetypeId ?? null,
        nextFeaturedObjectiveId: nextBoard?.featuredObjectiveId ?? null,
        boardPairCount: nextBoard?.pairCount ?? 0,
        boardTileCount: nextBoard?.tiles.length ?? 0,
        memorizeRemainingMs: nextRun.status === 'memorize'
            ? nextRun.timerState?.memorizeRemainingMs ?? null
            : null,
    });
    writeEvent({
        type: 'feedback.requested',
        cue: nextRun.status === 'gameOver' ? 'floor.advance.defeated' : 'floor.advance.ready',
        message: nextRun.status === 'gameOver'
            ? tr.s('Score Parasite ended the run before the next floor could be prepared.')
            : tr`Floor ${fromFloor + 1} is ready to memorize (${nextBoard?.pairCount ?? 0} pairs).`,
        tone: nextRun.status === 'gameOver' ? 'warning' : 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const findableDefinitionId = (findableKind: FindableKind | null): string | null =>
    findableKind === 'score_glint' ? 'findable.score_glint' : null;

const resolveBoardTurnFindableReward = (
    run: RunState,
    findableKind: FindableKind | null,
    _legacyCommandId: string,
    execution?: BoardTurnExecutionContext
): BoardTurnFindableRewardResult => {
    const definitionId = findableDefinitionId(findableKind);
    if (!definitionId || !findableKind) {
        return {
            commands: [],
            events: [],
            scoreGain: 0,
            migrated: false
        };
    }
    if (!execution) {
        throw new Error('Core-owned board turn requires an outer execution context.');
    }
    const definition = getGameplayContentDefinition(definitionId);
    if (!definition) {
        throw new Error(`Missing board-turn findable definition: ${definitionId}`);
    }
    const eventStart = execution.events.length;
    const facts: GameplayFacts = {
        matchedTraits: [],
        adjacentTraits: [],
        matchedFindables: [findableKind],
        featuredObjectiveCompleted: false
    };
    const transition = applyGameplayDefinitionTransition(
        run,
        execution.commandId,
        definition,
        facts,
        execution.events
    );
    if (!transition.accepted) {
        throw new Error(`Board-turn findable definition rejected: ${definitionId}`);
    }
    const events = execution.events.slice(eventStart);
    return {
        commands: [],
        events,
        scoreGain: events.reduce(
            (sum, event) => sum + (event.type === 'score.requested' ? event.amount : 0),
            0
        ),
        migrated: true
    };
};

const consumeBoardTurnWildMatch = (
    run: RunState,
    wildTileId: string,
    pairedTileId: string,
    _legacyCommandId: string,
    execution?: BoardTurnExecutionContext
): BoardTurnWildMatchResult => {
    if (!execution) {
        throw new Error('Core-owned Wild match requires an outer execution context.');
    }
    const tokensBefore = getRunInventoryItemQuantity(run, 'wild_match_token');
    const consumed = useRunInventoryItem(run, 'wild_match_token');
    if (!consumed.applied) {
        throw new Error('Core-owned Wild match could not consume its validated token.');
    }
    const tokensAfter = getRunInventoryItemQuantity(consumed.run, 'wild_match_token');
    const eventStart = execution.events.length;
    const writeEvent = makeEventWriter(execution.commandId, WILD_JOKER_SOURCE, execution.events);
    writeEvent({
        type: 'inventory.changed',
        itemId: 'wild_match_token',
        operation: 'consume',
        requested: 1,
        applied: tokensAfter - tokensBefore,
        before: tokensBefore,
        after: tokensAfter
    });
    writeEvent({
        type: 'wild_match.consumed',
        wildTileId,
        pairedTileId,
        tokensBefore,
        tokensAfter
    });
    const pairedTile = run.board?.tiles.find((tile) => tile.id === pairedTileId);
    writeEvent({
        type: 'feedback.requested',
        cue: 'wild_joker.match_consumed',
        message: tr`Wild Joker bridged ${pairedTile?.label ?? tr.s('a pair')}; ${plural(tokensAfter, { one: '{0} wildcard token', other: '{0} wildcard tokens' })} remain.`,
        tone: 'reward'
    });
    return {
        run: consumed.run,
        commands: [],
        events: execution.events.slice(eventStart)
    };
};

const applyBoardTurnResolveCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.turn_resolve' }>
): GameplayCommandResult => {
    if (!run.board || run.status !== 'resolving') {
        return rejectedResult(run, command.commandId, tr.s('Board turn is not ready to resolve.'), command);
    }
    const flippedTileIds = Array.isArray(run.board.flippedTileIds)
        ? run.board.flippedTileIds.filter((tileId): tileId is string => typeof tileId === 'string')
        : [];
    if (flippedTileIds.length !== 2 && flippedTileIds.length !== 3) {
        return rejectedResult(run, command.commandId, tr.s('Board turn requires exactly two or three flipped tiles.'), command);
    }

    const events: GameplayEvent[] = [];
    const resolveTurn = createResolveBoardTurnTransition({
        finalizeLevel,
        resolveFindableMatchReward: resolveBoardTurnFindableReward,
        consumeWildMatch: consumeBoardTurnWildMatch
    });
    // Collected through the execution context: the transition returns only a RunState
    // and does not persist the tags, so this is the only way the resolved-turn event can
    // report which trait synergies actually fired.
    const traitInteractionTags: TileTraitInteractionTag[] = [];
    const nextRun = resolveTurn(run, command.encorePairKeys, {
        commandId: command.commandId,
        events,
        traitInteractionTags
    });
    if (nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('Board turn produced no transition.'), command);
    }

    const statsBefore = normalizeSessionStats(run.stats);
    const statsAfter = normalizeSessionStats(nextRun.stats);
    const isMatch = statsAfter.matchesFound > statsBefore.matchesFound;
    const matchedSourceTile = isMatch
        ? flippedTileIds
              .map((tileId) => nextRun.board?.tiles.find((tile) => tile.id === tileId))
              .find((tile) => tile?.state === 'matched' && tile.pairKey !== WILD_PAIR_KEY)
        : null;
    const outcome = flippedTileIds.length === 3
        ? isMatch ? 'gambit_match' : 'gambit_mismatch'
        : isMatch ? 'match' : 'mismatch';
    // Resolved once; the floater anchors below are read back off it.
    const resolved = { announcement: getBoardTurnAnnouncementFacts(run, nextRun) };
    const announcementFacts = resolved.announcement;
    const writeEvent = makeEventWriter(command.commandId, BOARD_TURN_SOURCE, events);
    writeEvent({
        type: 'board.turn_resolved',
        outcome,
        flippedTileIds,
        matchedPairKey: matchedSourceTile?.pairKey ?? null,
        boardComplete: nextRun.board ? isBoardComplete(nextRun.board) : false,
        statusBefore: run.status,
        statusAfter: nextRun.status,
        totalScoreBefore: statsBefore.totalScore,
        totalScoreAfter: statsAfter.totalScore,
        triesBefore: statsBefore.tries,
        triesAfter: statsAfter.tries,
        matchesBefore: statsBefore.matchesFound,
        matchesAfter: statsAfter.matchesFound,
        currentStreakAfter: statsAfter.currentStreak,
        comboMultiplierAfter: runComboMultiplier(nextRun),
        comboGoldPaid: Math.max(0, runNonNegativeInteger(nextRun.comboRungGold) - runNonNegativeInteger(run.comboRungGold)),
        findablesClaimedBefore: runNonNegativeInteger(run.findablesClaimedThisFloor),
        findablesClaimedAfter: runNonNegativeInteger(nextRun.findablesClaimedThisFloor),
        findablesTotalBefore: runNonNegativeInteger(run.findablesTotalThisFloor),
        findablesTotalAfter: runNonNegativeInteger(nextRun.findablesTotalThisFloor),
        // Read from the PRE-turn board: resolving a match consumes the findable and
        // clears findableKind on the resolved tile, so the post-turn tile always reported
        // null and pickup reward copy never appeared on the floater.
        matchedFindableKind:
            (matchedSourceTile
                ? run.board?.tiles.find((tile) => tile.id === matchedSourceTile.id)?.findableKind
                : null) ?? null,
        // Promoted onto the event itself, not just the announcement facts: the floater
        // anchors describe what happened, so consumers should not have to reach into
        // presentation facts for them.
        floaterTileIds: [...announcementFacts.anchorTileIds],
        announcement: announcementFacts,
        traitInteractionTags: [...traitInteractionTags]
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyWildMatchConsumeCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'wild_match.consume' }>
): GameplayCommandResult => {
    const wildTile = run.board?.tiles.find((tile) => tile.id === command.wildTileId);
    const pairedTile = run.board?.tiles.find((tile) => tile.id === command.pairedTileId);
    const tokensBefore = getRunInventoryItemQuantity(run, 'wild_match_token');
    if (
        !wildTile ||
        !pairedTile ||
        wildTile.id === pairedTile.id ||
        wildTile.pairKey !== WILD_PAIR_KEY ||
        wildTile.state !== 'flipped' ||
        pairedTile.state !== 'flipped' ||
        !tilesArePairMatch(wildTile, pairedTile) ||
        tokensBefore <= 0
    ) {
        return rejectedResult(run, command.commandId, tr.s('Wild match token cannot be consumed for these tiles.'), command);
    }
    const consumed = useRunInventoryItem(run, 'wild_match_token');
    if (!consumed.applied) {
        return rejectedResult(run, command.commandId, tr.s('Wild match token was unavailable.'), command);
    }
    const tokensAfter = getRunInventoryItemQuantity(consumed.run, 'wild_match_token');
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, WILD_JOKER_SOURCE, events);
    writeEvent({
        type: 'inventory.changed',
        itemId: 'wild_match_token',
        operation: 'consume',
        requested: 1,
        applied: tokensAfter - tokensBefore,
        before: tokensBefore,
        after: tokensAfter
    });
    writeEvent({
        type: 'wild_match.consumed',
        wildTileId: wildTile.id,
        pairedTileId: pairedTile.id,
        tokensBefore,
        tokensAfter
    });
    writeEvent({
        type: 'feedback.requested',
        cue: 'wild_joker.match_consumed',
        message: tr`Wild Joker bridged ${pairedTile.label}; ${plural(tokensAfter, { one: '{0} wildcard token', other: '{0} wildcard tokens' })} remain.`,
        tone: 'reward'
    });
    return { run: consumed.run, command, events, accepted: true };
};

const applyTileFlipCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'board.tile_flip' }>
): GameplayCommandResult => {
    // Built locally from the core's own finalizeLevel, matching how board.turn_resolve
    // wires its transition, so gameplay-core never has to import the game.ts barrel.
    const flipTileThroughCore = createFlipTileTransition({ finalizeLevel });
    const nextRun = flipTileThroughCore(run, command.targetTileId);
    if (nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('Tile flip is not legal for the current run.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeFlipEvent = makeEventWriter(command.commandId, TILE_FLIP_SOURCE, events);
    writeFlipEvent({
        type: 'board.tile_flipped',
        tileId: command.targetTileId,
        outcome: 'flipped',
        flippedCountAfter: runStringArray(nextRun.board?.flippedTileIds).length,
        statusAfter: nextRun.status
    });
    // A flip can move score, lives, guard tokens or objective progress - revealing a
    // findable, completing an objective - and any accepted command
    // that moves a feedback-critical field owes the player typed presentation, or
    // inspectGameplayFeedbackCompleteness rejects it. Emit exactly when something
    // changed rather than on every flip, so ordinary face-ups stay quiet.
    const criticalBefore = getGameplayFeedbackCriticalSnapshot(run);
    const criticalAfter = getGameplayFeedbackCriticalSnapshot(nextRun);
    const changedCriticalField = GAMEPLAY_FEEDBACK_CRITICAL_FIELDS.some(
        (field) => JSON.stringify(criticalBefore[field]) !== JSON.stringify(criticalAfter[field])
    );
    if (changedCriticalField) {
        writeFlipEvent({
            type: 'feedback.requested',
            cue: 'board.tile.flipped',
            message: tr.s('Tile revealed.'),
            tone: 'information'
        });
    }
    return { run: nextRun, command, events, accepted: true };
};

const applyMemorizeCompleteCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'phase.memorize_complete' }>
): GameplayCommandResult => {
    if (run.status !== 'memorize') {
        return rejectedResult(run, command.commandId, tr.s('Run is not in the memorize phase.'), command);
    }
    const finished = finishMemorizePhase(run);
    if (finished === run) {
        return rejectedResult(run, command.commandId, tr.s('Memorize phase could not be completed.'), command);
    }
    /*
     * The study period paid for itself. A player who ended it early handed back clock they had
     * already read, and the momentum that buys is banked here rather than by the caller, so that
     * replaying the journal rebuilds the same run - by then the timer that measured it is gone.
     */
    const skipMomentum = runNonNegativeInteger(command.skipMomentum);
    const nextRun: RunState =
        skipMomentum > 0
            ? {
                  ...finished,
                  skipMomentumThisChain:
                      runNonNegativeInteger(finished.skipMomentumThisChain) + skipMomentum
              }
            : finished;
    const events: GameplayEvent[] = [];
    const writeMemorizeEvent = makeEventWriter(command.commandId, MEMORIZE_SOURCE, events);
    writeMemorizeEvent({ type: 'phase.memorize_completed', statusAfter: nextRun.status });
    writeMemorizeEvent({
        type: 'feedback.requested',
        cue: 'phase.memorize.completed',
        message:
            skipMomentum > 0
                ? `${MEMORIZE_SKIP_FEEDBACK_COPY.started} ${MEMORIZE_SKIP_FEEDBACK_COPY.banked(skipMomentum)}`
                : MEMORIZE_SKIP_FEEDBACK_COPY.elapsed,
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyPauseCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'run.pause' }>
): GameplayCommandResult => {
    const paused = pauseRun(run);
    if (paused === run) {
        return rejectedResult(run, command.commandId, tr.s('Run cannot be paused from its current status.'), command);
    }
    // The snapshot carries the timer values the caller actually measured at
    // command.pausedAtMs. pauseRun only freezes the status, so without applying the
    // snapshot the run would resume from stale remaining times.
    const nextRun: RunState = {
        ...paused,
        timerState: {
            ...paused.timerState,
            memorizeRemainingMs: command.timerSnapshot.memorizeRemainingMs,
            resolveRemainingMs: command.timerSnapshot.resolveRemainingMs,
            debugRevealRemainingMs: command.timerSnapshot.debugRevealRemainingMs
        }
    };
    const events: GameplayEvent[] = [];
    const writeEvent = makeEventWriter(command.commandId, RUN_TIMER_SOURCE, events);
    writeEvent({ type: 'run.paused', statusBefore: run.status, timerSnapshot: command.timerSnapshot });
    writeEvent({
        type: 'feedback.requested',
        cue: 'run.paused',
        /*
         * "Nothing moves" rather than "Timers are frozen": the run clock left at Gen 178, so the
         * plural named one thing a player can actually meet (the memorize window) plus a dev-only
         * reveal. This says what pausing does without naming an internal that has already changed
         * once and can change again.
         */
        message: tr.s('Run paused. Nothing moves until you resume.'),
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyResumeCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'run.resume' }>
): GameplayCommandResult => {
    const nextRun = resumeRun(run);
    if (nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('Run cannot be resumed from its current status.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeResumeEvent = makeEventWriter(command.commandId, RUN_TIMER_SOURCE, events);
    writeResumeEvent({
        type: 'run.resumed',
        statusAfter: nextRun.status,
        outcome: nextRun.status === 'gameOver' ? 'game_over' : 'resumed'
    });
    writeResumeEvent({
        type: 'feedback.requested',
        cue: 'run.resumed',
        message: tr.s('Run resumed.'),
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyDebugRevealActivateCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'debug.reveal_activate' }>
): GameplayCommandResult => {
    const nextRun = enableDebugPeek(run, command.disableAchievementsOnDebug);
    if (nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('Debug reveal is already active.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeActivateEvent = makeEventWriter(command.commandId, DEBUG_REVEAL_SOURCE, events);
    writeActivateEvent({
        type: 'debug.reveal_activated',
        outcome: 'activated',
        disableAchievementsOnDebug: command.disableAchievementsOnDebug
    });
    writeActivateEvent({
        type: 'feedback.requested',
        cue: 'debug.reveal.activated',
        message: tr.s('Debug reveal active.'),
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

const applyDebugRevealDeactivateCommand = (
    run: RunState,
    command: Extract<GameplayCommand, { type: 'debug.reveal_deactivate' }>
): GameplayCommandResult => {
    const nextRun = disableDebugPeek(run);
    if (nextRun === run) {
        return rejectedResult(run, command.commandId, tr.s('Debug reveal is not active.'), command);
    }
    const events: GameplayEvent[] = [];
    const writeDeactivateEvent = makeEventWriter(command.commandId, DEBUG_REVEAL_SOURCE, events);
    writeDeactivateEvent({ type: 'debug.reveal_deactivated', reason: command.reason });
    writeDeactivateEvent({
        type: 'feedback.requested',
        cue: `debug.reveal.${command.reason}`,
        message: tr.s('Debug reveal ended.'),
        tone: 'information'
    });
    return { run: nextRun, command, events, accepted: true };
};

export const reduceGameplayCommand = (run: RunState, input: unknown): GameplayCommandResult => {
    const parsed = gameplayCommandSchema.safeParse(input);
    if (!parsed.success) {
        return rejectedResult(run, 'invalid-command', tr.s('Command failed schema validation.'), null);
    }
    const command = parsed.data;
    if (command.type === 'board.final_pair_reveal') {
        const next = revealFinalPair(run);
        if (next === run) return rejectedResult(run, command.commandId, tr.s('No final pair is ready.'), command);
        const events: GameplayEvent[] = [];
        const writeEvent = makeEventWriter(command.commandId, { kind: 'system', id: 'final_pair' }, events);
        let flippedCount = run.board!.tiles.filter(tile => tile.state === 'flipped').length;
        for (const tileId of next.board!.flippedTileIds) {
            if (run.board!.tiles.find(tile => tile.id === tileId)?.state !== 'hidden') continue;
            writeEvent({ type: 'board.tile_flipped', tileId, outcome: 'flipped', flippedCountAfter: ++flippedCount, statusAfter: next.status });
        }
        return { run: next, command, events, accepted: true };
    }
    if (command.type === 'board.reflow') {
        const next = reflowRunBoard(run, command.columns);
        if (next === run) return rejectedResult(run, command.commandId, tr.s('The board cannot change shape now or already has this shape.'), command);
        const events: GameplayEvent[] = [];
        const writeEvent = makeEventWriter(command.commandId, { kind: 'system', id: 'board_layout' }, events);
        writeEvent({ type: 'board.reflowed', columns: next.board!.columns, rows: next.board!.rows });
        return { run: next, command, events, accepted: true };
    }
    if (command.type === 'board.meteor') {
        const next = callMeteor(run, command.targetTileId);
        if (next === run) return rejectedResult(run, command.commandId, tr.s('A meteor needs a stored charge and a living target during play.'), command);
        const events: GameplayEvent[] = [];
        const writeEvent = makeEventWriter(command.commandId, { kind: 'power', id: 'meteor' }, events);
        writeEvent({ type: 'feedback.requested', cue: 'power.meteor.used', tone: 'information',
            message: tr`Meteor cleared ${next.board?.meteorImpact?.cards ?? 0} cards; ${chargesLeft(meteorCharges(next), 'meteor')}.` });
        return { run: next, command, events, accepted: true };
    }
    if (command.type === 'board.peek') {
        return applyPeekCommand(run, command);
    }
    if (command.type === 'run.take_relic') {
        return applyTakeRelicCommand(run, command);
    }
    if (command.type === 'board.still_bell') {
        return applyStillBellCommand(run, command);
    }
    if (command.type === 'board.storm_glass') {
        return applyStormGlassCommand(run, command);
    }
    if (command.type === 'board.crucible') {
        return applyCrucibleCommand(run, command);
    }
    if (command.type === 'board.bomb') {
        return applyBombCommand(run, command);
    }
    if (command.type === 'board.sweep') {
        return applySweepCommand(run, command);
    }
    if (command.type === 'board.inscribe') {
        return applyInscribeCommand(run, command);
    }
    if (command.type === 'board.pin_toggle') {
        return applyPinToggleCommand(run, command);
    }
    if (command.type === 'board.gambit_commit') {
        return applyGambitCommitCommand(run, command);
    }
    if (command.type === 'board.shuffle') {
        return applyShuffleCommand(run, command);
    }
    if (command.type === 'board.region_shuffle') {
        return applyRegionShuffleCommand(run, command);
    }
    if (command.type === 'board.tile_swap') {
        return applyTileSwapCommand(run, command);
    }
    if (command.type === 'board.flash_pair') {
        return applyFlashPairCommand(run, command);
    }
    if (command.type === 'board.undo_resolve') {
        return applyUndoResolveCommand(run, command);
    }
    if (command.type === 'board.curio_greet') {
        return applyGreetCurioCommand(run, command);
    }
    if (command.type === 'floor.advance') {
        return applyFloorAdvanceCommand(run, command);
    }
    if (command.type === 'board.turn_resolve') {
        return applyBoardTurnResolveCommand(run, command);
    }
    if (command.type === 'board.tile_flip') {
        return applyTileFlipCommand(run, command);
    }
    if (command.type === 'phase.memorize_complete') {
        return applyMemorizeCompleteCommand(run, command);
    }
    if (command.type === 'run.pause') {
        return applyPauseCommand(run, command);
    }
    if (command.type === 'run.resume') {
        return applyResumeCommand(run, command);
    }
    if (command.type === 'debug.reveal_activate') {
        return applyDebugRevealActivateCommand(run, command);
    }
    if (command.type === 'debug.reveal_deactivate') {
        return applyDebugRevealDeactivateCommand(run, command);
    }
    if (command.type === 'wild_match.consume') {
        return applyWildMatchConsumeCommand(run, command);
    }
    const definition = getGameplayContentDefinition(command.definitionId);
    if (!definition) {
        return rejectedResult(run, command.commandId, tr`Unknown gameplay definition ${command.definitionId}.`, command);
    }
    if (definition.version !== command.definitionVersion) {
        return rejectedResult(
            run,
            command.commandId,
            tr`Definition version mismatch for ${definition.id}: command ${command.definitionVersion}, current ${definition.version}.`,
            command
        );
    }
    return applyDefinition(run, command, definition);
};

export const replayGameplayCommands = (initialRun: RunState, inputs: readonly unknown[]): GameplayReplayResult => {
    let run = initialRun;
    const events: GameplayEvent[] = [];
    const acceptedCommandIds: string[] = [];
    const rejectedCommandIds: string[] = [];
    for (const input of inputs) {
        const result = reduceGameplayCommand(run, input);
        run = result.run;
        events.push(...result.events);
        const commandId = result.command?.commandId ?? result.events[0]?.commandId ?? 'invalid-command';
        (result.accepted ? acceptedCommandIds : rejectedCommandIds).push(commandId);
    }
    return { run, events, acceptedCommandIds, rejectedCommandIds };
};
