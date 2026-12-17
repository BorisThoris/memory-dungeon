import { tr } from '../../shared/i18n';
import { depthRung } from '../../shared/depth-rules';
import { LEARNED_RULE_COPY } from '../copy/learnedRuleCopy';
import { holdBeat, holdReleasePulseTier } from '../copy/holdBeat';
import { carveSwipeDirection } from '../input/carveSwipe';
import { DREAD_BOUGHT_COPY } from '../copy/dreadBoughtCopy';
import { GATE_OMEN_COPY, MATCH_RULE_COPY, FLURRY_COPY, VERB_ARRIVAL_COPY } from '../copy/verbArrivalCopy';
import { pendingTripleKey } from '../../shared/match-rule-rules';
import { canFlurryGrab } from '../../shared/flurry-rules';
import { chalkMarkedTileIds } from '../../shared/relic-pool-board';
import { SNOWBALL_RELICS_FROM } from '../../shared/snowball-relic-rules';
import { isStoreStopFloor } from '../../shared/run-store-rules';
import StoreVault from './StoreVault';
import PlaytestFloorQuestion from './PlaytestFloorQuestion';
import PlaytestPredictionCards from './PlaytestPredictionCards';
import { playtestFloorAnswersOf, playtestModeOn, playtestPredictionsOf } from '../store/playtestState';
import { shouldAskFloorQuestion, type PlaytestFloorAnswer } from '../../shared/playtest-answers';
import { gateOmensToldOn } from '../../shared/run-signature-rules';
import { verbArrivingOn } from '../../shared/verb-staircase-rules';
import { spiralHolds } from '../../shared/spiral-rules';
import { canReprise, repriseTurnsFor, isRepriseUnlocked } from '../../shared/reprise-rules';
import { REPRISE_TOOL_COPY } from '../copy/repriseToolCopy';
import { CARTOGRAPHER_RULES_FROM, cartographerTurnEvery, isCartographerFloor } from '../../shared/cartographer-rules';
import { KEEPER_RULES_FROM, isKeeperFloor, keeperSwapEvery } from '../../shared/keeper-rules';
import type { CarveDirection, TileTraitKind } from '../../shared/contracts';
import { INSCRIBE_TRAITS, inscribableTileIds, inscribeBlocked, sweepableTraits, sweepBlocked, SWEEP_TRAITS } from '../../shared/trait-charge-rules';
import { INSCRIBE_TOOL_COPY, SWEEP_TOOL_COPY } from '../copy/traitChargeToolCopy';
import { heldRelicIds, relicRank, relicSlotsFull, RELIC_SLOTS } from '../../shared/run-relic-rules';
import { RELIC_SLOT_COPY } from '../copy/relicSlotCopy';
import RealmTravel from './RealmTravel';
import { BOSS_DOOR_COPY, bossDoorRewardLine, bossRewardNote } from '../copy/bossRewardCopy';
import { runBlueprints } from '../../shared/boss-reward-rules';
import { WARDEN_FELL_PAIRS, awaitsWardenChoice, isWardenFloor, wardenRedealEvery, wardenTestHolds } from '../../shared/warden-rules';
import { WARDEN_CHOICE_COPY } from '../copy/runDialogCopy';
import { RUN_SHELL_LINE_COPY } from '../copy/runDialogCopy';
import { useResponsiveBoardLayout } from '../hooks/useResponsiveBoardLayout';
import { useFinalPairAutoMatch } from '../hooks/useFinalPairAutoMatch';
import { useItemEffectPublisher } from '../hooks/useItemEffectPublisher';
import { useAuthoredStings } from '../hooks/useAuthoredStings';
import { ItemDropPopup } from './ItemDropPopup';
import type { ItemDrop } from './itemDrops';
import { setScreenShakeIntensity } from './boardTrauma';
import { playerVisibleBoard } from '../../shared/player-visible-board';
import { describeHeldPair } from '../../shared/held-pair-rules';
import {
    MAX_PINNED_TILES,
    RECALL_FOCUS_MAX,
    type AchievementId,
    type LevelResult,
    type RealmId,
    type RunState
} from '../../shared/contracts';
import { computeFocusDimmedTileIds } from '../../shared/focusDimmedTileIds';
import { getFloorIdentityContract } from '../../shared/boss-encounters';
import { getPlayableOnboardingStep } from '../../shared/playable-onboarding';
import { useGameplayChromeClearance } from '../hooks/useGameplayChromeClearance';
import { runFilteredArray, runFilteredStringArray } from '../../shared/run-array-guards';
import { runNonNegativeInteger } from '../../shared/run-number-guards';
import {
    canPeekAtBoard,
    canRegionShuffle,
    canRegionShuffleRow,
    canShuffleBoard
} from '../../shared/board-powers';
import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
    ABANDON_DIALOG_COPY,
    PAUSE_DIALOG_COPY,
    PERFECT_MEMORY_COPY,
    RUN_SHELL_PAR_COPY,
    RUN_TOOL_REASONS,
    SHORTCUTS_COPY
} from '../copy/runDialogCopy';
import { parTurnsForRun, turnsTakenThisFloor } from '../../shared/floor-par';
import { missBankSoonestToGo, missesLeft } from '../../shared/miss-bank';
import { runGold } from '../../shared/run-store-rules';
import { bombSelectableTileIds, bombTargetTileId } from '../../shared/board-power-actions';
import { canAimMeteor, meteorCharges } from '../../shared/meteor-rules';
import { crucibleTargetTileId } from '../../shared/crucible-rules';
import { canBreakStormGlass } from '../../shared/storm-glass-rules';
import { canTakeMisersPurse } from '../../shared/misers-purse-rules';
import { canRingStillBell } from '../../shared/still-bell-rules';
import { missBankCap } from '../../shared/miss-bank';
import { relicDefinition } from '../../shared/run-relic-rules';
import { SKITTISH_FLOATER_REASON } from '../copy/skittishCardsBeat';
import { BOMB_TOOL_COPY } from '../copy/storeSheet';
import { CRUCIBLE_TOOL_COPY, curioItemHint, METEOR_TOOL_COPY, MISERS_PURSE_TOOL_COPY, STILL_BELL_TOOL_COPY, STORM_GLASS_TOOL_COPY } from '../copy/boardPowerCopy';
import {
    BOARD_SHUFFLE_COPY,
    FLASH_PAIR_COPY,
    PEEK_COPY,
    ROW_SHUFFLE_COPY,
    TILE_SWAP_COPY
} from '../copy/boardPowerCopy';
import { RUN_SHELL_TOOL_CATALOG, type RunShellToolId } from './runShellToolCatalog';
import { runPersistenceInBackground } from '../store/backgroundPersistence';
import { isNarrowShortLandscapeForMenuStack } from '../breakpoints';
import { deriveCameraViewportMode, latchPhoneWidthForMobileCamera } from '../../shared/cameraViewportMode';
import {
    descentActForLevel,
    getFeaturedObjectiveLabel,
    getFloorChapterIdentity,
    isActBossLevel,
    pickFloorScheduleEntry,
    usesEndlessFloorSchedule
} from '../../shared/floor-mutator-schedule';
import { GAMBIT_OPPORTUNITY_HINT_LINE, MISS_HELD_COPY } from '../copy/gameplayHints';
import { isMissHeldForPlayer } from '../../shared/scoring-rules';
import { useDistractionChannelTick } from '../hooks/useDistractionChannelTick';
import { useEffectiveReducedMotion } from '../hooks/useEffectiveReducedMotion';
import { useLatestRef } from '../hooks/useLatestRef';
import {
    useHudPoliteLiveAnnouncement
} from '../hooks/useHudPoliteLiveAnnouncement';
import { useViewportSize } from '../hooks/useViewportSize';
import { useCoarsePointer } from '../hooks/useCoarsePointer';
import { resolveGameShellProfile } from '../gameShellLayout';
import { resolveBoardFloaterAnchor, type BoardFloaterAnchor, type StageRelativeRect } from './boardFloaterPlacement';
import { GAMBIT_KEYBOARD_HELP_TIP } from '../copy/gameplayHints';
import { PASS_AND_PLAY_COPY } from '../copy/passAndPlay';
import { describePassAndPlayChainLost, isPassAndPlayRun } from '../../shared/pass-and-play-rules';
import { milestoneAfterClear } from '../../shared/milestone-rules';
import {
    chainMomentum,
    chainRungApproach,
    runChainMeter,
    runChainMomentumPairs,
    runLadderChain,
    runChainTier,
    type ChainTier
} from '../../shared/chain-tier-rules';
import { GAMEPAD_SHORTCUT_ROWS, gameplayShortcutRows, type ShortcutRow } from '../keyboard/gameplayShortcuts';
import { currentKeyBindings, useKeyBindings } from '../keyboard/keyBindingsLive';
import { keyMatchesAction } from '../../shared/key-bindings';
import { useGamepadConnected } from '../hooks/useGamepadNavigation';
import { useGamepadPrompts } from '../input/lastInputDevice';
import { GamepadGlyph, GamepadGlyphs } from './GamepadGlyph';
import { usePlatformTiltField } from '../platformTilt/usePlatformTiltField';
import { useAppStore } from '../store/useAppStore';
import { useSeenCardsStore } from '../store/seenCards';
import {
    getLatestBoardTurnResolvedEvent,
    type BoardTurnResolvedEvent
} from '../store/gameplayFeedbackAdapter';
import { projectGameplayFeedback } from '../store/gameplayFeedbackAdapter';
import { perfectMemoryStatus } from '../../shared/perfect-memory-status';
import { MemorizeSkipLayer } from './MemorizeSkipLayer';
import RunShell, { type RunShellTool } from './RunShell';
import { profileDeepestFloor } from '../../shared/profile-deepest-floor';
import { describeRunModeIdentity } from '../../shared/run-mode-identity';
import { DescentMap } from './DescentMap';
import { nextBossEmblem } from './nextBossEmblem';
import { RUN_SHELL_GLYPHS } from './runShellGlyphs';
import MainMenuBackground from './MainMenuBackground';
import FloorClearBeat, { FLOOR_CLEAR_BEAT_EXIT_MS } from './FloorClearBeat';
import OverlayModal, { OVERLAY_MODAL_EXIT_MS } from './OverlayModal';
import { Presence } from './Presence';
import { useGameScreenBoardVisualSettings } from './gameScreenStoreSelectors';
import TileBoard, { BOARD_CROWN_PLACED_EVENT, type TileBoardHandle } from './TileBoard';

const MemoTileBoard = memo(TileBoard);
import {
    playComboStageSfx,
    playItemDropSfx,
    playMismatchRecoveryCrescendoSfx,
    playPowerArmSfx,
    resumeAudioContext,
    sfxGainFromSettings
} from '../audio/gameSfx';
import { rumbleForBreak, rumbleForFeverArrival } from '../input/gamepadRumble';
import {
    playMenuOpenSfx,
    playUiBackSfx,
    resumeUiSfxContext,
    uiSfxGainFromSettings
} from '../audio/uiSfx';
import { GAMEPLAY_VISUAL_CSS_VARS } from './gameplayVisualConfig';
import { comboDepth, comboHeatLevels, comboHeatStageIndex, comboHeatThemeForRun, comboStageReached } from '../../shared/combo-heat-rules';
import { ScreenCalloutQueue } from './ScreenCalloutQueue';
import { deriveSceneMood, latestMissEvent, voidReturnKeyFor } from './sceneMood';
import { IceSheetOverlay } from './IceSheetOverlay';
import { deriveCashInCallouts, derivePurchaseCallouts, deriveRealmCallouts, deriveRepriseCallouts, deriveTurnCallouts, deriveZoneCallouts, type RealmCalloutSnapshot, type ScreenCallout } from './screenCallouts';
import { nextFloorRealmDoor, REALMS, runRealmId, runRealmSecondaryId, runRealmSeverity } from '../../shared/realm-rules';
import { dailyMusicCreditLine } from '../audio/dailyMusic';
import { BOSS_ROOM_BY_ACT, realmRoomPlateUrls } from './realmRoomArt';
import { REALM_AMBIENCE_STRENGTH, pulseRealmEvent, setRealmAmbience, setRealmSwayLean } from './realmAmbience';
import { REALM_SWAY_TIP, leadingSway, runRealmSway } from '../../shared/realm-sway-rules';
import { setRealmAmbientBed } from '../audio/realmAmbientBed';
import { RealmScreenOverlay } from './RealmScreenOverlay';
import { VOID_SPEW_COPY } from '../copy/voidSpewCopy';
import { COLOSSUS_COPY, colossusBeatLine, colossusCalloutSub } from '../copy/colossusBeat';
import { colossusElement } from '../../shared/colossus-rules';
import { ColossusCard } from './ColossusCard';
import { OddCardLegend } from './OddCardLegend';
import { RelicTriggerChips } from './RelicTriggerChips';
import { FOLD_LEGEND_ENTRY, LAYERS_LEGEND_ENTRY, hourglassAnnouncement, hourglassCalloutSub, ODD_CARD_COPY, oddCardLegend } from '../copy/oddCardBeat';
import { canIgniteZone, isZoneActive, zoneFlipsLeft, zonePairsAvailable } from '../../shared/zone-rules';
import { canCashIn, comboCashInActive, comboPotHasValue, runComboPot } from '../../shared/combo-cash-in-rules';
import { canReleaseHold, canStartHold, heldPairCount, holdMeter, holdSegmentsFor, isHoldUnlocked } from '../../shared/hold-rules';
import { HOLD_TOOL_COPY } from '../copy/holdToolCopy';
import { CARVE_ARROW, CARVE_TOOL_COPY } from '../copy/carveToolCopy';
import { CARVE_DIRECTIONS, canCarve, carveLinksFor, isCarveUnlocked, liveCarve } from '../../shared/carve-rules';
import { CASH_IN_TOOL_COPY, ZONE_TOOL_COPY } from '../copy/zoneToolCopy';
import { GameplayScene } from './GameplayScene';
import { REG104_DATA_SHELL } from '../gameplay/regPhase4PlayContract';
import styles from './GameScreen.module.css';
import {
    MATCH_SCORE_FLOAT_FALLBACK_MARGIN_MS,
    matchScoreFloatDurationMs
} from './matchScoreFloaterTiming';
import { getStickyBlockedTileId } from '../gameplay/stickyFingersBlockedTileId';
import { useGameScreenPowerTileHints } from './useGameScreenPowerTileHints';
import type { MatchScorePop, MatchScorePopPayoffChip, MismatchScorePop } from '../store/matchScorePop';

import { MUTATOR_CATALOG } from '../../shared/mechanics-encyclopedia';
import { MeteorGlyph, MutatorGlyph, DepthMark } from '../ui/inkGlyphs';
import { matchScoreFloaterChainCue, matchScoreFloaterLiveRegionText, scoreTermsLiveRegionText } from '../copy/matchScoreFloater';
import { isNextFloorWarmupPending, NEXT_FLOOR_WARMUP_HOLD_CAP_MS, setNextFloorWarmupHurried } from './nextFloorWarmupState';
import { lookingGlassLegendEntry } from '../copy/lookingGlassBeat';
import { lookingGlassMatchesUntilTurn } from '../../shared/looking-glass-rules';
import {
    mismatchFloaterLiveRegionText,
    mismatchFloaterNextAction,
    mismatchFloaterRecoveryHint,
    mismatchFloaterSignal
} from '../copy/mismatchFloater';

/** OVR-007 / HUD-020: chaff readout for `distraction_channel` — not gameplay state; hidden when reduce motion or assist toggle is off. */
const DISTRACTION_CHANNEL_LABEL = tr.s('Chaff');

/**
 * The board frame fills its stage. One box, applied the same way in both camera modes.
 *
 * It used to be desktop-only, on the reasoning that `.frameMobileCamera` in `TileBoard.module.css`
 * declares the identical four properties for the phone path. Measured at 390x844 during the
 * floor-clear beat, it does not hold: the real frame computes `position: relative` and lays out at
 * y=398 with `height: 100%` of an 844px stage, so it runs to 1242 - nearly 400px past the window.
 * A bare element carrying the same two classes computes `absolute`, so the rule is served and the
 * classes are right; something in the frame's own ancestor chain beats it, which a class cannot be
 * relied on to survive and an inline style cannot lose to.
 *
 * What that cost a player: the board's own `role="application"` node - the keyboard and controller
 * entry point for the whole board - had its centre outside the window, so the fit contract counted
 * it UNREACHABLE, and the stage sat below the fold with nothing able to scroll it back.
 *
 * Applying it in both modes also removes the divergence itself: two paths that are supposed to
 * produce the same box, one of which was only checked on the viewport where it happened to work.
 */
const FULL_BLEED_TILE_BOARD_FRAME_STYLE: CSSProperties = {
    height: '100%',
    inset: 0,
    position: 'absolute',
    width: '100%'
};

interface GameScreenProps {
    achievements: AchievementId[];
    run: RunState;
    suppressStatusOverlays?: boolean;
}

const MATCH_PAYOFF_CHIP_IDS: readonly MatchScorePopPayoffChip['id'][] = [
    'score',
    'streak',
    'cascade',
    'tier',
    'trait',
    'pickup',
    'route'
];

const MATCH_PAYOFF_CHIP_TONES: readonly MatchScorePopPayoffChip['tone'][] = [
    'score',
    'chain',
    'trait',
    'pickup',
    'route',
    'reward'
];

const isMatchPayoffChip = (value: unknown): value is MatchScorePopPayoffChip => {
    if (value == null || typeof value !== 'object') {
        return false;
    }
    const chip = value as { arcadeCue?: unknown; id?: unknown; label?: unknown; tone?: unknown; value?: unknown };
    return (
        typeof chip.label === 'string' &&
        typeof chip.value === 'string' &&
        MATCH_PAYOFF_CHIP_IDS.includes(chip.id as MatchScorePopPayoffChip['id']) &&
        MATCH_PAYOFF_CHIP_TONES.includes(chip.tone as MatchScorePopPayoffChip['tone']) &&
        (chip.arcadeCue == null || typeof chip.arcadeCue === 'string')
    );
};

const matchPayoffChips = (value: unknown): MatchScorePopPayoffChip[] =>
    runFilteredArray(value, isMatchPayoffChip);

const matchTraitInteractionTexts = (value: unknown): string[] => runFilteredStringArray(value);

/** PLAY-009: pair-index rings on face-down DOM tiles only for very early floors + until FTUE flag clears after tutorial floors. */
const TUTORIAL_PAIR_MARKER_MAX_LEVEL = 2;
/** No seen marks: one shared empty list, so the board's memo sees no change while the assist is off. */
const EMPTY_SEEN_MARK_TILE_IDS: readonly string[] = [];







/** How long the stage carries the break pulse; matches the CSS animation. */
const BREAK_PULSE_MS = 720;
/** A Fever break is held longer: the stage pushes in and stays for the slowed shatter wave. */
const FEVER_BREAK_PULSE_MS = 1100;
/** The breath before the floor-clear beat on the last pair. */
export const LAST_PAIR_HOLD_MS = 650;
/**
 * How long the floor-clear beat stays before the next board builds in place (thesis §41.4):
 * long enough to read four lines, short enough that the next input is available before the
 * player has finished reading them. Not shortened under reduced motion; reading is not motion.
 */
export const FLOOR_CLEAR_BEAT_MS = 1600;
/** A frame gap longer than this is a stall, not a slow frame; it counts as one slow frame. */
export const FLOOR_CLEAR_BEAT_FRAME_CAP_MS = 100;
/** The beat never holds the run longer than this on the wall clock, whatever the frames do. */
export const FLOOR_CLEAR_BEAT_STALL_CAP_MS = 8000;

type NextFloorSignalRow = {
    detail: string | null;
    id: string;
    label: string;
    tone: 'counterplay' | 'neutral' | 'pressure' | 'reward' | 'route';
    value: string;
};

/** Store purchases as stamps, accumulated as the counts go up; the first read is the baseline. */
const usePurchaseCallouts = (storePurchases: RunState['storePurchases']): ScreenCallout[] => {
    const previous = useRef(storePurchases);
    const [callouts, setCallouts] = useState<ScreenCallout[]>([]);
    useEffect(() => {
        const fresh = derivePurchaseCallouts(previous.current, storePurchases);
        previous.current = storePurchases;
        if (fresh.length > 0) setCallouts((current) => [...current, ...fresh].slice(-8));
    }, [storePurchases]);
    return callouts;
};

/** The Zone's stamps, accumulated on the count and the last resolve; the first read is the baseline. */
const useZoneCallouts = (run: RunState): ScreenCallout[] => {
    const previous = useRef<Pick<RunState, 'zonesThisRun' | 'lastZone'>>({ zonesThisRun: run.zonesThisRun, lastZone: run.lastZone });
    const [callouts, setCallouts] = useState<ScreenCallout[]>([]);
    const { zonesThisRun, lastZone } = run;
    useEffect(() => {
        const fresh = deriveZoneCallouts(previous.current, { zonesThisRun, lastZone });
        previous.current = { zonesThisRun, lastZone };
        if (fresh.length > 0) setCallouts((current) => [...current, ...fresh].slice(-8));
    }, [zonesThisRun, lastZone]);
    return callouts;
};

/** Reprise's stamp, on the run's count going up; the first read is the baseline. */
const useRepriseCallouts = (run: RunState): ScreenCallout[] => {
    const reprises = run.reprisesThisRun ?? 0;
    const score = run.stats.totalScore;
    const previous = useRef({ reprises, score });
    const [callouts, setCallouts] = useState<ScreenCallout[]>([]);
    useEffect(() => {
        const fresh = deriveRepriseCallouts(previous.current, { reprises, score });
        previous.current = { reprises, score };
        if (fresh.length > 0) setCallouts((current) => [...current, ...fresh].slice(-8));
    }, [reprises, score]);
    return callouts;
};

/** Cash in's stamps (`?combo2=1`): the bank and the pot a miss took; the first read is the baseline. */
const useCashInCallouts = (run: RunState): ScreenCallout[] => {
    const previous = useRef<Pick<RunState, 'lastComboCashIn' | 'lastComboPotLoss'>>({ lastComboCashIn: run.lastComboCashIn, lastComboPotLoss: run.lastComboPotLoss });
    const [callouts, setCallouts] = useState<ScreenCallout[]>([]);
    const { lastComboCashIn, lastComboPotLoss } = run;
    useEffect(() => {
        const fresh = deriveCashInCallouts(previous.current, { lastComboCashIn, lastComboPotLoss });
        previous.current = { lastComboCashIn, lastComboPotLoss };
        if (fresh.length > 0) setCallouts((current) => [...current, ...fresh].slice(-8));
    }, [lastComboCashIn, lastComboPotLoss]);
    return callouts;
};

/** The realm the board just left, held long enough for its overlay to go off the glass. */
const useLeavingRealm = (realm: RealmId | null): RealmId | null => {
    const previous = useRef(realm);
    const [leaving, setLeaving] = useState<RealmId | null>(null);
    useEffect(() => {
        const from = previous.current;
        previous.current = realm;
        if (!from || !realm || from === realm) return undefined;
        setLeaving(from);
        const timer = window.setTimeout(() => setLeaving(null), 1200);
        return () => window.clearTimeout(timer);
    }, [realm]);
    return leaving;
};

/** THE VOID SPITS, once per spit: the count rising on the same floor (`void-spew-rules.ts`). */
const useVoidCallouts = (run: RunState): ScreenCallout[] => {
    const level = run.board?.level ?? 0;
    const spews = run.voidSpewsThisFloor ?? 0;
    const previous = useRef({ level, spews });
    const [callouts, setCallouts] = useState<ScreenCallout[]>([]);
    useEffect(() => {
        const rose = previous.current.level === level && spews > previous.current.spews;
        previous.current = { level, spews };
        if (!rose) return;
        // eslint-disable-next-line react-hooks/set-state-in-effect -- retain the keyed visual event after the run advances
        setCallouts((current) => [...current, { key: `void:${level}:${spews}`, kind: 'broken' as const, size: 'major' as const, tone: 'miss' as const, title: VOID_SPEW_COPY.title, sub: VOID_SPEW_COPY.sub }].slice(-4));
    }, [level, spews]);
    return callouts;
};

/** The Hourglass's stamp (`odd-card-rules.ts`): a prize caught. Keyed on the event, so a restore replays nothing. */
const useHourglassCallouts = (run: RunState): ScreenCallout[] => {
    const event = run.lastHourglassEvent ?? null;
    const previous = useRef<string | null | undefined>(undefined);
    const [callouts, setCallouts] = useState<ScreenCallout[]>([]);
    useEffect(() => {
        const first = previous.current === undefined;
        const fresh = !first && event !== null && event.key !== previous.current;
        previous.current = event?.key ?? null;
        if (!fresh || !event || event.kind !== 'caught') return;
        // eslint-disable-next-line react-hooks/set-state-in-effect -- retain the keyed visual event after the run advances
        setCallouts((current) => [...current, { key: event.key, kind: 'pickup' as const, size: 'minor' as const, tone: 'gold' as const, title: ODD_CARD_COPY.caughtTitle, sub: hourglassCalloutSub(event), drop: 'hourglass_prize' as const }].slice(-4));
    }, [event]);
    return callouts;
};

/** The Colossus's two stamps (`colossus-rules.ts`): felled, and split. Keyed on the event, so a restore replays neither. */
const useColossusCallouts = (run: RunState): ScreenCallout[] => {
    const event = run.lastColossusEvent ?? null;
    const fixed = run.board?.colossus?.form === 'fixed';
    const previous = useRef<string | null | undefined>(undefined);
    const [callouts, setCallouts] = useState<ScreenCallout[]>([]);
    useEffect(() => {
        const first = previous.current === undefined;
        const fresh = !first && event !== null && event.key !== previous.current;
        previous.current = event?.key ?? null;
        if (!fresh || !event || (event.kind !== 'felled' && event.kind !== 'split')) return;
        const felled = event.kind === 'felled';
        // eslint-disable-next-line react-hooks/set-state-in-effect -- retain the keyed visual event after the run advances
        setCallouts((current) => [...current, { key: event.key, kind: felled ? ('milestone' as const) : ('broken' as const), size: 'major' as const, tone: felled ? ('gold' as const) : ('miss' as const), title: felled ? COLOSSUS_COPY.felledTitle : fixed ? COLOSSUS_COPY.breakTitle : COLOSSUS_COPY.splitTitle, sub: colossusCalloutSub(event, fixed) }].slice(-4));
    }, [event, fixed]);
    return callouts;
};

/**
 * The realm's stamps (`realm-weather-rules.ts`): every new event it reports, and the floor's arrival
 * in a realm. Accumulated on the event key, so a restore replays none and each is stamped once.
 */
const useRealmCallouts = (run: RunState): ScreenCallout[] => {
    const playing = run.status === 'playing' || run.status === 'resolving';
    const snapshot: RealmCalloutSnapshot = {
        runSeed: run.runSeed,
        level: run.board?.level ?? 0,
        realm: runRealmId(run),
        severity: runRealmSeverity(run),
        secondary: runRealmSecondaryId(run),
        playing,
        event: run.lastRealmEvent ?? null,
        castEvent: run.lastElementCastEvent ?? null
    };
    const previous = useRef<RealmCalloutSnapshot>(snapshot);
    const [callouts, setCallouts] = useState<ScreenCallout[]>([]);
    const { runSeed, level, realm, severity, secondary, event, castEvent } = snapshot;
    useEffect(() => {
        const next: RealmCalloutSnapshot = { runSeed, level, realm, severity, secondary, playing, event, castEvent };
        const fresh = deriveRealmCallouts(previous.current, next);
        previous.current = next;
        if (fresh.length > 0) setCallouts((current) => [...current, ...fresh].slice(-8));
    }, [runSeed, level, realm, severity, secondary, playing, event, castEvent]);
    return callouts;
};

type MatchFloaterHeat = 'cashout' | 'prime' | 'score' | 'stack' | 'surge';
type MismatchFloaterHeat = 'break' | 'recover' | 'risk' | 'trait-surge';

const getMatchFloaterHeat = (payload: MatchScorePop): MatchFloaterHeat => {
    const impactLabel = payload.impactCue.label.toLowerCase();
    const payoffSummaryLabel = payload.payoffSummary?.label.toLowerCase() ?? '';
    const payoffChipCues = matchPayoffChips(payload.payoffChips).map((chip) => chip.arcadeCue?.toLowerCase() ?? '');

    if (payoffSummaryLabel === 'super stack' || impactLabel === 'super stack') {
        return 'stack';
    }
    if (payoffSummaryLabel === 'stack cashout' || impactLabel === 'stack cashout') {
        return 'stack';
    }
    if (
        payload.impactCue.tone === 'combo' ||
        impactLabel.includes('surge') ||
        payoffChipCues.some((cue) => cue.includes('surge'))
    ) {
        return 'surge';
    }
    if (impactLabel.includes('cashout') || payoffSummaryLabel.includes('cashout')) {
        return 'cashout';
    }
    if (impactLabel.includes('prime') || payoffChipCues.some((cue) => cue.includes('prime'))) {
        return 'prime';
    }
    if (payoffChipCues.some((cue) => cue.includes('cashout'))) {
        return 'cashout';
    }
    return 'score';
};

const getMismatchFloaterHeat = (payload: MismatchScorePop): MismatchFloaterHeat => {
    const traitRiskCount = matchTraitInteractionTexts(payload.traitInteractionTexts).length;
    if ((payload.brokenChainDepth ?? 0) >= 3) {
        return 'break';
    }
    if (traitRiskCount >= 2) {
        return 'trait-surge';
    }
    if (traitRiskCount > 0) {
        return 'risk';
    }
    return 'recover';
};

/**
 * One of the crown's notices (the Warden's rules, the Dread's buys, a verb arriving...). It is a chip
 * that names itself, and its sentence opens over the board on hover, focus or a tap: a floor with
 * five of them stacked their sentences over the top rows, and on the Warden's floor left the board
 * a strip (2026-11-04). `open` writes the sentence out under the name instead, for what a player
 * must be taught before the first flip. The sentence stays in the page either way, so it is read out.
 */
const CrownNotice = ({ kicker, open = false, children, ...rest }: { kicker: ReactNode; open?: boolean; children: ReactNode } & HTMLAttributes<HTMLParagraphElement>) => (
    <p className={styles.wardenRules} data-open={open ? 'true' : undefined} tabIndex={open ? undefined : 0} {...rest}>
        <span className={styles.wardenRulesName}>{kicker}</span> <span className={styles.wardenRulesLine}>{children}</span>
    </p>
);

const GameScreen = ({ achievements, run, suppressStatusOverlays = false }: GameScreenProps) => {
    const shellRef = useRef<HTMLElement | null>(null);
    const boardStageRef = useRef<HTMLDivElement | null>(null);
    const boardFloaterRef = useRef<HTMLDivElement | null>(null);
    const mismatchRecoveryCrescendoSfxSignatureRef = useRef<string | null>(null);
    const tileBoardRef = useRef<TileBoardHandle>(null);
    const { height, width } = useViewportSize();
    const coarsePointer = useCoarsePointer();
    const shellProfile = useMemo(() => resolveGameShellProfile(width, height, coarsePointer), [coarsePointer, height, width]);
    const [phoneViewportLatched, setPhoneViewportLatched] = useState(() =>
        latchPhoneWidthForMobileCamera(width, false)
    );
    useEffect(() => {
        queueMicrotask(() => {
            setPhoneViewportLatched((prev) => latchPhoneWidthForMobileCamera(width, prev));
        });
    }, [width]);
    const isPhoneViewport = phoneViewportLatched;
    const compactTouchChrome = isPhoneViewport || isNarrowShortLandscapeForMenuStack(width, height);
    const [, setRulesHintsExpanded] = useState(false);
    const [viewportResetToken, setViewportResetToken] = useState(0);
    const [boardViewportAtRest, setBoardViewportAtRest] = useState(true);
    const [abandonRunConfirmOpen, setAbandonRunConfirmOpen] = useState(false);
    const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState(false);
    // Targeting belongs to this exact run snapshot; a pause, floor change or other action cancels it.
    const [bombArmedFor, setBombArmedFor] = useState<RunState | null>(null);
    // The trait charges (rules 115): the Sweep's trait picker; an Inscription armed with its trait, after its own picker.
    const [sweepPickerOpen, setSweepPickerOpen] = useState(false);
    const [inscribeArmed, setInscribeArmed] = useState<{ run: RunState; trait: TileTraitKind } | null>(null);
    const [inscribePickerOpen, setInscribePickerOpen] = useState(false);
    useEffect(() => useAppStore.subscribe((state, previous) => {
        if (state.run !== previous.run || state.view !== previous.view || state.boardPinMode ||
            state.peekModeArmed || state.regionShuffleArmed || state.tileSwapArmed) {
            setBombArmedFor(null);
            setInscribeArmed(null);
        }
    }), []);
    const gamepadConnected = useGamepadConnected();
    /** Prompts follow the last input (SR-C2): glyphs after a pad press, keys after a key or a click. */
    const padPrompts = useGamepadPrompts();
    const keyBindings = useKeyBindings();
    useEffect(() => {
        if (!compactTouchChrome) {
            return;
        }
        const id = window.setTimeout(() => {
            setRulesHintsExpanded(false);
        }, 0);
        return () => window.clearTimeout(id);
    }, [compactTouchChrome]);
    const gameScreenActions = useAppStore(
        useShallow((state) => ({
            applyFlashPairPower: state.applyFlashPairPower,
            greetFloorResident: state.greetFloorResident,
            continueToNextLevel: state.continueToNextLevel,
            travelThroughRealmDoor: state.travelThroughRealmDoor,
            buyStoreItem: state.buyStoreItem,
            rerollAtStop: state.rerollAtStop,
            sellRelicAtStop: state.sellRelicAtStop,
            setAsideAtStop: state.setAsideAtStop,
            evolveAtStop: state.evolveAtStop,
            fuseAtStop: state.fuseAtStop,
            descendIntoEndlessAction: state.descendIntoEndless,
            dismissPowersFtue: state.dismissPowersFtue,
            goToMenu: state.goToMenu,
            leaveRunForLater: state.leaveRunForLater,
            openCodexFromPlaying: state.openCodexFromPlaying,
            useBomb: state.useBomb,
            igniteZone: state.igniteZone,
            cashInCombo: state.cashInCombo,
            startHold: state.startHold,
            carve: state.carve,
            reprise: state.reprise,
            releaseHold: state.releaseHold,
            resolveZone: state.resolveZone,
            openInventoryFromPlaying: state.openInventoryFromPlaying,
            openSettings: state.openSettings,
            notifyMemorizeBoardReady: state.notifyMemorizeBoardReady,
            skipMemorizePhase: state.skipMemorizePhase,
            pause: state.pause,
            resume: state.resume,
            shuffleBoard: state.shuffleBoard,
            toggleBoardPinMode: state.toggleBoardPinMode,
            togglePeekMode: state.togglePeekMode,
            toggleRegionShuffleArmed: state.toggleRegionShuffleArmed,
            toggleTileSwapArmed: state.toggleTileSwapArmed,
            undoResolvingFlip: state.undoResolvingFlip,
            goOnFromMiss: state.goOnFromMiss
        }))
    );
    const saveData = useAppStore((state) => state.saveData);
    const {
        boardBloomEnabled: settingsBoardBloomEnabled,
        boardPresentation: settingsBoardPresentation,
        boardScreenSpaceAA: settingsBoardScreenSpaceAA,
        cameraViewportModePreference: settingsCameraViewportModePreference,
        dailyMusicEnabled: settingsDailyMusicEnabled,
        distractionChannelEnabled: settingsDistractionChannelEnabled,
        graphicsQuality: settingsGraphicsQuality,
        pairProximityHintsEnabled: settingsPairProximityHintsEnabled,
        seenCardMarksEnabled: settingsSeenCardMarksEnabled,
        tileFocusAssist: settingsTileFocusAssist
    } = useGameScreenBoardVisualSettings();
    // Mark seen cards (`seenCards.ts`): the ids drawn with a seen mark, none while the assist is off.
    const seenCardIds = useSeenCardsStore((state) => state.ids);
    const seenMarkTileIds = settingsSeenCardMarksEnabled ? seenCardIds : EMPTY_SEEN_MARK_TILE_IDS;
    const viewportWantsMobileCamera = compactTouchChrome;
    const cameraViewportMode = deriveCameraViewportMode(settingsCameraViewportModePreference, viewportWantsMobileCamera);
    const onboardingStep = getPlayableOnboardingStep(run, saveData);
    const showTutorialPairMarkers = onboardingStep != null;
    const onboardingBoardTargetIds = useMemo(() => onboardingStep?.targetTileIds ?? [], [onboardingStep]);
    const {
        boardPinMode,
        peekModeArmed,
        regionShuffleArmed,
        tileSwapArmed,
        tileSwapFirstTileId
    } =
        useAppStore(
            useShallow((state) => ({
                boardPinMode: state.boardPinMode,
                peekModeArmed: state.peekModeArmed,
                regionShuffleArmed: state.regionShuffleArmed,
                tileSwapArmed: state.tileSwapArmed,
                tileSwapFirstTileId: state.tileSwapFirstTileId
            }))
        );
    const { persistenceWriteNotice, clearPersistenceWriteNotice } = useAppStore(
        useShallow((state) => ({
            persistenceWriteNotice: state.persistenceWriteNotice,
            clearPersistenceWriteNotice: state.clearPersistenceWriteNotice
        }))
    );
    const settingsReduceMotion = useAppStore((state) => state.settings.reduceMotion);
    const bombChoices = useMemo(() => bombSelectableTileIds(run), [run]);
    const bombArmed = bombArmedFor === run && bombChoices.length > 0 &&
        !boardPinMode && !peekModeArmed && !regionShuffleArmed && !tileSwapArmed;
    const sweepTraits = useMemo(() => sweepableTraits(run), [run]);
    const inscribeChoices = useMemo(() => inscribableTileIds(run), [run]);
    const inscribeTrait = inscribeArmed?.run === run && inscribeChoices.length > 0 ? inscribeArmed.trait : null;
    const reduceMotion = useEffectiveReducedMotion(settingsReduceMotion);

    const { matchScorePop, mismatchScorePop, dismissMatchScorePop, dismissMismatchScorePop } = useAppStore(
        useShallow((state) => ({
            matchScorePop: state.matchScorePop,
            mismatchScorePop: state.mismatchScorePop,
            dismissMatchScorePop: state.dismissMatchScorePop,
            dismissMismatchScorePop: state.dismissMismatchScorePop
        }))
    );

    const boardFloaterPayload = useMemo(
        () =>
            matchScorePop
                ? ({ kind: 'match' as const, ...matchScorePop })
                : mismatchScorePop
                  ? ({ kind: 'miss' as const, ...mismatchScorePop })
                  : null,
        [matchScorePop, mismatchScorePop]
    );
    const boardFloaterDurationMs = matchScoreFloatDurationMs(reduceMotion, boardFloaterPayload);
    const boardFloaterDetailLines = useMemo(() => {
        if (!boardFloaterPayload) {
            return [];
        }
        const traitTexts = matchTraitInteractionTexts(boardFloaterPayload.traitInteractionTexts);
        if (boardFloaterPayload.kind === 'match') {
            return [
                boardFloaterPayload.comboPayText,
                boardFloaterPayload.pickupRewardText,
                boardFloaterPayload.routeRewardText,
                ...traitTexts
            ].filter((line): line is string => Boolean(line));
        }
        return traitTexts;
    }, [boardFloaterPayload]);
    const boardFloaterMismatchSignal =
        boardFloaterPayload?.kind === 'miss'
            ? mismatchFloaterSignal(boardFloaterDetailLines, {
                  brokenChainDepth: boardFloaterPayload.brokenChainDepth
              })
            : null;
    const boardFloaterMismatchRecovery =
        boardFloaterPayload?.kind === 'miss' ? mismatchFloaterRecoveryHint(boardFloaterDetailLines) : null;
    const boardFloaterMismatchNextAction =
        boardFloaterPayload?.kind === 'miss'
            ? mismatchFloaterNextAction(boardFloaterDetailLines, {
                  brokenChainDepth: boardFloaterPayload.brokenChainDepth,
                  currentTier: run ? runChainTier(run) : undefined
              })
            : null;
    /**
     * The floater says three things and no more: what happened, what it was worth, and the one
     * reason worth naming. Everything else the board already shows or the HUD already holds.
     */
    const boardFloaterSignalLabel =
        boardFloaterPayload?.kind === 'match'
            ? boardFloaterPayload.feedbackSignal.label
            : boardFloaterMismatchSignal?.label ?? '';
    const boardFloaterSignalTone =
        boardFloaterPayload?.kind === 'match'
            ? boardFloaterPayload.feedbackSignal.tone
            : boardFloaterMismatchSignal?.tone;
    const boardFloaterChainCue =
        boardFloaterPayload?.kind === 'match' ? matchScoreFloaterChainCue(boardFloaterPayload.chainDepth) : '';
    const boardFloaterReason =
        boardFloaterPayload?.kind === 'match'
            ? boardFloaterDetailLines[0] ?? boardFloaterChainCue
            : boardFloaterPayload?.kind === 'miss' && boardFloaterPayload.flinched
              ? SKITTISH_FLOATER_REASON
              : boardFloaterMismatchRecovery ?? boardFloaterDetailLines[0] ?? '';
    const boardFloaterIntensity =
        boardFloaterPayload?.kind === 'match'
            ? boardFloaterPayload.feedbackIntensity
            : boardFloaterDetailLines.length > 0
              ? 'penalty'
              : (boardFloaterPayload?.brokenChainDepth ?? 0) >= 3
                ? 'break'
                : 'miss';
    const boardFloaterLiveText = useMemo(() => {
        if (!boardFloaterPayload) {
            return '';
        }
        if (boardFloaterPayload.kind !== 'match') {
            return mismatchFloaterLiveRegionText(boardFloaterSignalLabel, boardFloaterReason);
        }
        const line = matchScoreFloaterLiveRegionText(boardFloaterPayload.amount, {
            chainDepth: boardFloaterPayload.chainDepth,
            headline: boardFloaterPayload.feedbackHeadline,
            reason: boardFloaterReason
        });
        // The construction is said as well as shown: a screen reader hears the terms the sighted
        // player watches arrive (thesis §40.4).
        return boardFloaterPayload.scoreTerms
            ? `${line}. ${scoreTermsLiveRegionText(boardFloaterPayload.scoreTerms)}`
            : line;
    }, [boardFloaterPayload, boardFloaterReason, boardFloaterSignalLabel]);
    const boardRecoveryContext =
        boardFloaterPayload?.kind === 'miss' && boardFloaterMismatchNextAction
            ? {
                  action: boardFloaterMismatchNextAction.tone === 'risk' ? tr.s('Stabilize') : tr.s('Recover'),
                  detail: boardFloaterMismatchRecovery ?? boardFloaterMismatchNextAction.value,
                  impactCue: boardFloaterMismatchNextAction.arcadeCue,
                  tone: boardFloaterMismatchNextAction.tone,
                  value: boardFloaterMismatchNextAction.value
              }
            : null;

    const [boardFloaterPos, setBoardFloaterPos] = useState<BoardFloaterAnchor | null>(null);

    useLayoutEffect(() => {
        if (!boardFloaterPayload) {
            /* Floater teardown must track payload removal synchronously before paint (tests + hit-testing). */
            setBoardFloaterPos(null);
            return;
        }

        const stageEl = boardStageRef.current;

        if (!stageEl) {
            return;
        }

        const stageRect = stageEl.getBoundingClientRect();
        const handle = tileBoardRef.current;
        const ra = handle?.getTileClientRectById?.(boardFloaterPayload.tileIdA) ?? null;
        const rb = handle?.getTileClientRectById?.(boardFloaterPayload.tileIdB) ?? null;
        const rc =
            boardFloaterPayload.kind === 'miss' && boardFloaterPayload.tileIdC
                ? handle?.getTileClientRectById?.(boardFloaterPayload.tileIdC) ?? null
                : null;
        // The pair is the anchor; a gambit's third card joins it when it can be measured. A pair
        // with one measured card would anchor on that card alone, so it is the stage center instead.
        const measured = ra && rb ? [ra, rb, ...(rc ? [rc] : [])] : [];
        const tiles: StageRelativeRect[] = measured.map((rect) => ({
            left: rect.left - stageRect.left,
            top: rect.top - stageRect.top,
            width: rect.width,
            height: rect.height
        }));
        /*
         * The full-screen canvas runs under the HUD in every camera mode.
         * Measured here rather than read from the clearance the shell publishes: the HUD grows by a
         * feedback line on the same commit as the match, and the published number is a frame behind.
         */
        const hud = shellRef.current?.querySelector<HTMLElement>('[data-testid="game-hud"]');
        const hudClearance = hud ? Math.max(0, hud.getBoundingClientRect().bottom - stageRect.top) : 0;

        setBoardFloaterPos(
            resolveBoardFloaterAnchor({
                hudClearance,
                profile: shellProfile,
                stage: { width: stageRect.width, height: stageRect.height },
                tiles,
                viewportWidth: width
            })
        );
    }, [boardFloaterPayload, shellProfile, width]);

    useEffect(() => {
        if (!boardFloaterPayload || !boardFloaterPos) {
            return;
        }

        const el = boardFloaterRef.current;

        if (!el) {
            return;
        }

        let settled = false;

        const dismiss =
            boardFloaterPayload.kind === 'match' ? dismissMatchScorePop : dismissMismatchScorePop;

        const finish = (): void => {
            if (settled) {
                return;
            }
            settled = true;
            window.clearTimeout(fallbackId);
            dismiss();
        };

        el.addEventListener('animationend', finish, { once: true });
        /** DOM `setTimeout` id (number); avoids Node `Timeout` typing clashes in `tsc`. */
        const fallbackId = window.setTimeout(finish, boardFloaterDurationMs + MATCH_SCORE_FLOAT_FALLBACK_MARGIN_MS);

        return () => {
            el.removeEventListener('animationend', finish);
            window.clearTimeout(fallbackId);
        };
    }, [
        boardFloaterPayload,
        boardFloaterPos,
        boardFloaterDurationMs,
        dismissMatchScorePop,
        dismissMismatchScorePop
    ]);
    const settingsMasterVolume = useAppStore((state) => state.settings.masterVolume);
    const settingsSfxVolume = useAppStore((state) => state.settings.sfxVolume);
    const shuffleSfxGain = useMemo(
        () => sfxGainFromSettings(settingsMasterVolume, settingsSfxVolume),
        [settingsMasterVolume, settingsSfxVolume]
    );
    // Items used on the board: their effect, their shake and their sound (`itemEffects.ts`).
    useItemEffectPublisher({ journal: run.gameplayEventJournal, board: run.board, sfxGain: shuffleSfxGain });
    const screenShake = useAppStore((state) => state.settings.screenShakeIntensity);
    useEffect(() => setScreenShakeIntensity(screenShake), [screenShake]);
    const uiGain = useMemo(
        () => uiSfxGainFromSettings(settingsMasterVolume, settingsSfxVolume),
        [settingsMasterVolume, settingsSfxVolume]
    );
    // A miss escalates in sound, not in stacked labels: the same heat the floater is tinted with
    // picks the tone, and a deeper broken chain hits harder.
    useEffect(() => {
        if (boardFloaterPayload?.kind !== 'miss') {
            mismatchRecoveryCrescendoSfxSignatureRef.current = null;
            return;
        }
        const heat = getMismatchFloaterHeat(boardFloaterPayload);
        const beatCount = Math.max(2, Math.min(5, 2 + runNonNegativeInteger(boardFloaterPayload.brokenChainDepth)));
        const signature = [boardFloaterPayload.key, heat, beatCount].join(':');
        if (mismatchRecoveryCrescendoSfxSignatureRef.current === signature) {
            return;
        }
        mismatchRecoveryCrescendoSfxSignatureRef.current = signature;
        void resumeAudioContext();
        playMismatchRecoveryCrescendoSfx(shuffleSfxGain, heat, beatCount);
    }, [boardFloaterPayload, shuffleSfxGain]);
    // Single source of truth for "what just happened on the board": the typed event the
    // core emitted, rather than a diff of the previous render's tiles.
    const gameplayEventJournal = run.gameplayEventJournal;
    const typedBoardTurnEvent = useMemo(
        () => getLatestBoardTurnResolvedEvent({ gameplayEventJournal }),
        [gameplayEventJournal]
    );
    const seenAchievementToastIdsRef = useRef<Set<string>>(new Set());
    /** OVR-014: queue unlock toasts while the floor-clear beat is up; `continueToNextLevel` clears `newlyUnlockedAchievements` before the next paint. */
    const pendingAchievementToastIdsRef = useRef<AchievementId[]>([]);
    /** FX-015: WebGL bloom is medium+ when the toggle is on; add a light CSS rim only on High to avoid doubling cost on phones at Medium. */
    const boardStageCssBloomClass =
        settingsBoardBloomEnabled && settingsGraphicsQuality === 'high' ? styles.boardStageCssBloom : '';
    const {
        applyFlashPairPower,
        greetFloorResident,
        continueToNextLevel,
        travelThroughRealmDoor,
        buyStoreItem,
        rerollAtStop,
        sellRelicAtStop,
        setAsideAtStop,
        evolveAtStop,
        fuseAtStop,
        descendIntoEndlessAction,
        dismissPowersFtue,
        goToMenu,
        leaveRunForLater,
        useBomb: spendBomb,
        igniteZone,
        cashInCombo,
        startHold,
        carve: carveAction,
        reprise: repriseAction,
        releaseHold,
        resolveZone,
        openCodexFromPlaying,
        openInventoryFromPlaying,
        openSettings,
        skipMemorizePhase,
        pause,
        resume,
        shuffleBoard,
        toggleBoardPinMode,
        togglePeekMode,
        toggleRegionShuffleArmed,
        toggleTileSwapArmed,
        undoResolvingFlip,
        goOnFromMiss
    } = gameScreenActions;

    const playMenuOpen = useCallback((): void => {
        resumeUiSfxContext();
        playMenuOpenSfx(uiGain);
    }, [uiGain]);
    const playUiBack = useCallback((): void => {
        resumeUiSfxContext();
        playUiBackSfx(uiGain);
    }, [uiGain]);
    const openSettingsPlayingMode = useCallback((): void => {
        openSettings('playing');
    }, [openSettings]);

    const openShortcutsHelp = useCallback((): void => {
        // Help owns the same frozen run as Pause. Never cover an automatic floor transition
        // or the retreat confirmation with a second dialog.
        if (abandonRunConfirmOpen || !['playing', 'memorize', 'resolving', 'paused'].includes(run.status)) {
            return;
        }
        if (run.status !== 'paused') {
            pause();
        }
        playMenuOpen();
        setShortcutsHelpOpen(true);
    }, [abandonRunConfirmOpen, pause, playMenuOpen, run.status]);
    const closeShortcutsHelp = useCallback((): void => {
        playUiBack();
        setShortcutsHelpOpen(false);
    }, [playUiBack]);

    const pauseShortcutStateRef = useLatestRef({
        bombArmed,
        inscribeTrait,
        abandonRunConfirmOpen,
        lastLevelResult: run.lastLevelResult,
        pause,
        resume,
        runStatus: run.status,
        shortcutsHelpOpen
    });
    const shortcutsHelpStateRef = useLatestRef({
        openShortcutsHelp,
        shortcutsHelpOpen
    });

    /** P toggles pause; Escape pauses live play and lets the current dialog own its back action. */
    useEffect(() => {
        if (suppressStatusOverlays) {
            return;
        }
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.defaultPrevented || event.repeat) {
                return;
            }
            if (event.altKey || event.ctrlKey || event.metaKey) {
                return;
            }
            if (!keyMatchesAction(currentKeyBindings(), 'pause', event.code) && event.key !== 'Escape') {
                return;
            }
            // The native cast guide owns Escape. Preventing its default would pause the game
            // while leaving the popover open inside the now-inert gameplay surface.
            if (event.key === 'Escape') {
                const guide = document.querySelector<HTMLElement>('[data-testid="element-cast-rules"]');
                if (guide?.dataset.castGuideOpen === 'true') return;
                // Toggle events are coalesced; the native state is authoritative between events.
                try { if (guide?.matches(':popover-open')) return; } catch { /* DOMs without native popovers use the dataset. */ }
                // An open panel over the board (run details, the floor resident's conversation) closes first: Escape must not also pause.
                const details = document.querySelector<HTMLDetailsElement>('[data-testid="run-details"][open], [data-testid="floor-resident"][open]');
                if (details) {
                    event.preventDefault();
                    event.stopPropagation();
                    details.open = false;
                    details.querySelector('summary')?.focus();
                    return;
                }
            }
            const target = event.target;
            if (target instanceof HTMLElement) {
                if (target.closest('input, textarea, select') || target.isContentEditable) {
                    return;
                }
            }
            const state = pauseShortcutStateRef.current;
            if (event.key === 'Escape' && useAppStore.getState().view === 'playing' && useAppStore.getState().run?.meteorArmed) {
                event.preventDefault(); useAppStore.getState().armMeteor(); return;
            }
            if (event.key === 'Escape' && state.bombArmed) {
                event.preventDefault();
                setBombArmedFor(null);
                return;
            }
            if (event.key === 'Escape' && state.inscribeTrait) {
                event.preventDefault();
                setInscribeArmed(null);
                return;
            }
            /*
             * The dock's other aimed tools (Peek, Swap, Row, Pin) put down the same way. Escape paused the run over an
             * armed one instead, so a pad's B, which is Escape, could not cancel it (Deck walk, 2026-12-17).
             */
            if (event.key === 'Escape' && useAppStore.getState().view === 'playing') {
                const app = useAppStore.getState();
                if (app.peekModeArmed || app.regionShuffleArmed || app.tileSwapArmed || app.boardPinMode) {
                    event.preventDefault();
                    useAppStore.setState({ boardPinMode: false, peekModeArmed: false, regionShuffleArmed: false, tileSwapArmed: false, tileSwapFirstTileId: null });
                    return;
                }
            }
            if (state.shortcutsHelpOpen) {
                return;
            }
            if (state.abandonRunConfirmOpen) {
                return;
            }
            if (state.runStatus === 'levelComplete' && state.lastLevelResult) {
                return;
            }
            if (state.runStatus === 'paused') {
                // The dialog owns Escape so closing help cannot also resume the board.
                if (event.key === 'Escape') {
                    return;
                }
                event.preventDefault();
                state.resume();
                return;
            }
            if (state.runStatus === 'playing' || state.runStatus === 'memorize' || state.runStatus === 'resolving') {
                event.preventDefault();
                state.pause();
            }
        };
        document.addEventListener('keydown', onKeyDown, true);
        return () => document.removeEventListener('keydown', onKeyDown, true);
    }, [pauseShortcutStateRef, suppressStatusOverlays]);

    /** ? / F1: shortcuts overlay; Escape closes (REF-096). */
    useEffect(() => {
        if (suppressStatusOverlays) {
            return;
        }
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.defaultPrevented || event.repeat) {
                return;
            }
            if (event.altKey || event.ctrlKey || event.metaKey) {
                return;
            }
            const target = event.target;
            if (target instanceof HTMLElement) {
                if (target.closest('input, textarea, select') || target.isContentEditable) {
                    return;
                }
            }
            const state = shortcutsHelpStateRef.current;
            if (state.shortcutsHelpOpen) {
                return;
            }
            if (keyMatchesAction(currentKeyBindings(), 'help', event.code) || event.key === '?') {
                event.preventDefault();
                state.openShortcutsHelp();
            }
        };
        document.addEventListener('keydown', onKeyDown, true);
        return () => document.removeEventListener('keydown', onKeyDown, true);
    }, [shortcutsHelpStateRef, suppressStatusOverlays]);

    useEffect(() => {
        const floorClearedModalBlocksToasts =
            !suppressStatusOverlays &&
            !abandonRunConfirmOpen &&
            run.status === 'levelComplete' &&
            Boolean(run.lastLevelResult);

        const enqueuePending = (ids: AchievementId[]): void => {
            for (const achievementId of ids) {
                if (!pendingAchievementToastIdsRef.current.includes(achievementId)) {
                    pendingAchievementToastIdsRef.current.push(achievementId);
                }
            }
        };

        const emitAchievementToasts = (ids: AchievementId[]): void => {
            if (ids.length === 0) {
                return;
            }
            // No banner over the board (2026-09-30): an unlock is not the player's business mid-floor,
            // and the owner read the stack of them as filler. The results screen lists what a run
            // unlocked; here they are only marked as seen.
            for (const achievementId of ids) {
                seenAchievementToastIdsRef.current.add(achievementId);
            }
        };

        if (floorClearedModalBlocksToasts) {
            if (achievements.length > 0) {
                enqueuePending(achievements);
            }
            return;
        }

        const combined: AchievementId[] = [...pendingAchievementToastIdsRef.current];
        pendingAchievementToastIdsRef.current = [];
        for (const achievementId of achievements) {
            if (!combined.includes(achievementId)) {
                combined.push(achievementId);
            }
        }
        emitAchievementToasts(combined);
    }, [
        abandonRunConfirmOpen,
        achievements,
        run.lastLevelResult,
        run.status,
        reduceMotion,
        suppressStatusOverlays
    ]);

    // The pickup toast went with the rest of the filler over the board (2026-09-30): the score pop
    // on the pair already says what a pickup paid.

    /** Persist `powersFtueSeen` once the player leaves tutorial floors (pair markers no longer needed). */
    useEffect(() => {
        const level = run.board?.level;
        if (level !== undefined && level > TUTORIAL_PAIR_MARKER_MAX_LEVEL && !saveData.powersFtueSeen) {
            runPersistenceInBackground(dismissPowersFtue);
        }
    }, [dismissPowersFtue, run.board?.level, saveData.powersFtueSeen]);

    const distractionHudOn =
        run.activeMutators.includes('distraction_channel') &&
        settingsDistractionChannelEnabled &&
        !reduceMotion &&
        run.status === 'playing';
    const distractionTick = useDistractionChannelTick(distractionHudOn);
    // Publishes how much room the HUD deck and the action dock actually take, so the
    // floating board overlays position against measured chrome instead of each guessing.
    useResponsiveBoardLayout(shellRef, run, shellProfile.layout);
    useFinalPairAutoMatch(run);
    useGameplayChromeClearance({
        dockTestId: 'game-action-dock',
        hudTestId: 'game-hud',
        shellRef
    });
    const { tiltRef: gameFieldTiltRef } = usePlatformTiltField({
        enabled: true,
        reduceMotion,
        surfaceRef: shellRef,
        strength: 1
    });
    const focusDimmedTileIds = useMemo(() => {
        const dimmed = computeFocusDimmedTileIds(run.board, run.status, settingsTileFocusAssist) ?? new Set<string>();
        if (
            onboardingBoardTargetIds.length === 0 ||
            !run.board ||
            (run.status !== 'playing' && run.status !== 'memorize')
        ) {
            return dimmed;
        }
        const targetSet = new Set(onboardingBoardTargetIds);
        const guidedDimmed = run.board.tiles.map((tile) => tile.id).filter((tileId) => !targetSet.has(tileId));
        return new Set([...dimmed, ...guidedDimmed]);
    }, [onboardingBoardTargetIds, run.board, run.status, settingsTileFocusAssist]);
    const stickyBlockedTileId = useMemo((): string | null => {
        const board = run.board;
        if (!board || run.status !== 'playing') {
            return null;
        }
        return getStickyBlockedTileId({
            flippedTileIds: board.flippedTileIds,
            stickyBlockIndex: run.stickyBlockIndex,
            tiles: board.tiles
        });
    }, [run.board, run.status, run.stickyBlockIndex]);
    const mergedPeekTileIds = useMemo(() => {
        const merged = new Set<string>([
            ...run.peekRevealedTileIds,
            ...run.flashPairRevealedTileIds,
            // Lantern light shows faces the same way; it lives in its own field so it never counts as a peek.
            ...(run.lanternLitTileIds ?? []),
            ...(run.realmLitTileIds ?? []),
            // The Chalk Mark (rules 114, `relic-pool-board.ts`): the floor's first card turned keeps its face showing.
            ...chalkMarkedTileIds(run)
        ]);
        return [...merged];
    }, [run.peekRevealedTileIds, run.flashPairRevealedTileIds, run.lanternLitTileIds, run.realmLitTileIds, run.relicPoolFloorState, run.relics, run.board]);
    const allowGambitThirdFlip = run.gambitAvailableThisFloor && !run.gambitThirdFlipUsed;
    const activeSeatLabel = run.passAndPlay
        ? (run.passAndPlay.seats[run.passAndPlay.activeSeatIndex]?.label ?? null)
        : null;
    const chainLost = run.passAndPlay ? describePassAndPlayChainLost(run.passAndPlay) : null;
    const chainLostLabel = chainLost?.label ?? null;
    const chainLostLength = chainLost?.chain ?? 0;

    const gambitThirdPickActive =
        run.status === 'resolving' &&
        allowGambitThirdFlip &&
        (run.board?.flippedTileIds.length ?? 0) === 2;
    /*
     * The two cards of a resolving turn take a tap: the store reads it as "go on now" (a miss held
     * for the Gambit or Undo, `MISS_DECISION_HOLD_MS`, is otherwise a wait of a couple of seconds
     * that nothing on the board would let the player cut short). The flip lock keeps every hidden
     * card shut meanwhile, so only those two become pickable.
     */
    const resolvingPairTappable = run.status === 'resolving' && (run.board?.flippedTileIds.length ?? 0) === 2;
    /*
     * Wait for me on a miss (`isMissHeldForPlayer`): no clock runs, so the board says the turn is
     * waiting and offers Go on, a real button (touch, Tab and Enter, a pad's focus ring).
     */
    const missHeld = isMissHeldForPlayer(run);
    const missHeldUndo = missHeld && Number(run.undoUsesThisFloor) > 0;
    const zoneFlipCapacity = isZoneActive(run) ? runNonNegativeInteger(run.zone?.pairs) * 2 : 0;
    const wideRecallInPlay = run.activeMutators.includes('wide_recall');
    const silhouetteDuringPlay = run.activeMutators.includes('silhouette_twist');
    const nBackMutatorActive = run.activeMutators.includes('n_back_anchor');
    const endlessChapterActive =
        run.gameMode === 'endless' && usesEndlessFloorSchedule(run.gameMode, run.runRulesVersion);
    const nextFloorPreview =
        endlessChapterActive && run.lastLevelResult
            ? pickFloorScheduleEntry(run.runSeed, run.runRulesVersion, run.lastLevelResult.level + 1, run.gameMode)
            : null;
    const nextFloorObjectiveLabel = getFeaturedObjectiveLabel(nextFloorPreview?.featuredObjectiveId ?? null);
    /*
     * The break, on the whole stage. Projected from the latest resolved-turn event rather than a
     * board diff: a break is a chunk counter moving on that event. The pulse lives until a timer
     * marks that event id expired, so two breaks in a row each get their own, and nothing sets
     * state synchronously inside an effect.
     */
    const latestTurnForPulse = getLatestBoardTurnResolvedEvent(run);
    const [expiredPulseEventId, setExpiredPulseEventId] = useState<string | null>(null);
    const pulseEventId = latestTurnForPulse?.eventId ?? null;
    const pulsePairs = latestTurnForPulse
        ? latestTurnForPulse.announcement.chunkPairsBrokenAfter - latestTurnForPulse.announcement.chunkPairsBrokenBefore
        : 0;
    const pulseTier: ChainTier = latestTurnForPulse?.announcement.chainTierAfter ?? 'none';
    // A break with no chain behind it is the pop: it pulses too, softly, so a match never reads as
    // two tiles going grey while four more vanish for no reason.
    const turnPulseTier: ChainTier | 'pop' | 'none' =
        latestTurnForPulse && pulsePairs > 0 && expiredPulseEventId !== pulseEventId
            ? pulseTier === 'none'
                ? 'pop'
                : pulseTier
            : 'none';
    // A Hold released this turn (DGE-008) is a break without a turn: the room flashes at its size.
    const release = run.lastHoldRelease;
    const releasedNow = release != null && release.level === run.board?.level && release.turn === runNonNegativeInteger(run.turnsThisFloor);
    const breakPulseTier: ChainTier | 'pop' | 'none' = releasedNow ? holdReleasePulseTier(release.pairs) : turnPulseTier;
    const breakPulseKey = releasedNow ? `release:${release.level}:${runNonNegativeInteger(run.holdsReleasedThisFloor)}` : pulseEventId;
    /*
     * The turn that carried the run into Fever, if the latest one did. The scene flashes on it, so
     * the top of the meter is an arrival rather than the end of a ramp; it clears as soon as a
     * later turn lands, which is what keeps a run sitting at Fever from strobing.
     */
    // The combo heat (`combo-heat-rules.ts`): the stage every surface below reads, once per render.
    const comboHeatLevelsNow = comboHeatLevels(run.stats.currentStreak);
    // The run's temper (`comboHeatThemeForSeed`): the element its heat burns in, rolled from the seed.
    const comboTemper = comboHeatThemeForRun(run);
    /*
     * The stage the latest turn reached (`comboStageReached`): the rank-up stamp and its sting
     * are keyed to that turn, so a run that opens already Blazing shows nothing until it climbs.
     */
    const comboStageReachedNow = latestTurnForPulse
        ? comboStageReached(latestTurnForPulse.announcement.currentStreakBefore, latestTurnForPulse.announcement.currentStreakAfter)
        : null;
    const comboStageKey = comboStageReachedNow && latestTurnForPulse ? `stage:${latestTurnForPulse.eventId}` : null;
    /*
     * The screen stamps (`screenCallouts.ts`): what the latest turn earned - a rank, a lost
     * combo, the last miss, a banked one, a pickup - plus every store purchase made on this
     * screen. The latest event replaces the stamp, consuming sibling keys without a queue. The
     * turn's set is recomputed freely and the
     * purchases are accumulated on the count going up, never re-derived from a restore.
     */
    const purchaseCallouts = usePurchaseCallouts(run.storePurchases);
    const zoneCallouts = useZoneCallouts(run);
    const repriseCallouts = useRepriseCallouts(run);
    const cashInCallouts = useCashInCallouts(run);
    const realmCallouts = useRealmCallouts(run);
    const voidCallouts = useVoidCallouts(run);
    const colossusCallouts = useColossusCallouts(run);
    const hourglassCallouts = useHourglassCallouts(run);
    // The realm on every face-down card (`RealmAmbientBackPlane`), and its strength by the realm's severity.
    const ambienceRealm = run.status === 'playing' || run.status === 'resolving' || run.status === 'memorize' ? runRealmId(run) : null;
    const ambienceSecondary = runRealmSecondaryId(run);
    const ambienceStrength = REALM_AMBIENCE_STRENGTH[runRealmSeverity(run)] ?? 0.8;
    useEffect(() => {
        setRealmAmbience({ realm: ambienceRealm, secondary: ambienceSecondary, strength: ambienceRealm ? ambienceStrength : 0 });
    }, [ambienceRealm, ambienceSecondary, ambienceStrength]);
    useEffect(() => () => setRealmAmbience({ realm: null, secondary: null, strength: 0 }), []);
    // The realm heard between its strikes (`realmAmbientBed.ts`): rain, wind, fire, rumble, leaves.
    useEffect(() => {
        setRealmAmbientBed(ambienceRealm, ambienceStrength, shuffleSfxGain);
    }, [ambienceRealm, ambienceStrength, shuffleSfxGain]);
    useEffect(() => () => setRealmAmbientBed(null, 0, 0), []);
    // The realm's events reach the cards they name (`realmCardMotion.ts`); the one a run opened on is not replayed.
    const realmEvent = run.lastRealmEvent ?? null;
    const realmEventKey = ambienceRealm ? realmEvent?.key ?? null : null;
    const seenRealmEventKey = useRef<string | null | undefined>(undefined);
    useEffect(() => {
        if (seenRealmEventKey.current === undefined) {
            seenRealmEventKey.current = realmEventKey;
            return;
        }
        if (!realmEventKey || realmEventKey === seenRealmEventKey.current || !realmEvent) return;
        seenRealmEventKey.current = realmEventKey;
        pulseRealmEvent(realmEvent);
    }, [realmEventKey, realmEvent]);
    useEffect(() => () => pulseRealmEvent(null), []);
    const leavingRealm = useLeavingRealm(ambienceRealm);
    // The sway on the leaning suit's backs (`realm-sway-rules.ts`), from two pairs, so a single match is not a signal.
    const swayLead = ambienceRealm ? leadingSway(runRealmSway(run), ambienceRealm) : null;
    const swaySuit = swayLead && swayLead.pairs >= 2 ? swayLead.suit : null;
    const swayRealm = swaySuit ? swayLead!.realm : null;
    const swayProgress = swaySuit ? Math.min(1, swayLead!.pairs / REALM_SWAY_TIP) : 0;
    useEffect(() => {
        setRealmSwayLean(swaySuit && swayRealm ? { suit: swaySuit, realm: swayRealm, progress: swayProgress } : null);
    }, [swaySuit, swayRealm, swayProgress]);
    useEffect(() => () => setRealmSwayLean(null), []);
    // The latest miss on the journal: the black hole and the return from it both read it (`sceneMood.ts`).
    const latestLossEvent = useMemo(
        () => latestMissEvent(
            (Array.isArray(run.gameplayEventJournal) ? run.gameplayEventJournal : []).filter(
                (event): event is BoardTurnResolvedEvent => (event as { type?: string }).type === 'board.turn_resolved'
            )
        ),
        [run.gameplayEventJournal]
    );
    const voidReturnKey = voidReturnKeyFor(run, latestLossEvent);
    const screenCallouts = useMemo(
        () => [
            ...deriveTurnCallouts(latestTurnForPulse, missesLeft(run), comboTemper),
            ...(voidReturnKey
                ? [{ key: voidReturnKey, kind: 'temper' as const, size: 'minor' as const, tone: 'gold' as const, title: tr.s('BACK FROM THE VOID'), sub: tr.s('The room is yours again') }]
                : []),
            ...purchaseCallouts,
            ...zoneCallouts,
            ...repriseCallouts,
            ...cashInCallouts,
            ...realmCallouts,
            ...voidCallouts,
            ...colossusCallouts,
            ...hourglassCallouts
        ],
        // The bank is read for the turn that just resolved; a later grant is its own turn.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [latestTurnForPulse, purchaseCallouts, comboTemper, voidReturnKey, zoneCallouts, repriseCallouts, cashInCallouts, realmCallouts, voidCallouts, colossusCallouts, hourglassCallouts]
    );
    // What the player got (a pickup, a prize, a purchase) is an item drop (`itemDropFeed.ts`), not a stamp.
    const stampCallouts = useMemo(() => screenCallouts.filter((callout) => !callout.drop), [screenCallouts]);
    const playDropSting = useCallback((drop: ItemDrop) => playItemDropSfx(shuffleSfxGain, drop.rarity), [shuffleSfxGain]);
    const feverArrivalKey =
        latestTurnForPulse &&
        latestTurnForPulse.announcement.chainTierAfter === 'fever' &&
        latestTurnForPulse.announcement.chainTierBefore !== 'fever'
            ? `fever:${latestTurnForPulse.eventId}`
            : null;
    useEffect(() => {
        if (comboStageKey === null || comboStageReachedNow === null) {
            return;
        }
        playComboStageSfx(shuffleSfxGain, comboHeatStageIndex(comboStageReachedNow));
        // The sting is the stamp's, once per turn that reached a stage; the gain is read as it is.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [comboStageKey]);
    useEffect(() => {
        if (pulseEventId === null || pulsePairs <= 0) {
            return undefined;
        }
        /*
         * The pad shakes with the stage: same event, same tier, once. Reduce motion turns it off.
         * A turn that also carried the run into Fever adds the arrival on top — longer and softer
         * than the break under it, because the break is the hit and the arrival is the pad holding
         * on to it. Both are keyed to the same event, so neither can fire twice for one turn.
         */
        rumbleForBreak(pulseTier, reduceMotion);
        if (feverArrivalKey !== null) {
            rumbleForFeverArrival(reduceMotion);
        }
        const clear = window.setTimeout(
            () => setExpiredPulseEventId(pulseEventId),
            pulseTier === 'fever' ? FEVER_BREAK_PULSE_MS : BREAK_PULSE_MS
        );
        return () => window.clearTimeout(clear);
    }, [feverArrivalKey, pulseEventId, pulsePairs, pulseTier, reduceMotion]);

    /*
     * The last pair is its own moment. The board holds for a breath after it resolves, so the
     * finish is louder than anything before it, and then the floor-clear beat settles over the
     * stage. Keyed by the floor that was just cleared: a screen that opens already complete
     * — a resumed save, a replayed floor — has no last pair to hold for and shows the beat
     * now; reduced motion skips the hold, since a delay with nothing moving is just latency.
     */
    const floorClearKey = `${run.runSeed}:${run.lastLevelResult?.level ?? 'none'}`;
    const [travelKey, setTravelKey] = useState<string | null>(null);
    // The stop (rules 100, `snowball-relic-rules.ts`): the floor-clear key it opened on.
    const [storeKey, setStoreKey] = useState<string | null>(null);
    // The self-guided playtest (ST-8, `playtest-answers.ts`): R6 asked after the beat, R4 before the shelf opens.
    const [playtestFloorKey, setPlaytestFloorKey] = useState<string | null>(null);
    const [playtestStopKey, setPlaytestStopKey] = useState<string | null>(null);
    const [purseReplaceOpen, setPurseReplaceOpen] = useState(false);
    // Carve's direction picker (`carve-rules.ts`): open from the dock, the arrow keys or a swipe pick a way.
    const [carvePickerOpen, setCarvePickerOpen] = useState(false);
    useEffect(() => {
        if (!carvePickerOpen) return;
        const ways: Record<string, CarveDirection> = { ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left' };
        const onKey = (event: KeyboardEvent): void => {
            const way = ways[event.key];
            if (!way) return;
            event.preventDefault();
            setCarvePickerOpen(false);
            useAppStore.getState().carve(way);
        };
        // A swipe picks a way too, for a touch screen (`carveSwipe.ts`); a tap still lands on the picker's buttons.
        let start: { x: number; y: number } | null = null;
        const onDown = (event: PointerEvent): void => {
            start = { x: event.clientX, y: event.clientY };
        };
        const onUp = (event: PointerEvent): void => {
            const way = start ? carveSwipeDirection(event.clientX - start.x, event.clientY - start.y) : null;
            start = null;
            if (!way) return;
            event.preventDefault();
            setCarvePickerOpen(false);
            useAppStore.getState().carve(way);
        };
        window.addEventListener('keydown', onKey, true);
        window.addEventListener('pointerdown', onDown, true);
        window.addEventListener('pointerup', onUp, true);
        return () => {
            window.removeEventListener('keydown', onKey, true);
            window.removeEventListener('pointerdown', onDown, true);
            window.removeEventListener('pointerup', onUp, true);
        };
    }, [carvePickerOpen]);
    const [floorClearShownAtMount] = useState(() => (run.status === 'levelComplete' ? floorClearKey : null));
    const [floorClearReleasedKey, setFloorClearReleasedKey] = useState<string | null>(null);
    const floorClearBeatShown =
        run.status === 'levelComplete' &&
        Boolean(run.lastLevelResult) &&
        !suppressStatusOverlays &&
        (reduceMotion || floorClearShownAtMount === floorClearKey || floorClearReleasedKey === floorClearKey);
    useEffect(() => {
        if (run.status !== 'levelComplete' || reduceMotion) {
            return undefined;
        }
        const timer = window.setTimeout(() => setFloorClearReleasedKey(floorClearKey), LAST_PAIR_HOLD_MS);
        return () => window.clearTimeout(timer);
    }, [run.status, reduceMotion, floorClearKey]);
    /*
     * No screen between floors (thesis §41.4). The beat is read, and the next board builds on the
     * same surface: the store's continuation runs on its own once the beat has had its time. It
     * keeps its own guard - a run that is no longer at levelComplete ignores it - so a beat that
     * was cut short by anything else is harmless.
     */
    // The Warden's clear asks before it goes on (DGE-006): take the win, or descend into Endless.
    const wardenChoiceOpen = run ? awaitsWardenChoice(run) : false;
    // The doors before an act boss (DGE-026): after the beat the player picks the way in, and the boss pays by it.
    const travelDue = run.status === 'levelComplete' && (run.realmDoors?.length ?? 0) > 0 && !run.nextRealm && !isPassAndPlayRun(run.passAndPlay);
    const travelOpen = travelDue && travelKey === floorClearKey;
    // Every third floor from rules 100 the beat gives way to the stop; Descend there goes on, through the doors if they are due.
    const storeDue = run.status === 'levelComplete' && (run.runRulesVersion ?? 0) >= SNOWBALL_RELICS_FROM && isStoreStopFloor(run.lastLevelResult?.level) && !isPassAndPlayRun(run.passAndPlay) && !wardenChoiceOpen;
    const storeOpen = storeDue && storeKey === floorClearKey && travelKey !== floorClearKey;
    // The store stop's sting and an act boss's (authored cues; the owner's call: this line is their only call site).
    useAuthoredStings({ storeOpen, level: run.board?.level ?? null, rulesVersion: run.runRulesVersion, playing: run.status === 'playing' || run.status === 'resolving', sfxGain: shuffleSfxGain });
    const leaveStore = (): void => {
        if (travelDue) setTravelKey(floorClearKey);
        else continueToNextLevel();
    };
    const playtestOn = playtestModeOn(saveData) && !isPassAndPlayRun(run.passAndPlay);
    const clearedFloor = run.lastLevelResult?.level ?? 0;
    const playtestFloorDue =
        playtestOn &&
        run.status === 'levelComplete' &&
        shouldAskFloorQuestion(clearedFloor, heldRelicIds(run).length) &&
        !playtestFloorAnswersOf(run).some((answer) => answer.floor === clearedFloor);
    const playtestFloorOpen = playtestFloorDue && playtestFloorKey === floorClearKey;
    const playtestPredictOpen = playtestOn && storeOpen && playtestStopKey !== floorClearKey;
    const finishPlaytestPredictions = useCallback(() => setPlaytestStopKey(floorClearKey), [floorClearKey]);
    const answerPlaytestFloor = (answer: PlaytestFloorAnswer): void => {
        useAppStore.getState().answerPlaytestFloor(answer);
        if (storeDue) setStoreKey(floorClearKey);
        else if (travelDue) setTravelKey(floorClearKey);
        else continueToNextLevel();
    };
    useEffect(() => {
        if (!floorClearBeatShown || abandonRunConfirmOpen || wardenChoiceOpen || travelKey === floorClearKey || storeKey === floorClearKey || playtestFloorKey === floorClearKey) {
            return undefined;
        }
        // The beat is given its time in *rendered* frames, not on the wall clock. A phone building
        // the next board's WebGL scene (or a headless test runner) can block the main thread for
        // seconds right after the clear; a timer started at mount would run out inside that block
        // and the beat would be gone before anyone saw it. Only frames that arrive at a rendering
        // cadence count, and a stalled tab is capped so the run can never hang on the beat.
        let elapsed = 0;
        let last: number | null = null;
        let frame = 0;
        const afterBeat = playtestFloorDue
            ? () => setPlaytestFloorKey(floorClearKey)
            : storeDue
              ? () => setStoreKey(floorClearKey)
              : travelDue
                ? () => setTravelKey(floorClearKey)
                : continueToNextLevel;
        // Dev only: the fit contract holds the beat to measure it, rather than racing its 1.6s.
        const held = (): boolean =>
            import.meta.env.DEV && (window as Window & { __e2eHoldFloorClearBeat?: boolean }).__e2eHoldFloorClearBeat === true;
        const tick = (now: number) => {
            if (held()) {
                last = now;
                frame = window.requestAnimationFrame(tick);
                return;
            }
            if (last !== null) {
                elapsed += Math.min(now - last, FLOOR_CLEAR_BEAT_FRAME_CAP_MS);
            }
            last = now;
            if (elapsed >= FLOOR_CLEAR_BEAT_MS) {
                // The next floor's faces are still uploading: hold the clear on its stamp a little
                // rather than freeze the new floor's first frames (`nextFloorWarmupState.ts`).
                if (isNextFloorWarmupPending() && elapsed < FLOOR_CLEAR_BEAT_MS + NEXT_FLOOR_WARMUP_HOLD_CAP_MS) {
                    setNextFloorWarmupHurried(true);
                    frame = window.requestAnimationFrame(tick);
                    return;
                }
                afterBeat();
                return;
            }
            frame = window.requestAnimationFrame(tick);
        };
        frame = window.requestAnimationFrame(tick);
        let safety = 0;
        const armSafety = (): void => {
            safety = window.setTimeout(() => {
                if (held()) {
                    armSafety();
                    return;
                }
                window.cancelAnimationFrame(frame);
                afterBeat();
            }, FLOOR_CLEAR_BEAT_STALL_CAP_MS);
        };
        armSafety();
        return () => {
            window.cancelAnimationFrame(frame);
            window.clearTimeout(safety);
        };
    }, [floorClearBeatShown, floorClearKey, abandonRunConfirmOpen, continueToNextLevel, wardenChoiceOpen, travelDue, travelKey, storeDue, storeKey, playtestFloorDue, playtestFloorKey]);

    /*
     * The stamp's exit. The beat used to vanish in one frame as the next board arrived (recorded
     * 2026-10-16: "FLOOR 1 CLEARED +550" on one frame, an empty room on the next); the last stamp
     * is kept for FLOOR_CLEAR_BEAT_EXIT_MS and lifts away while the next floor deals in.
     */
    const shownFloorClearRef = useRef<{ result: LevelResult; personalBest: boolean } | null>(null);
    const [leavingFloorClear, setLeavingFloorClear] = useState<{ result: LevelResult; personalBest: boolean } | null>(null);
    if (floorClearBeatShown && run.lastLevelResult) {
        shownFloorClearRef.current = {
            result: run.lastLevelResult,
            personalBest: run.achievementsEnabled && run.lastLevelResult.level > profileDeepestFloor(saveData)
        };
    }
    useEffect(() => {
        if (floorClearBeatShown) {
            setLeavingFloorClear(null);
            return undefined;
        }
        const last = shownFloorClearRef.current;
        if (!last || reduceMotion) return undefined;
        shownFloorClearRef.current = null;
        setLeavingFloorClear(last);
        const timer = window.setTimeout(() => setLeavingFloorClear(null), FLOOR_CLEAR_BEAT_EXIT_MS);
        return () => window.clearTimeout(timer);
    }, [floorClearBeatShown, reduceMotion]);

    const nextFloorIdentity = nextFloorPreview
        ? getFloorIdentityContract({
              floorTag: nextFloorPreview.floorTag,
              floorArchetypeId: nextFloorPreview.floorArchetypeId,
              mutators: nextFloorPreview.mutators,
              featuredObjectiveLabel: nextFloorObjectiveLabel
          })
        : null;
    const nextFloorChapterIdentity = nextFloorPreview ? getFloorChapterIdentity(nextFloorPreview) : null;
    const nextFloorMutatorNames =
        nextFloorPreview && nextFloorPreview.mutators.length > 0
            ? nextFloorPreview.mutators.map((id) => MUTATOR_CATALOG[id]?.title ?? id).join(', ')
            : tr.s('No mutators');
    const nextFloorMutatorLabels =
        nextFloorChapterIdentity?.actTitle && nextFloorChapterIdentity.biomeTitle
            ? `${nextFloorChapterIdentity.actTitle} - ${nextFloorChapterIdentity.biomeTitle} - ${nextFloorMutatorNames}.${
                  nextFloorChapterIdentity.routePreview ? ` ${nextFloorChapterIdentity.routePreview}` : ''
              }`
            : nextFloorMutatorNames;
    const nextFloorSignalRows: NextFloorSignalRow[] = [];
    if (nextFloorPreview) {
        nextFloorSignalRows.push({
            id: 'next-floor',
            label: tr.s('Floor'),
            value: nextFloorPreview.title ?? tr.s('Next floor'),
            detail:
                nextFloorChapterIdentity?.actTitle && nextFloorChapterIdentity.biomeTitle
                    ? `${nextFloorChapterIdentity.actTitle} - ${nextFloorChapterIdentity.biomeTitle}`
                    : null,
            tone: 'route'
        });
        if (nextFloorObjectiveLabel) {
            nextFloorSignalRows.push({
                id: 'next-objective',
                label: tr.s('Objective'),
                value: nextFloorObjectiveLabel,
                detail: tr.s('Featured payout target'),
                tone: 'reward'
            });
        }
        nextFloorSignalRows.push({
            id: 'next-pressure',
            label: tr.s('Pressure'),
            value: nextFloorMutatorNames,
            detail: nextFloorChapterIdentity?.routePreview ?? nextFloorMutatorLabels,
            tone: nextFloorPreview.mutators.length > 0 ? 'pressure' : 'neutral'
        });
        if (nextFloorIdentity) {
            nextFloorSignalRows.push({
                id: 'next-counterplay',
                label: tr.s('Counterplay'),
                value: nextFloorIdentity.label,
                detail: nextFloorIdentity.counterplaySentence,
                tone: 'counterplay'
            });
        }
    }

    // Passed as just the journal, which is all the projector reads. Handing it the whole
    // run made the memo's real dependency the run object, so it recomputed on every state
    // change and the compiler could not preserve the memoization at all.
    // Every feedback event the journal has produced, not just the latest: one command can raise
    // several, and the live region announces them together as one line for that command.
    const typedGameplayFeedback = useMemo(
        () => projectGameplayFeedback(gameplayEventJournal),
        [gameplayEventJournal]
    );
    /*
     * The pass, said out loud. The banner on the board reaches whoever is looking at the screen;
     * the person the device is going to may not be, and a player using a screen reader has no
     * banner at all. Announced only on a change, so the opening seat does not repeat itself.
     */
    const announcedSeatRef = useRef<string | null>(null);

    const {
        message: politeHudAnnouncement,
        queuePoliteAnnouncement
    } = useHudPoliteLiveAnnouncement({
        boardTurnEvent: typedBoardTurnEvent,
        gameplayFeedback: typedGameplayFeedback,
        boardLevel: run.board?.level ?? null,
        shuffleCharges: run.shuffleCharges,
        regionShuffleCharges: run.regionShuffleCharges,
        stickyBlockIndex: run.stickyBlockIndex,
        recallFocus: run.recallFocus,
        recallFocusMax: RECALL_FOCUS_MAX,
        recallMatchesThisFloor: run.recallMatchesThisFloor,
        recallMistakesThisFloor: run.recallMistakesThisFloor,
        recallBonusScoreThisFloor: run.recallBonusScoreThisFloor,
        forgottenTileCountThisFloor: run.forgottenTileIdsThisFloor.length,
        gambitThirdPickActive,
        gambitOpportunityFlippedIds:
            gambitThirdPickActive && run.board ? run.board.flippedTileIds : null,
        reduceMotion
    });

    // R3F commits separately from the dock. A stable callback reads the current arm state even
    // when a fast card click reaches a canvas frame from before the Bomb button was pressed.
    const bombPickState = useLatestRef({ bombArmed, bombChoices, run, inscribeTrait, inscribeChoices });
    const handleTileSelect = useCallback((tileId: string): void => {
        const { bombArmed, bombChoices, run, inscribeTrait, inscribeChoices } = bombPickState.current;
        const state = useAppStore.getState();
        if (state.run?.meteorArmed) { state.useMeteor(tileId); return; }
        // An Inscription marks the picked card's pair (`trait-charge-rules.ts`).
        if (inscribeTrait && state.run === run) {
            if (!inscribeChoices.includes(tileId)) return;
            state.useInscribe(tileId, inscribeTrait);
            setInscribeArmed(null);
            return;
        }
        if (bombArmed && state.run === run) {
            if (!bombChoices.includes(tileId)) return;
            state.pressTile(tileId);
            const afterFlip = useAppStore.getState();
            if (afterFlip.run && bombTargetTileId(afterFlip.run) === tileId) {
                afterFlip.useBomb();
                setBombArmedFor(null);
            }
            return;
        }
        state.pressTile(tileId);
    }, [bombPickState]);

    useEffect(() => {
        if (activeSeatLabel === null) {
            announcedSeatRef.current = null;
            return;
        }
        if (announcedSeatRef.current === activeSeatLabel) {
            return;
        }
        const opening = announcedSeatRef.current === null;
        announcedSeatRef.current = activeSeatLabel;
        if (!opening) {
            queuePoliteAnnouncement(
                PASS_AND_PLAY_COPY.handoffAnnouncement(
                    activeSeatLabel,
                    chainLostLabel !== null && chainLostLength > 0 ? { chain: chainLostLength, label: chainLostLabel } : null
                ),
                {
                    dedupeKey: 'pass-and-play-turn'
                }
            );
        }
    }, [activeSeatLabel, chainLostLabel, chainLostLength, queuePoliteAnnouncement]);

    // The Colossus's turn, said once per turn of the fight (`colossusBeat.ts`); the one a run opened on is not replayed.
    const colossus = run.board?.colossus ?? null;
    const colossusEvent = colossus && run.lastColossusEvent?.key.startsWith(`colossus:${run.board?.level}:`) ? run.lastColossusEvent : null;
    const colossusEventKey = colossusEvent?.key ?? null;
    const saidColossusKey = useRef<string | null | undefined>(undefined);
    useEffect(() => {
        if (saidColossusKey.current === undefined) {
            saidColossusKey.current = colossusEventKey;
            return;
        }
        if (!colossusEventKey || colossusEventKey === saidColossusKey.current || !colossusEvent || !colossus) return;
        saidColossusKey.current = colossusEventKey;
        queuePoliteAnnouncement(colossusBeatLine(colossusEvent, colossus.status === 'standing' ? colossusElement(colossus) : null, colossus.form === 'fixed'), { dedupeKey: colossusEventKey });
    }, [colossusEventKey, colossusEvent, colossus, queuePoliteAnnouncement]);

    // The board as the player can see it (`player-visible-board.ts`): no face-down card shows what
    // marks its pair (a pickup, a trait, an odd card). Everything that draws or describes a card reads it.
    // The Cartographer's study window charts the lower deck's elements (`cartographer-rules.ts`).
    const chartBeneath = run.status === 'memorize' && isCartographerFloor(run.board);
    const visibleBoard = useMemo(() => (run.board ? playerVisibleBoard(run.board, { chartBeneath }) : null), [run.board, chartBeneath]);
    // The odd cards' key, and the Hourglass said once when it is caught or runs out (`oddCardBeat.ts`).
    const boardTilesForLegend = run.board?.tiles;
    // The looking glass keeps its clock in the same key: the board cannot show when it will turn.
    const glassClock = run.activeMutators.includes('looking_glass') ? lookingGlassMatchesUntilTurn(runNonNegativeInteger(run.matchResolutionsThisFloor)) : null;
    // The Fold heads the key while the floor is two rooms (`board-fold-rules.ts`).
    const boardFolded = run.board?.fold != null;
    // Layers too, while anything waits beneath (`board-layers-rules.ts`).
    const boardLayered = run.board?.beneath?.some(Boolean) === true;
    const oddCardEntries = useMemo(
        () => [
            ...(boardFolded ? [FOLD_LEGEND_ENTRY] : []),
            ...(boardLayered ? [LAYERS_LEGEND_ENTRY] : []),
            ...oddCardLegend(boardTilesForLegend ?? []),
            ...(glassClock === null ? [] : [lookingGlassLegendEntry(glassClock)])
        ],
        [boardFolded, boardLayered, boardTilesForLegend, glassClock]
    );
    const hourglassEvent = run.lastHourglassEvent?.key.startsWith(`hourglass:${run.board?.level}:`) ? run.lastHourglassEvent : null;
    const hourglassEventKey = hourglassEvent?.key ?? null;
    const saidHourglassKey = useRef<string | null | undefined>(undefined);
    useEffect(() => {
        if (saidHourglassKey.current === undefined) {
            saidHourglassKey.current = hourglassEventKey;
            return;
        }
        if (!hourglassEventKey || hourglassEventKey === saidHourglassKey.current || !hourglassEvent) return;
        saidHourglassKey.current = hourglassEventKey;
        queuePoliteAnnouncement(hourglassAnnouncement(hourglassEvent), { dedupeKey: hourglassEventKey });
    }, [hourglassEventKey, hourglassEvent, queuePoliteAnnouncement]);
    // The Hold's words (`holdBeat.ts`): its start, a miss halving it, and the release, each said once.
    const lastHoldFields = useRef<Parameters<typeof holdBeat>[1] | null>(null);
    const { board: holdBoard, holding, heldSeedIds, holdsReleasedThisFloor } = run;
    useEffect(() => {
        const fields = { board: holdBoard, holding, heldSeedIds, holdsReleasedThisFloor };
        const beat = holdBeat(lastHoldFields.current, fields);
        lastHoldFields.current = fields;
        if (beat) queuePoliteAnnouncement(beat.line, { dedupeKey: beat.key });
    }, [holdBoard, holding, heldSeedIds, holdsReleasedThisFloor, queuePoliteAnnouncement]);

    // The Warden's two rules hang in the crown for the whole floor (DGE-005): the caption that also says
    // them is for screen readers only, so this is where a player sees them before the first flip.
    const wardenRulesShown = isWardenFloor(run.board);
    const keeperRulesShown = isKeeperFloor(run.board) && (run.runRulesVersion ?? 0) >= KEEPER_RULES_FROM;
    const cartographerRulesShown = isCartographerFloor(run.board) && (run.runRulesVersion ?? 0) >= CARTOGRAPHER_RULES_FROM;
    const spiralRulesShown = spiralHolds(run, run.board);
    // The dungeon learns you (`learned-rule-rules.ts`): the floor's told rule, from the study window on.
    const learnedRule = run.learnedRule ?? null;
    // The Depths (`depth-rules.ts`): the run's Depth and the rung it adds, named before the first flip.
    const depthShown = depthRung(run);
    // The Dread spends (`dread-composition-rules.ts`): what it bought on this floor.
    const dreadBought = run.dreadBought ?? null;
    // The verb staircase (`verb-staircase-rules.ts`): the verb this floor brings, told until the floor ends.
    const verbArriving = verbArrivingOn(run);
    // A run's omen (`run-signature-rules.ts`): the deep family that walks this run's Gate, told the floor it first shows.
    const omensTold = gateOmensToldOn(run);
    // A floor's match rule (`match-rule-rules.ts`): what makes a pair here, told the whole floor.
    const matchRuleTold = run.board?.matchRule ?? null;
    // Triples: while two of a three wait face up, the crown says what the turn wants.
    const tripleWaiting = pendingTripleKey(run.board) != null;
    const boardCrownShown =
        !suppressStatusOverlays && run.status !== 'levelComplete' && (colossus !== null || oddCardEntries.length > 0 || wardenRulesShown || keeperRulesShown || cartographerRulesShown || spiralRulesShown || learnedRule != null || depthShown != null || dreadBought != null || verbArriving != null || omensTold.length > 0 || matchRuleTold != null || canFlurryGrab(run) || liveCarve(run) != null);
    // A callback ref, so a crown the screen mounts anew is placed too, not only the first one.
    const [boardCrown, setBoardCrown] = useState<HTMLDivElement | null>(null);
    // The crown hangs from the HUD's lower edge, wherever the HUD's own layout has put that, and
    // under the memorize heading while it shows: that heading hangs below the HUD's own box, and a
    // floor's notices sat over "Memorize · 3" (2026-11-03, the playtest's floor 5).
    const memorizeHeadShown = run.status === 'memorize';
    useLayoutEffect(() => {
        const crown = boardCrown;
        const hud = shellRef.current?.querySelector<HTMLElement>('[data-testid="game-hud"]');
        if (!boardCrownShown || !crown || !hud) return undefined;
        const place = (): void => {
            const parent = (crown.offsetParent as HTMLElement | null)?.getBoundingClientRect();
            const memorizeHead = memorizeHeadShown ? shellRef.current?.querySelector('[data-testid="hud-memorize"]') : null;
            const bottom = Math.max(hud.getBoundingClientRect().bottom, memorizeHead?.getBoundingClientRect().bottom ?? 0);
            const top = `${Math.max(0, Math.round(bottom - (parent?.top ?? 0) + 4))}px`;
            if (crown.style.top === top) return;
            crown.style.top = top;
            // A move is not a resize: the board's fit hears it here, or it keeps the crown's old place
            // and the notices sit over the top row (2026-11-03, the playtest's floors 9 and 17).
            crown.dispatchEvent(new Event(BOARD_CROWN_PLACED_EVENT, { bubbles: true }));
        };
        place();
        if (typeof ResizeObserver === 'undefined') return undefined;
        const observer = new ResizeObserver(place);
        observer.observe(hud);
        const memorizeHead = memorizeHeadShown ? shellRef.current?.querySelector('[data-testid="hud-memorize"]') : null;
        if (memorizeHead) observer.observe(memorizeHead);
        return () => observer.disconnect();
    }, [boardCrown, boardCrownShown, memorizeHeadShown]);

    const showForgivenessHint = Boolean(
        run.board &&
            run.board.level <= 3 &&
            (run.status === 'memorize' || run.status === 'playing') &&
            run.board.matchedPairs === 0 &&
            run.stats.tries === 0
    );
    useEffect(() => {
        let active = true;
        if (showTutorialPairMarkers && showForgivenessHint && !compactTouchChrome) {
            queueMicrotask(() => {
                if (active) {
                    setRulesHintsExpanded(true);
                }
            });
        }
        return () => {
            active = false;
        };
    }, [compactTouchChrome, showForgivenessHint, showTutorialPairMarkers]);

    const hiddenTileCount = run.board?.tiles.filter((tile) => tile.state === 'hidden').length ?? 0;
    const tileSwapDisabled = Boolean(
        run.activeContract?.noShuffle ||
            peekModeArmed ||
            !run.board ||
            run.board.flippedTileIds.length > 0 ||
            hiddenTileCount < 2 ||
            run.regionShuffleCharges < 1
    );
    const tileSwapPowerVisualActive = run.status === 'playing' && tileSwapArmed && !tileSwapDisabled;
    const {
        peekEligibleTileIds,
        peekPowerVisualActive,
        pinModeBoardHintActive,
        shiftingSpotlightActive,
        tileSwapEligibleTileIds
    } = useGameScreenPowerTileHints({
        boardPinMode,
        mergedPeekTileIds,
        peekModeArmed,
        run,
        tileSwapPowerVisualActive
    });

    /*
     * What the room has become (`sceneMood.ts`): the temper grades it, a great combo's death
     * collapses it into the void for the floor.
     */
    // What the run just paid: a floor's gold on its clear (keyed by the floor), or the last purchase.
    const lastPurchase = purchaseCallouts[purchaseCallouts.length - 1] ?? null;
    const scenePayout =
        lastPurchase
            ? { key: lastPurchase.key, gold: 6 }
            : run.status === 'levelComplete' && (run.lastLevelResult?.goldEarned ?? 0) > 0
              ? { key: `clear:${floorClearKey}`, gold: run.lastLevelResult?.goldEarned ?? 0 }
              : null;
    const sceneMood = useMemo(
        () => deriveSceneMood({
            combo: run.stats.currentStreak,
            latestLoss: latestLossEvent,
            latestTurn: latestTurnForPulse,
            missesLeft: missesLeft(run),
            payout: scenePayout,
            run,
            storeOpen: false,
            temper: comboTemper
        }),
        // The payout is read by its key and gold; the object is rebuilt each render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [run, comboTemper, latestLossEvent, latestTurnForPulse, scenePayout?.key, scenePayout?.gold]
    );

    // The room the next floor opens in, decoded by the scene while this one's clear plays.
    const nextRoomDoor = run.status === 'levelComplete' ? nextFloorRealmDoor(run) : null;
    // An act boss's floor opens in the boss's room (DGE-030): decode it too when the next floor is one.
    const nextLevel = (run.board?.level ?? 0) + 1;
    const nextBossRoom = run.status === 'levelComplete' && isActBossLevel(nextLevel, run.runRulesVersion) ? BOSS_ROOM_BY_ACT[descentActForLevel(nextLevel, run.runRulesVersion).id] ?? null : null;
    const nextRoomPrimeKey = `${nextRoomDoor ? `${nextRoomDoor.realmId}:${nextRoomDoor.confluence ?? ''}` : ''}:${nextBossRoom ?? ''}`;
    const nextRoomPrime = useMemo(
        () => [...(nextRoomDoor ? [nextRoomDoor.realmId, ...(nextRoomDoor.confluence ? [nextRoomDoor.confluence] : [])] : []), ...(nextBossRoom ? [nextBossRoom] : [])].flatMap((room) => realmRoomPlateUrls(room)),
        // Keyed by the door, which is all the list depends on.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [nextRoomPrimeKey]
    );

    if (!run.board) {
        return null;
    }
    const shuffleDisabled = !canShuffleBoard(run);
    // A row needs different hidden faces to be worth shuffling, so the button is only live when at least
    // one row on the board qualifies — otherwise the press would spend a charge on nothing.
    const rowCount = Math.ceil(run.board.tiles.length / run.board.columns);
    const hasShufflableRow =
        canRegionShuffle(run) &&
        Array.from({ length: rowCount }, (_unused, row) => row).some((row) => canRegionShuffleRow(run, row));
    const rowShuffleDisabled = !hasShufflableRow;
    const rowShuffleTitle = run.activeContract?.noShuffle
        ? ROW_SHUFFLE_COPY.scholarContract
        : run.board.flippedTileIds.length > 0
          ? ROW_SHUFFLE_COPY.pendingFlip
          : run.regionShuffleCharges < 1
            ? ROW_SHUFFLE_COPY.noCharges
            : rowShuffleDisabled
              ? ROW_SHUFFLE_COPY.noRow
              : regionShuffleArmed
                ? ROW_SHUFFLE_COPY.armed
                : ROW_SHUFFLE_COPY.idle;
    const tileSwapTitle = run.activeContract?.noShuffle
        ? TILE_SWAP_COPY.scholarContract
        : run.board.flippedTileIds.length > 0
          ? TILE_SWAP_COPY.pendingFlip
          : peekModeArmed
            ? TILE_SWAP_COPY.peekArmed
          : hiddenTileCount < 2
            ? TILE_SWAP_COPY.needTwoHidden
              : run.regionShuffleCharges < 1
                ? TILE_SWAP_COPY.noCharges
              : tileSwapArmed
                ? tileSwapFirstTileId
                    ? TILE_SWAP_COPY.secondTile
                    : TILE_SWAP_COPY.firstTile
                : TILE_SWAP_COPY.idle;
    const showFlashPairPower = (run.practiceMode || run.wildMenuRun) && run.status === 'playing';
    const flashPairDisabled =
        !showFlashPairPower ||
        run.flashPairCharges < 1 ||
        run.board.flippedTileIds.length > 0;
    const flashPairTitle =
        run.flashPairCharges < 1
            ? FLASH_PAIR_COPY.noCharges
            : run.board.flippedTileIds.length > 0
              ? FLASH_PAIR_COPY.pendingFlip
              : FLASH_PAIR_COPY.idle;
    const shuffleTitle = run.activeContract?.noShuffle
        ? BOARD_SHUFFLE_COPY.scholarContract
        : shuffleDisabled
          ? run.shuffleCharges < 1
            ? BOARD_SHUFFLE_COPY.noCharges
            : run.board.flippedTileIds.length > 0
              ? BOARD_SHUFFLE_COPY.pendingFlip
              : BOARD_SHUFFLE_COPY.needTwoPairs
          : BOARD_SHUFFLE_COPY.idle;
    const boardPresentationClass =
        settingsBoardPresentation === 'spaghetti'
            ? styles.boardStageSpaghetti
            : settingsBoardPresentation === 'breathing' && !reduceMotion
              ? styles.boardStageBreathing
              : '';

    // Ids and labels come from the catalog rather than being retyped here, so a tool the catalog
    // names but the dock forgets to build is a type error rather than a missing button.
    const toolSpec = (id: RunShellToolId): Pick<RunShellTool, 'id' | 'label'> => {
        const spec = RUN_SHELL_TOOL_CATALOG.find((candidate) => candidate.id === id);
        if (!spec) {
            throw new Error(`Run dock asked for a tool the catalog does not define: ${id}`);
        }
        return { id: spec.id, label: spec.label };
    };
    const runShellTools: RunShellTool[] = [
            {
                ...toolSpec('shuffle'),
                glyph: RUN_SHELL_GLYPHS.shuffle,
                charges: run.shuffleCharges,
                disabled: shuffleDisabled,
                title: shuffleTitle,
                // Through the board's own animation: the staggered deal and the riffle. Called
                // straight, a shuffle swapped the cards in place without a sound (2026-11-04).
                onClick: () => (tileBoardRef.current ? tileBoardRef.current.runShuffleAnimation(shuffleBoard) : shuffleBoard())
            },
            {
                ...toolSpec('swap'),
                glyph: RUN_SHELL_GLYPHS.shuffle,
                charges: run.regionShuffleCharges,
                armed: tileSwapArmed,
                disabled: tileSwapDisabled,
                title: tileSwapTitle,
                onClick: toggleTileSwapArmed
            },
            {
                ...toolSpec('row'),
                glyph: RUN_SHELL_GLYPHS.shuffle,
                charges: run.regionShuffleCharges,
                armed: regionShuffleArmed,
                disabled: rowShuffleDisabled,
                title: rowShuffleTitle,
                onClick: toggleRegionShuffleArmed
            },
            {
                /*
                 * The held pair (thesis §30.3(c), T3.4) has no control of its own: two pins ARE the
                 * claim, so the only thing that changes is what this tool says it is holding. A
                 * third pin lets the claim go. `held-pair-rules.ts` has the decision and why it
                 * carries no new verb.
                 */
                ...toolSpec('pin'),
                glyph: RUN_SHELL_GLYPHS.pin,
                armed: boardPinMode,
                title: describeHeldPair(run, MAX_PINNED_TILES),
                onClick: toggleBoardPinMode
            },
            {
                ...toolSpec('peek'),
                glyph: RUN_SHELL_GLYPHS.peek,
                charges: run.peekCharges,
                armed: peekModeArmed,
                disabled: !peekModeArmed && (!canPeekAtBoard(run) || boardPinMode || tileSwapArmed),
                title: run.board.flippedTileIds.length > 0
                    ? PEEK_COPY.pendingFlip
                    : boardPinMode ? PEEK_COPY.pinArmed
                    : tileSwapArmed ? PEEK_COPY.swapArmed
                    : run.status !== 'playing' ? PEEK_COPY.unavailable
                    : !canPeekAtBoard(run) ? PEEK_COPY.noTargets
                    : PEEK_COPY.idle,
                onClick: togglePeekMode
            },
            {
                ...toolSpec('meteor'),
                glyph: <MeteorGlyph />,
                charges: meteorCharges(run),
                armed: run.meteorArmed === true,
                disabled: !canAimMeteor(run),
                title: run.meteorArmed ? METEOR_TOOL_COPY.armedTitle : METEOR_TOOL_COPY.idleTitle,
                onClick: () => useAppStore.getState().armMeteor()
            },
            {
                ...toolSpec('crucible'),
                glyph: RUN_SHELL_GLYPHS.crucible,
                charges: run.crucibleCharges ?? 0,
                disabled: crucibleTargetTileId(run) === null,
                title: crucibleTargetTileId(run) !== null ? CRUCIBLE_TOOL_COPY.ready
                    : run.status === 'resolving' ? CRUCIBLE_TOOL_COPY.resolving
                    : run.status !== 'playing' ? CRUCIBLE_TOOL_COPY.unavailable
                    : run.board.pairCount - run.board.matchedPairs <= 1 ? CRUCIBLE_TOOL_COPY.lastPair
                    : run.board.flippedTileIds.length === 0 ? CRUCIBLE_TOOL_COPY.waiting
                    : CRUCIBLE_TOOL_COPY.noPartner,
                onClick: () => useAppStore.getState().useCrucible()
            },
            {
                ...toolSpec('storm_glass'),
                glyph: RUN_SHELL_GLYPHS.storm_glass,
                charges: run.stormGlassCharges ?? 0,
                disabled: !canBreakStormGlass(run),
                title: canBreakStormGlass(run) ? STORM_GLASS_TOOL_COPY.ready
                    : run.status !== 'playing' ? STORM_GLASS_TOOL_COPY.unavailable
                    : run.realmId == null ? STORM_GLASS_TOOL_COPY.noRealm
                    : run.board.flippedTileIds.length > 0 ? STORM_GLASS_TOOL_COPY.faceUp
                    : STORM_GLASS_TOOL_COPY.nothingToTouch,
                onClick: () => useAppStore.getState().useStormGlass()
            },
            {
                ...toolSpec('still_bell'),
                glyph: RUN_SHELL_GLYPHS.still_bell,
                charges: run.stillBellCharges ?? 0,
                disabled: !canRingStillBell(run),
                title: canRingStillBell(run) ? STILL_BELL_TOOL_COPY.ready
                    : run.status !== 'playing' ? STILL_BELL_TOOL_COPY.unavailable
                    : run.realmId == null ? STILL_BELL_TOOL_COPY.noRealm
                    : run.board.flippedTileIds.length > 0 ? STILL_BELL_TOOL_COPY.faceUp
                    : STILL_BELL_TOOL_COPY.nothingHeld,
                onClick: () => useAppStore.getState().useStillBell()
            },
            {
                ...toolSpec('misers_purse'),
                glyph: RUN_SHELL_GLYPHS.misers_purse,
                charges: run.misersPurseOffers ?? 0,
                disabled: !canTakeMisersPurse(run),
                title: canTakeMisersPurse(run) ? MISERS_PURSE_TOOL_COPY.ready(missBankCap(run) - 1) : MISERS_PURSE_TOOL_COPY.unavailable,
                // Every relic slot held (DGE-013): the purse asks which relic it replaces.
                onClick: () => (relicSlotsFull(run) ? setPurseReplaceOpen(true) : useAppStore.getState().takeMisersPurse())
            },
            {
                ...toolSpec('bomb'),
                glyph: RUN_SHELL_GLYPHS.bomb,
                charges: run.bombCharges,
                armed: bombArmed,
                disabled: bombTargetTileId(run) === null && bombChoices.length === 0,
                title: bombArmed ? (padPrompts ? BOMB_TOOL_COPY.armedPad : BOMB_TOOL_COPY.armed)
                    : bombTargetTileId(run) !== null ? BOMB_TOOL_COPY.ready
                    : run.status === 'resolving' ? BOMB_TOOL_COPY.resolving
                    : run.status !== 'playing' ? BOMB_TOOL_COPY.unavailable
                    : run.board.pairCount - run.board.matchedPairs <= 1 ? BOMB_TOOL_COPY.lastPair
                    : run.board.flippedTileIds.length === 0 ? BOMB_TOOL_COPY.waiting
                    : BOMB_TOOL_COPY.noPartner,
                onClick: () => {
                    if (bombArmed) {
                        setBombArmedFor(null);
                    } else if (bombTargetTileId(run) !== null) {
                        spendBomb();
                    } else if (bombChoices.length > 0) {
                        useAppStore.setState({ boardPinMode: false, peekModeArmed: false,
                            regionShuffleArmed: false, tileSwapArmed: false, tileSwapFirstTileId: null });
                        setBombArmedFor(run);
                        // Every other tool arms in the store, which sounds it; this one arms here.
                        void resumeAudioContext();
                        playPowerArmSfx(shuffleSfxGain);
                    }
                }
            },
            // The trait charges (rules 115): armed here like the bomb, and greyed with the reason when they cannot be spent.
            {
                ...toolSpec('sweep'),
                glyph: RUN_SHELL_GLYPHS.sweep,
                charges: run.sweepCharges ?? 0,
                armed: sweepPickerOpen,
                disabled: sweepTraits.length === 0,
                // A face-down card shows no trait (`player-visible-board.ts`), so the Sweep names the trait in a picker, never through a card.
                title: sweepTraits.length > 0 ? SWEEP_TOOL_COPY.ready(sweepTraits)
                    : SWEEP_TOOL_COPY.blocked(SWEEP_TRAITS.map((trait) => sweepBlocked(run, trait)).find((block) => block !== 'no_pair') ?? 'no_pair'),
                onClick: () => {
                    if (sweepTraits.length === 0) return;
                    useAppStore.setState({ boardPinMode: false, peekModeArmed: false, regionShuffleArmed: false, tileSwapArmed: false, tileSwapFirstTileId: null });
                    setSweepPickerOpen(true);
                }
            },
            {
                ...toolSpec('inscribe'),
                glyph: RUN_SHELL_GLYPHS.inscribe,
                charges: run.inscribeCharges ?? 0,
                armed: inscribeTrait !== null,
                disabled: inscribeChoices.length === 0,
                title: inscribeTrait ? (padPrompts ? INSCRIBE_TOOL_COPY.armedPad : INSCRIBE_TOOL_COPY.armed)(inscribeTrait)
                    : inscribeChoices.length > 0 ? INSCRIBE_TOOL_COPY.ready
                    : INSCRIBE_TOOL_COPY.blocked(run.board.tiles.map((tile) => inscribeBlocked(run, tile.id)).find((block) => block === 'status' || block === 'flipped') ?? 'none'),
                onClick: () => {
                    if (inscribeTrait) {
                        setInscribeArmed(null);
                    } else if (inscribeChoices.length > 0) {
                        useAppStore.setState({ boardPinMode: false, peekModeArmed: false, regionShuffleArmed: false, tileSwapArmed: false, tileSwapFirstTileId: null });
                        setInscribePickerOpen(true);
                    }
                }
            },
            ...(isZoneActive(run) || canIgniteZone(run) || run.status === 'playing' && comboHeatLevelsNow.stageIndex >= comboHeatStageIndex('inferno')
                ? [
                      {
                          ...toolSpec('ignite'),
                          label: isZoneActive(run) ? ZONE_TOOL_COPY.resolveLabel : ZONE_TOOL_COPY.igniteLabel,
                          glyph: RUN_SHELL_GLYPHS.ignite,
                          armed: isZoneActive(run),
                          disabled: !isZoneActive(run) && !canIgniteZone(run),
                          title: isZoneActive(run)
                              ? ZONE_TOOL_COPY.open(zoneFlipsLeft(run))
                              : canIgniteZone(run) ? ZONE_TOOL_COPY.ready(zonePairsAvailable(run))
                              : run.status !== 'playing' ? ZONE_TOOL_COPY.unavailable
                              : run.board.flippedTileIds.length > 0 ? ZONE_TOOL_COPY.pendingFlip
                              : ZONE_TOOL_COPY.tooFewPairs,
                          onClick: () => {
                              if (isZoneActive(run)) resolveZone();
                              else igniteZone();
                          }
                      }
                  ]
                : []),
            // Cash in (`combo-cash-in-rules.ts`, `?combo2=1` only): Bank, while the pot holds something; its badge is the gold in it.
            ...(comboCashInActive(run) && comboPotHasValue(runComboPot(run))
                ? [
                      {
                          ...toolSpec('cash_in'),
                          glyph: RUN_SHELL_GLYPHS.cash_in,
                          charges: runComboPot(run).gold || undefined,
                          disabled: !canCashIn(run),
                          title: canCashIn(run)
                              ? CASH_IN_TOOL_COPY.ready(runComboPot(run).score, runComboPot(run).gold)
                              : CASH_IN_TOOL_COPY.pendingFlip,
                          onClick: () => cashInCombo()
                      }
                  ]
                : []),
            // Reprise (`reprise-rules.ts`): from the Abyss on, once a floor. Its badge is the matches it would pay again.
            ...(isRepriseUnlocked(run)
                ? [
                      {
                          ...toolSpec('reprise'),
                          glyph: RUN_SHELL_GLYPHS.reprise,
                          charges: canReprise(run) ? (run.repriseTurns ?? []).slice(-repriseTurnsFor(run)).filter((turn) => turn.matched).length || undefined : undefined,
                          disabled: !canReprise(run),
                          title: run.repriseUsedThisFloor
                              ? REPRISE_TOOL_COPY.used
                              : canReprise(run)
                                ? REPRISE_TOOL_COPY.ready(repriseTurnsFor(run), (run.repriseTurns ?? []).slice(-repriseTurnsFor(run)).filter((turn) => turn.matched).length)
                                : run.board.flippedTileIds.length > 0 ? REPRISE_TOOL_COPY.pendingFlip
                                : REPRISE_TOOL_COPY.filling(Math.min((run.repriseTurns ?? []).length, repriseTurnsFor(run)), repriseTurnsFor(run)),
                          onClick: () => repriseAction()
                      }
                  ]
                : []),
            // Carve (`carve-rules.ts`): from the Deep on. It spends two of the Hold's links; armed while a carve is set.
            ...(isCarveUnlocked(run)
                ? [
                      {
                          ...toolSpec('carve'),
                          glyph: RUN_SHELL_GLYPHS.carve,
                          armed: liveCarve(run) != null,
                          disabled: !canCarve(run),
                          title: liveCarve(run)
                              ? CARVE_TOOL_COPY.set(liveCarve(run)!)
                              : canCarve(run) ? CARVE_TOOL_COPY.ready(carveLinksFor(run))
                              : run.board.flippedTileIds.length > 0 ? CARVE_TOOL_COPY.pendingFlip
                              : CARVE_TOOL_COPY.filling(Math.min(carveLinksFor(run), holdMeter(run).segments), carveLinksFor(run)),
                          onClick: () => setCarvePickerOpen(true)
                      }
                  ]
                : []),
            // The Hold (`hold-rules.ts`): from the Living Dungeon on. Its badge is the meter, then the pairs held.
            ...(isHoldUnlocked(run)
                ? [
                      {
                          ...toolSpec('hold'),
                          label: run.holding ? HOLD_TOOL_COPY.releaseLabel : HOLD_TOOL_COPY.holdLabel,
                          glyph: RUN_SHELL_GLYPHS.hold,
                          // The dock hides a tool at zero charges: an empty meter shows the Hold without a badge.
                          charges: run.holding ? heldPairCount(run) : holdMeter(run).segments || undefined,
                          armed: run.holding === true,
                          disabled: run.holding ? !canReleaseHold(run) : !canStartHold(run),
                          title: run.holding
                              ? HOLD_TOOL_COPY.held(heldPairCount(run))
                              : canStartHold(run) ? HOLD_TOOL_COPY.ready
                              : holdMeter(run).armed && run.board.flippedTileIds.length > 0 ? HOLD_TOOL_COPY.pendingFlip
                              : HOLD_TOOL_COPY.filling(holdMeter(run).segments, holdSegmentsFor(run)),
                          onClick: () => {
                              if (run.holding) releaseHold();
                              else startHold();
                          }
                      }
                  ]
                : []),
            ...(showFlashPairPower
                ? [
                      {
                          ...toolSpec('flash'),
                          glyph: RUN_SHELL_GLYPHS.peek,
                          charges: run.flashPairCharges,
                          disabled: flashPairDisabled,
                          title: flashPairTitle,
                          onClick: applyFlashPairPower
                      }
                  ]
                : []),
            {
                // Same rule as `createUndoResolvingSurfaceResult`: only while a pair is resolving.
                ...toolSpec('undo'),
                glyph: RUN_SHELL_GLYPHS.undo,
                disabled: run.status !== 'resolving',
                title:
                    run.status === 'resolving'
                        ? RUN_TOOL_REASONS.undo.available
                        : RUN_TOOL_REASONS.undo.notResolving,
                onClick: undoResolvingFlip
            },
            {
                /*
                 * The camera's way back. A pinch or a wheel can leave the board half off the screen,
                 * and the only reset used to sit behind the pause menu. Disabled, with the reason,
                 * while the board already fits: a lit control that does nothing is the worse signal.
                 */
                ...toolSpec('fit'),
                name: tr.s('Fit board'),
                glyph: RUN_SHELL_GLYPHS.fit,
                disabled: boardViewportAtRest,
                title: boardViewportAtRest ? RUN_TOOL_REASONS.fit.atRest : RUN_TOOL_REASONS.fit.available,
                onClick: () => setViewportResetToken((token) => token + 1)
            }
        ];

    /*
     * A11Y-006 — backdrop inert behind OverlayModal surfaces (pause, floor clear, abandon):
     * - Native `inert` is supported in Chromium (Electron) and current Safari/Firefox; very old browsers
     *   ignore it, so `aria-hidden` is set in tandem to reduce stray tab stops where the attribute is honored.
     * - Do not wrap modal markup in this subtree: nesting focused dialogs inside `aria-hidden` breaks SR semantics.
     * - `inert` alone should block pointer events on descendants; keep modal siblings outside this wrapper.
     */
    const gameplayShellInert =
        !suppressStatusOverlays && (abandonRunConfirmOpen || shortcutsHelpOpen || run.status === 'paused');
    const reg104GameplayShellVariant =
        run.status === 'paused' ? 'paused' : run.status === 'levelComplete' ? 'floor_clear' : 'playing';
    return (
        <section
            className={`${styles.shell} ${cameraViewportMode ? styles.mobileCameraShell : ''}`}
            data-mobile-camera-mode={cameraViewportMode ? 'true' : 'false'}
            data-shell-layout={shellProfile.layout}
            data-shell-input={shellProfile.input}
            data-shell-orientation={shellProfile.orientation}
            {...{ [REG104_DATA_SHELL]: reg104GameplayShellVariant }}
            data-testid="game-shell"
            data-combo-stage={comboHeatLevelsNow.stage}
            data-combo-theme={comboTemper.id}
            data-travel-open="false"
            data-store-open="false"
            data-zone={isZoneActive(run) ? 'true' : 'false'}
            ref={shellRef}
            style={{ ...GAMEPLAY_VISUAL_CSS_VARS, '--combo-heat': comboHeatLevelsNow.heat, '--combo-aura': comboHeatLevelsNow.aura, '--combo-hue': `${comboHeatLevelsNow.hueDeg}deg`, '--combo-flame': comboTemper.colors[comboHeatLevelsNow.stageIndex], '--combo-surge': comboHeatLevelsNow.surge } as CSSProperties}
        >
            <MainMenuBackground
                fieldTiltRef={gameFieldTiltRef}
                graphicsQuality={settingsGraphicsQuality}
                height={height}
                reduceMotion={reduceMotion}
                width={width}
            />
            <div aria-hidden="true" className={styles.stageBackdrop}>
                <GameplayScene
                    cleared={run.status === 'levelComplete'}
                    feverKey={feverArrivalKey}
                    fill={runChainMeter(run).fill}
                    imminent={chainRungApproach(runChainMeter(run).momentum, run.board?.pairCount ?? null).imminent}
                    memorize={run.status === 'memorize'}
                    pulse={breakPulseTier}
                    pulseKey={breakPulseKey}
                    quality={settingsGraphicsQuality}
                    reduceMotion={reduceMotion}
                    tier={runChainTier(run)}
                    comboHeat={comboHeatLevelsNow.heat}
                    comboDepth={comboDepth(run.stats.currentStreak)}
                    roomKey={`${run.runSeed}:${run.realmId ?? 'dungeon'}`}
                    comboStage={comboHeatLevelsNow.stage}
                    comboHueDeg={comboTemper.ringHueDeg}
                    mood={sceneMood}
                    primeSrcs={nextRoomPrime}
                    runSeed={run.runSeed}
                />
            </div>
            {/* The combo aura: the screen's edges burn with the combo, past anything the meter shows. */}
            <div aria-hidden="true" className={styles.comboAura} data-combo-stage={comboHeatLevelsNow.stage} data-combo-theme={comboTemper.id} data-testid="combo-aura" />
            {/* The Zone's veil: time stopped, the room held in a cold light until the resolve. */}
            <div aria-hidden="true" className={styles.zoneVeil} data-testid="zone-veil" data-zone={isZoneActive(run) ? 'true' : 'false'} />
            <ScreenCalloutQueue callouts={stampCallouts} reduceMotion={reduceMotion} lowQuality={settingsGraphicsQuality === 'low'} quiet={floorClearBeatShown} />
            <ItemDropPopup onShow={playDropSting} reduceMotion={reduceMotion} />
            {/* The wipe: drawn frames of ink across the screen on the way into the shop and out of it. */}
            {/* The ice sheet over the whole screen on a frost run; its variables are the room's. */}
            {comboTemper.id === 'frost' ? (
                <div
                    aria-hidden="true"
                    className={styles.iceSheetHost}
                    style={{ '--scene-ice': sceneMood.ice, '--scene-ice-cracks': sceneMood.iceCracks, '--scene-ice-glow': sceneMood.iceGlow } as CSSProperties}
                >
                    <IceSheetOverlay reduceMotion={reduceMotion} seed={run.runSeed} />
                </div>
            ) : null}
            {/* The realm on the glass (`RealmScreenOverlay`): flames, vines, rain, rime, charge, at the edges. */}
            {leavingRealm && leavingRealm !== ambienceRealm ? (
                <RealmScreenOverlay leaving realm={leavingRealm} reduceMotion={reduceMotion} seed={run.runSeed + 2} strength={ambienceStrength} />
            ) : null}
            {ambienceRealm ? (
                <RealmScreenOverlay realm={ambienceRealm} reduceMotion={reduceMotion} seed={run.runSeed} strength={ambienceStrength} surgeKey={realmEventKey} />
            ) : null}
            {ambienceRealm && ambienceSecondary && ambienceSecondary !== ambienceRealm ? (
                <RealmScreenOverlay realm={ambienceSecondary} reduceMotion={reduceMotion} seed={run.runSeed + 1} strength={ambienceStrength * 0.7} />
            ) : null}
            <div
                className={`${styles.gameForeground} ${cameraViewportMode ? styles.mobileCameraForeground : ''}`}
                data-sheet-open={!suppressStatusOverlays && (storeOpen || travelOpen) ? 'true' : undefined}
            >
                <div
                    aria-hidden={gameplayShellInert ? true : undefined}
                    className={styles.gameplayInertScope}
                    data-a11y-gameplay-inert={gameplayShellInert ? 'true' : 'false'}
                    inert={gameplayShellInert ? true : undefined}
                >
                    <h1 className={styles.srOnly}>{tr.s("Level")} {run.board.level}</h1>
                    {persistenceWriteNotice ? (
                        <div className={styles.persistWriteBanner} role="alert">
                            <span>{persistenceWriteNotice}</span>
                            <button
                                type="button"
                                className={styles.persistWriteBannerDismiss}
                                onClick={clearPersistenceWriteNotice}
                            >
                                {tr.s("Dismiss")}
                            </button>
                        </div>
                    ) : null}
                    <div
                        className={`${styles.gamePlayLayout} ${cameraViewportMode ? styles.mobileCameraGamePlayLayout : ''}`.trim()}
                    >
                    <div
                        className={`${styles.mainGameColumn} ${cameraViewportMode ? styles.mobileCameraMainColumn : ''}`.trim()}
                        data-html-ui-layer="gameplay-chrome-v2"
                    >
                        <RunShell
                            feedback={run.meteorArmed ? METEOR_TOOL_COPY.armed : bombArmed ? (padPrompts ? BOMB_TOOL_COPY.armedPad : BOMB_TOOL_COPY.armed) : inscribeTrait ? (padPrompts ? INSCRIBE_TOOL_COPY.armedPad : INSCRIBE_TOOL_COPY.armed)(inscribeTrait) : ''}
                            onboardingLine={!bombArmed && onboardingStep && run.status === 'playing' ? onboardingStep.prompt : null}
                            hintLine={bombArmed || run.meteorArmed ? null : curioItemHint(run)}
                            onPause={pause}
                            onGreetResident={greetFloorResident}
                            personalBestDepth={run.achievementsEnabled && (run.board?.level ?? 0) > profileDeepestFloor(saveData)}
                            playtest={playtestOn}
                            musicCredit={settingsDailyMusicEnabled ? dailyMusicCreditLine(runRealmId(run)) : null}
                            politeAnnouncement={run.meteorArmed ? METEOR_TOOL_COPY.armed : bombArmed ? (padPrompts ? BOMB_TOOL_COPY.armedPad : BOMB_TOOL_COPY.armed) : inscribeTrait ? (padPrompts ? INSCRIBE_TOOL_COPY.armedPad : INSCRIBE_TOOL_COPY.armed)(inscribeTrait) : politeHudAnnouncement}
                            reduceMotion={reduceMotion}
                            run={run}
                            sfxGain={shuffleSfxGain}
                            shellLayout={shellProfile.layout}
                            tools={runShellTools.map((tool) => ({
                                ...tool,
                                onClick: () => {
                                    if (tool.id !== 'bomb') setBombArmedFor(null);
                                    if (tool.id !== 'inscribe') setInscribeArmed(null);
                                    if (tool.id !== 'meteor' && useAppStore.getState().run?.meteorArmed) useAppStore.getState().armMeteor();
                                    tool.onClick();
                                }
                            }))}
                        />

                        {/* Shown, not spoken: the HUD announcer queues this same line (keyed per
                            pair), and as its own status region it was the third voice saying it. */}
                        {missHeld ? (
                            <div
                                className={`${styles.gambitOpportunityHint} ${styles.missHeldPrompt}`}
                                data-gambit={allowGambitThirdFlip ? 'true' : 'false'}
                                data-testid="miss-held-prompt"
                                data-undo={missHeldUndo ? 'true' : 'false'}
                            >
                                <div aria-atomic="true" aria-live="polite" role="status">
                                    <strong className={styles.missHeldKicker}>{MISS_HELD_COPY.kicker}</strong>{' '}
                                    <span className={styles.missHeldLine}>{MISS_HELD_COPY.line(allowGambitThirdFlip, missHeldUndo)}</span>
                                </div>
                                <button
                                    aria-label={MISS_HELD_COPY.goOnLabel}
                                    className={styles.missHeldGoOn}
                                    data-testid="miss-held-go-on"
                                    onClick={goOnFromMiss}
                                    type="button"
                                >
                                    {MISS_HELD_COPY.goOn}
                                </button>
                            </div>
                        ) : gambitThirdPickActive ? (
                            <div
                                className={styles.gambitOpportunityHint}
                                data-testid="gambit-opportunity-hint"
                            >
                                {GAMBIT_OPPORTUNITY_HINT_LINE}
                            </div>
                        ) : null}

                        {/* The board's crown: the Colossus and the odd cards' key, hung under the HUD. The board
                            fits itself below whatever is here (`TileBoard` reads `data-board-crown`). */}
                        {boardCrownShown ? (
                            <div ref={setBoardCrown} className={styles.boardCrown} data-board-crown="true" data-memorize={run.status === 'memorize' ? 'true' : undefined} data-testid="board-crown">
                                <div className={styles.crownNotices}>
                                {depthShown ? (
                                    <CrownNotice data-testid="depth-rule" kicker={<><DepthMark id={depthShown.id} live={!reduceMotion} style={{ marginRight: '0.3em' }} />{RUN_SHELL_LINE_COPY.depthKicker(depthShown.depth)}</>}>
                                        {depthShown.line}
                                    </CrownNotice>
                                ) : null}
                                {verbArriving ? (
                                    <CrownNotice data-testid="verb-arrival" data-verb={verbArriving} kicker={VERB_ARRIVAL_COPY.kicker(verbArriving)} open={run.status === 'memorize'}>
                                        {VERB_ARRIVAL_COPY.line(verbArriving)}
                                    </CrownNotice>
                                ) : null}
                                {canFlurryGrab(run) ? (
                                    <CrownNotice data-testid="flurry" data-grabs={run.flurryGrabsThisFloor ?? 0} kicker={FLURRY_COPY.kicker}>
                                        {(run.flurryGrabsThisFloor ?? 0) > 0 ? FLURRY_COPY.grabbed(run.flurryGrabsThisFloor ?? 0) : FLURRY_COPY.line}
                                    </CrownNotice>
                                ) : null}
                                {matchRuleTold ? (
                                    <CrownNotice data-testid="match-rule" data-rule={matchRuleTold} data-waiting={tripleWaiting ? 'third' : undefined} kicker={MATCH_RULE_COPY.kicker(matchRuleTold)} open={tripleWaiting}>
                                        {tripleWaiting ? (matchRuleTold === 'sequences' ? MATCH_RULE_COPY.waitingInOrder : MATCH_RULE_COPY.waiting) : MATCH_RULE_COPY.line(matchRuleTold)}
                                    </CrownNotice>
                                ) : null}
                                {omensTold.length > 0 ? (
                                    <CrownNotice data-testid="gate-omen" data-omen={omensTold.join(' ')} kicker={GATE_OMEN_COPY.kicker(omensTold.length)}>
                                        {omensTold.map(GATE_OMEN_COPY.line).join(' ')}
                                    </CrownNotice>
                                ) : null}
                                {dreadBought ? (
                                    <CrownNotice data-testid="dread-bought" kicker={DREAD_BOUGHT_COPY.kicker}>
                                        {DREAD_BOUGHT_COPY.line(dreadBought)}
                                    </CrownNotice>
                                ) : null}
                                {learnedRule ? (
                                    <CrownNotice data-rule={learnedRule.id} data-testid="learned-rule" kicker={LEARNED_RULE_COPY.kicker}>
                                        {LEARNED_RULE_COPY.line(learnedRule)}
                                    </CrownNotice>
                                ) : null}
                                {spiralRulesShown ? (
                                    <CrownNotice data-testid="spiral-rules" kicker={RUN_SHELL_LINE_COPY.spiralKicker}>
                                        {RUN_SHELL_LINE_COPY.spiralRules(parTurnsForRun(run), run.turnsThisFloor)}
                                    </CrownNotice>
                                ) : null}
                                {cartographerRulesShown ? (
                                    <CrownNotice data-testid="cartographer-rules" kicker={RUN_SHELL_LINE_COPY.cartographerKicker}>
                                        {RUN_SHELL_LINE_COPY.cartographerRules(
                                            cartographerTurnEvery(run),
                                            cartographerTurnEvery(run) - (run.matchResolutionsThisFloor % cartographerTurnEvery(run))
                                        )}
                                    </CrownNotice>
                                ) : null}
                                {keeperRulesShown ? (
                                    <CrownNotice data-testid="keeper-rules" kicker={RUN_SHELL_LINE_COPY.keeperKicker}>
                                        {RUN_SHELL_LINE_COPY.keeperRules(keeperSwapEvery(run), keeperSwapEvery(run) - (run.turnsThisFloor % keeperSwapEvery(run)))}
                                    </CrownNotice>
                                ) : null}
                                {wardenRulesShown ? (
                                    <CrownNotice data-testid="warden-rules" kicker={RUN_SHELL_LINE_COPY.wardenKicker}>
                                        {RUN_SHELL_LINE_COPY.wardenRules(wardenRedealEvery(run))}
                                        {wardenTestHolds(run) ? <> {RUN_SHELL_LINE_COPY.wardenTest(WARDEN_FELL_PAIRS, run.wardenDealsAgainThisFloor ?? 0)}</> : null}
                                    </CrownNotice>
                                ) : null}
                                </div>
                                {liveCarve(run) ? (
                                    <p className={styles.carveArrow} data-direction={liveCarve(run)!} data-testid="carve-arrow">
                                        <span aria-hidden="true" className={styles.carveArrowGlyph}>{CARVE_ARROW[liveCarve(run)!]}</span> {CARVE_TOOL_COPY.arrow(liveCarve(run)!)}
                                    </p>
                                ) : null}
                                {colossus ? <ColossusCard colossus={colossus} event={colossusEvent} reduceMotion={reduceMotion} /> : null}
                                <OddCardLegend entries={oddCardEntries} />
                            </div>
                        ) : null}

                        <div
                            ref={boardStageRef}
                            data-testid="board-stage"
                            data-targeting={run.meteorArmed ? 'meteor' : undefined}
                            className={`${styles.boardStage} ${cameraViewportMode ? styles.boardStageCamera : ''} ${boardPresentationClass} ${boardStageCssBloomClass}`.trim()}
                            data-chain-tier={runChainTier(run)}
                            data-break-pulse={breakPulseTier}
                            data-match-crescendo-beats={
                                boardFloaterPayload?.kind === 'match'
                                    ? boardFloaterPayload.crescendo?.beatCount ?? 0
                                    : 0
                            }
                            data-match-crescendo-cue={
                                boardFloaterPayload?.kind === 'match'
                                    ? boardFloaterPayload.crescendo?.screenCue ?? 'none'
                                    : 'none'
                            }
                            data-match-crescendo-screen-cue={
                                boardFloaterPayload?.kind === 'match'
                                    ? boardFloaterPayload.crescendo?.screenCue ?? 'none'
                                    : 'none'
                            }
                            data-match-crescendo-tier={
                                boardFloaterPayload?.kind === 'match'
                                    ? boardFloaterPayload.crescendo?.tier ?? 'none'
                                    : 'none'
                            }
                        >
                            <div className={styles.boardGlow} aria-hidden="true" />
                            {floorClearBeatShown && run.lastLevelResult ? (
                                <FloorClearBeat
                                    countUp={!reduceMotion}
                                    milestone={isPassAndPlayRun(run.passAndPlay) || wardenChoiceOpen ? null : milestoneAfterClear(run.lastLevelResult.level, run.runRulesVersion)}
                                    nextPlace={nextRoomDoor && nextRoomDoor.realmId !== runRealmId(run) ? REALMS[nextRoomDoor.realmId].place : null}
                                    personalBest={run.achievementsEnabled && run.lastLevelResult.level > profileDeepestFloor(saveData)}
                                    result={run.lastLevelResult}
                                    bossNote={bossRewardNote(run.lastBossReward)}
                                />
                            ) : leavingFloorClear ? (
                                <FloorClearBeat leaving personalBest={leavingFloorClear.personalBest} result={leavingFloorClear.result} />
                            ) : null}
                            <MemoTileBoard
                                ref={tileBoardRef}
                                allowGambitThirdFlip={allowGambitThirdFlip}
                                zoneFlipCapacity={zoneFlipCapacity}
                                board={visibleBoard ?? run.board}
                                crownShown={boardCrownShown}
                                handoffSeatLabel={run.passAndPlay?.handoffPending === true ? activeSeatLabel : null}
                                cursedPairKey={run.board.cursedPairKey ?? null}
                                wardPairKey={run.board.wardPairKey ?? null}
                                bountyPairKey={run.board.bountyPairKey ?? null}
                                debugPeekActive={run.debugPeekActive}
                                dimmedTileIds={focusDimmedTileIds}
                                guidedTargetTileIds={onboardingBoardTargetIds}
                                onboardingTargetTileIds={onboardingBoardTargetIds}
                                cardHeat={runChainMeter(run).fill}
                                combo={run.stats.currentStreak}
                                comboTheme={comboTemper.id}
                                chainContext={{
                                    currentStreak: run.stats.currentStreak,
                                    floorCurioId: run.floorCurioId ?? null,
                                    momentum: chainMomentum(runLadderChain(run), runChainMomentumPairs(run)),
                                    elements: { realmId: run.realmId, elementStreak: run.elementStreak, elementResonance: run.elementResonance, realmAttunement: run.realmAttunement }
                                }}
                                recoveryContext={boardRecoveryContext}
                                interactive={run.status === 'playing' || gambitThirdPickActive || resolvingPairTappable || canFlurryGrab(run)}
                                mobileCameraMode={cameraViewportMode}
                                nBackAnchorPairKey={run.nBackAnchorPairKey}
                                nBackMutatorActive={nBackMutatorActive}
                                peekRevealedTileIds={mergedPeekTileIds}
                                pinnedTileIds={run.pinnedTileIds}
                                onTileSelect={handleTileSelect}
                                onMemorizeBoardReady={gameScreenActions.notifyMemorizeBoardReady}
                                pairProximityHintsEnabled={settingsPairProximityHintsEnabled}
                                seenMarkTileIds={seenMarkTileIds}
                                previewActive={run.status === 'memorize'}
                                boardBloomEnabled={settingsBoardBloomEnabled}
                                boardScreenSpaceAA={settingsBoardScreenSpaceAA}
                                frameStyle={FULL_BLEED_TILE_BOARD_FRAME_STYLE}
                                graphicsQuality={settingsGraphicsQuality}
                                reduceMotion={reduceMotion}
                                runStatus={run.status}
                                showTutorialPairMarkers={showTutorialPairMarkers}
                                silhouetteDuringPlay={silhouetteDuringPlay}
                                viewportResetToken={viewportResetToken}
                                onViewportRestChange={setBoardViewportAtRest}
                                wideRecallInPlay={wideRecallInPlay}
                                shiftingSpotlightActive={shiftingSpotlightActive}
                                peekPowerVisualActive={peekPowerVisualActive}
                                peekEligibleTileIds={peekEligibleTileIds}
                                tileSwapPowerVisualActive={tileSwapPowerVisualActive}
                                tileSwapEligibleTileIds={tileSwapEligibleTileIds}
                                tileSwapFirstTileId={tileSwapFirstTileId}
                                pinModeBoardHintActive={pinModeBoardHintActive}
                                shuffleSfxGain={shuffleSfxGain}
                                stickyBlockedTileId={stickyBlockedTileId}
                            />
                            {run.status === 'memorize' && !suppressStatusOverlays ? (
                                <MemorizeSkipLayer onSkip={skipMemorizePhase} />
                            ) : null}
                            {/* The match's score is said here and nowhere else. A miss is not: the
                                HUD's polite region says the whole miss (and a flinch, and a shift),
                                and a second region saying "Miss. No match." first made a screen
                                reader hear every miss twice. */}
                            {boardFloaterPayload?.kind === 'match' ? (
                                <span
                                    key={`live-${boardFloaterPayload.key}`}
                                    aria-atomic="true"
                                    aria-live="polite"
                                    className={styles.srOnly}
                                >
                                    {boardFloaterLiveText}
                                </span>
                            ) : null}
                            {boardFloaterPos && boardFloaterPayload ? (
                                <div
                                    ref={boardFloaterRef}
                                    key={boardFloaterPayload.key}
                                    aria-hidden
                                    className={`${
                                        boardFloaterPayload.kind === 'match'
                                            ? styles.matchScoreFloater
                                            : styles.mismatchScoreFloater
                                    } ${reduceMotion ? styles.matchScoreFloaterReduced : ''}`}
                                    data-testid={
                                        boardFloaterPayload.kind === 'match'
                                            ? 'match-score-floater'
                                            : 'mismatch-score-floater'
                                    }
                                    data-feedback-intensity={boardFloaterIntensity}
                                    data-combo-stage={comboHeatLevelsNow.stage}
                                    data-floater-placement={boardFloaterPos.placement}
                                    data-match-floater-heat={
                                        boardFloaterPayload.kind === 'match'
                                            ? getMatchFloaterHeat(boardFloaterPayload)
                                            : 'none'
                                    }
                                    data-mismatch-floater-heat={
                                        boardFloaterPayload.kind === 'miss'
                                            ? getMismatchFloaterHeat(boardFloaterPayload)
                                            : 'none'
                                    }
                                    style={
                                        {
                                            left: boardFloaterPos.x,
                                            top: boardFloaterPos.y,
                                            '--match-score-float-ms': `${boardFloaterDurationMs}ms`
                                        } as CSSProperties
                                    }
                                >
                                    <span
                                        className={styles.boardFloaterSignal}
                                        data-floater-signal={boardFloaterSignalTone}
                                    >
                                        {boardFloaterSignalLabel}
                                    </span>
                                    {boardFloaterPayload.kind === 'match' ? (
                                        <span
                                            className={styles.boardFloaterAmount}
                                            data-testid="match-score-floater-amount"
                                        >
                                            +{runNonNegativeInteger(boardFloaterPayload.amount).toLocaleString()}
                                        </span>
                                    ) : null}
                                </div>
                            ) : null}
                            {/* A held relic firing (R5-R6): a chip under the HUD and a ring on its cards. */}
                            <RelicTriggerChips run={run} reduceMotion={reduceMotion} sfxGain={shuffleSfxGain} />
                            {distractionHudOn ? (
                                <div
                                    aria-hidden="true"
                                    className={styles.distractionHud}
                                    data-testid="distraction-channel-hud"
                                >
                                    <div className={styles.distractionHudPlate}>
                                        <span className={styles.distractionHudLabel}>{DISTRACTION_CHANNEL_LABEL}</span>
                                        <span className={styles.distractionHudValue}>
                                            {(distractionTick % 7) + 3}
                                        </span>
                                    </div>
                                </div>
                            ) : null}
                        </div>
                    </div>
                </div>
                </div>

                {/* One modal at a time: Controls opens over pause, and closing it comes back here. */}
                <Presence
                    exitMs={OVERLAY_MODAL_EXIT_MS}
                    reduceMotion={reduceMotion}
                    show={!suppressStatusOverlays && !abandonRunConfirmOpen && !shortcutsHelpOpen && run.status === 'paused'}
                >
                    <OverlayModal
                        actions={[
                            { label: tr.s('Resume'), onClick: resume, variant: 'primary' },
                            /* Fit board left this menu for the dock, where the camera is: a pinch
                               is undone next to where it happened, without pausing. */
                            { label: tr.s('Inventory'), onClick: openInventoryFromPlaying, variant: 'secondary' },
                            { label: tr.s('Codex'), onClick: openCodexFromPlaying, variant: 'secondary' },
                            /*
                             * The shortcuts overlay opened on F1 or ? and nowhere else, which
                             * asks the player to already know the shortcut for finding out the
                             * shortcuts — and a controller has neither key. Pause is where you
                             * look, and it is reachable from the dock and from Start.
                             */
                            /*
                             * The shortcuts are keys and controller buttons. A phone under a finger
                             * has neither, so the reference is not offered there unless a controller
                             * is actually connected; on a touch screen the list was six rows of keys
                             * the player could not press.
                             */
                            ...(shellProfile.input === 'touch' && !gamepadConnected
                                ? []
                                : [
                                      {
                                          label: tr.s('Controls'),
                                          onClick: openShortcutsHelp,
                                          variant: 'secondary' as const
                                      }
                                  ]),
                            { label: tr.s('Settings'), onClick: openSettingsPlayingMode, variant: 'secondary' },
                            {
                                label: tr.s('Retreat'),
                                onClick: () => {
                                    playMenuOpen();
                                    setAbandonRunConfirmOpen(true);
                                },
                                variant: 'danger'
                            }
                        ]}
                        headerPlateTone="pause"
                        onEscape={resume}
                        subtitle={
                            padPrompts ? (
                                <span className={styles.padPrompt} data-testid="pause-pad-prompt">
                                    <GamepadGlyph id="menu" />
                                    <GamepadGlyph id="b" />
                                    <span>{tr.s('Resume')}</span>
                                </span>
                            ) : shellProfile.input === 'touch' ? (
                                PAUSE_DIALOG_COPY.subtitleTouch
                            ) : (
                                PAUSE_DIALOG_COPY.subtitle
                            )
                        }
                        surface="margin"
                        testId="game-pause-overlay"
                        title={tr.s("Run paused")}
                    >
                        <dl aria-label={tr.s("Run so far")} className={styles.pauseStats}>
                            {/* Which run this is, and whether it can still earn perfect memory, are
                                answers to a question a player asks by pausing; the bar keeps to the
                                numbers the rules need. */}
                            {(() => {
                                const identity = describeRunModeIdentity(run);
                                return (
                                    <div>
                                        <dt>{tr.s("Run")}</dt>
                                        <dd data-testid="pause-run-identity">
                                            {identity.label}
                                            {identity.detail ? ` — ${identity.detail}` : ''}
                                        </dd>
                                    </div>
                                );
                            })()}
                            {run.activeMutators.length > 0 ? (
                                <div>
                                    <dt>{tr.s("Mutator")}</dt>
                                    <dd data-testid="pause-mutators">
                                        {run.activeMutators.map((id, index) => (
                                            <Fragment key={id}>
                                                {index > 0 ? ' · ' : null}
                                                <MutatorGlyph id={id} style={{ marginRight: '0.3em' }} />
                                                {MUTATOR_CATALOG[id]?.title ?? id}
                                            </Fragment>
                                        ))}
                                    </dd>
                                </div>
                            ) : null}
                            {(() => {
                                const perfectMemory = perfectMemoryStatus(run, saveData);
                                return perfectMemory === null ? null : (
                                    <div>
                                        <dt>{PERFECT_MEMORY_COPY.label}</dt>
                                        <dd data-state={perfectMemory} data-testid="pause-perfect-memory">
                                            {perfectMemory === 'eligible' ? PERFECT_MEMORY_COPY.eligible : PERFECT_MEMORY_COPY.locked}
                                        </dd>
                                    </div>
                                );
                            })()}
                            <div>
                                <dt>{tr.s("Floor")}</dt>
                                <dd>{run.board?.level ?? run.stats.highestLevel}</dd>
                            </div>
                            <div>
                                <dt>{tr.s("Score")}</dt>
                                <dd>{runNonNegativeInteger(run.stats.totalScore).toLocaleString()}</dd>
                            </div>
                            <div>
                                <dt>{tr.s("Turns")}</dt>
                                <dd data-testid="pause-turns">
                                    {turnsTakenThisFloor(run)} / {parTurnsForRun(run)}
                                </dd>
                            </div>
                            {/* The row that used to read "Lives" (Gen 183, docs/REMOVED_LIVES.md).
                                The head carries this count as well, but the pause dialog is where a
                                player comes to ask how the run is doing, and how much longer it can
                                go wrong is half of that question. */}
                            <div>
                                <dt>{tr.s("Lives")}</dt>
                                <dd data-testid="pause-misses-left">
                                    {missesLeft(run) ?? '—'}
                                    {(() => {
                                        // Each miss was earned on a floor and lasts three more, so
                                        // the sheet says which go first and when.
                                        const soonest = missBankSoonestToGo(run);
                                        return soonest && missesLeft(run) ? (
                                            <small data-testid="pause-misses-shelf">
                                                {' '}
                                                · {RUN_SHELL_PAR_COPY.soonestToGo(soonest.misses, soonest.lastFloor, missesLeft(run) ?? 0)}
                                            </small>
                                        ) : null;
                                    })()}
                                </dd>
                            </div>
                            <div>
                                <dt>{tr.s("Gold")}</dt>
                                <dd data-testid="pause-gold">{runGold(run)}</dd>
                            </div>
                            {(run.relics ?? []).length > 0 ? (
                                <div>
                                    <dt>{tr.s("Relics")}</dt>
                                    <dd data-testid="pause-relics">
                                        {(run.relics ?? []).map((id) => relicDefinition(id).title).join(' · ')}
                                    </dd>
                                </div>
                            ) : null}
                        </dl>
                        {/* The road: acts, bosses and the Warden ahead. A shared table plays no Descent. */}
                        {isPassAndPlayRun(run.passAndPlay) ? null : <DescentMap run={run} />}
                    </OverlayModal>
                </Presence>
                {!suppressStatusOverlays && shortcutsHelpOpen ? (
                    <OverlayModal
                        actions={[
                            {
                                label: tr.s('Close'),
                                onClick: closeShortcutsHelp,
                                variant: 'secondary'
                            }
                        ]}
                        onEscape={closeShortcutsHelp}
                        subtitle={
                            padPrompts
                                ? SHORTCUTS_COPY.touch
                                : SHORTCUTS_COPY.withKeyboard
                        }
                        testId="game-shortcuts-help-overlay"
                        title={padPrompts ? tr.s('Controller shortcuts') : tr.s('Keyboard shortcuts')}
                        wide
                    >
                        {/* One list, not two: a player holding a pad is told what the pad does. */}
                        <ul
                            aria-label={padPrompts ? tr.s('Gameplay controller shortcuts') : tr.s('Gameplay keyboard shortcuts')}
                            className={styles.shortcutsHelpList}
                        >
                            {(padPrompts ? GAMEPAD_SHORTCUT_ROWS : gameplayShortcutRows(keyBindings)).map((row: ShortcutRow) => (
                                <li key={row.id}>
                                    {row.glyphs ? (
                                        <GamepadGlyphs className={styles.shortcutsHelpKeys} ids={row.glyphs} />
                                    ) : (
                                        <span className={styles.shortcutsHelpKeys}>{row.keys}</span>
                                    )}
                                    {' — '}
                                    {row.description}
                                </li>
                            ))}
                        </ul>
                        <p className={styles.shortcutsHelpTip}>{GAMBIT_KEYBOARD_HELP_TIP}</p>
                    </OverlayModal>
                ) : null}

                {/* The relic slots (DGE-013): the purse on a full set gives one relic up, ranks and all. */}
                {!suppressStatusOverlays && purseReplaceOpen && canTakeMisersPurse(run) ? (
                    <OverlayModal
                        actions={[
                            ...heldRelicIds(run)
                                .filter((id): id is 'deep_pockets' | 'gilded_chain' | 'long_look' | 'tallow_candle' => id !== 'misers_purse')
                                .map((id) => ({
                                    label: RELIC_SLOT_COPY.giveUp(relicDefinition(id).title, relicRank(run, id)),
                                    onClick: () => {
                                        setPurseReplaceOpen(false);
                                        useAppStore.getState().takeMisersPurse(id);
                                    },
                                    variant: 'secondary' as const
                                })),
                            { label: RELIC_SLOT_COPY.keep, onClick: () => setPurseReplaceOpen(false), variant: 'primary' as const }
                        ]}
                        subtitle={RELIC_SLOT_COPY.body(RELIC_SLOTS)}
                        testId="relic-replace"
                        title={RELIC_SLOT_COPY.title}
                    />
                ) : null}

                {/* The Sweep's picker (rules 115): one of the four traits, each greyed with its reason when no face-down pair of it can go. */}
                {!suppressStatusOverlays && sweepPickerOpen && sweepTraits.length > 0 ? (
                    <OverlayModal
                        actions={[
                            ...SWEEP_TRAITS.map((trait) => ({
                                label: SWEEP_TOOL_COPY.trait(trait, sweepBlocked(run, trait)),
                                disabled: sweepBlocked(run, trait) !== null,
                                onClick: () => {
                                    setSweepPickerOpen(false);
                                    useAppStore.getState().useSweep(trait);
                                },
                                variant: 'secondary' as const
                            })),
                            { label: SWEEP_TOOL_COPY.cancel, onClick: () => setSweepPickerOpen(false), variant: 'primary' as const }
                        ]}
                        subtitle={SWEEP_TOOL_COPY.pickerBody}
                        testId="sweep-picker"
                        title={SWEEP_TOOL_COPY.pickerTitle}
                    />
                ) : null}

                {/* The Inscription's picker (rules 115): the trait to write, then the pair on the board. */}
                {!suppressStatusOverlays && inscribePickerOpen && inscribeChoices.length > 0 ? (
                    <OverlayModal
                        actions={[
                            ...INSCRIBE_TRAITS.map((trait) => ({
                                label: INSCRIBE_TOOL_COPY.trait[trait],
                                onClick: () => {
                                    setInscribePickerOpen(false);
                                    setInscribeArmed({ run, trait });
                                    void resumeAudioContext();
                                    playPowerArmSfx(shuffleSfxGain);
                                },
                                variant: 'secondary' as const
                            })),
                            { label: INSCRIBE_TOOL_COPY.cancel, onClick: () => setInscribePickerOpen(false), variant: 'primary' as const }
                        ]}
                        subtitle={INSCRIBE_TOOL_COPY.pickerBody}
                        testId="inscribe-picker"
                        title={INSCRIBE_TOOL_COPY.pickerTitle}
                    />
                ) : null}

                {/* Carve's picker (DGE-015): four ways, or keep the links. */}
                {!suppressStatusOverlays && carvePickerOpen && canCarve(run) ? (
                    <OverlayModal
                        actions={[
                            ...CARVE_DIRECTIONS.map((direction) => ({
                                label: `${CARVE_ARROW[direction]} ${CARVE_TOOL_COPY.direction[direction]}`,
                                onClick: () => {
                                    setCarvePickerOpen(false);
                                    carveAction(direction);
                                },
                                variant: 'secondary' as const
                            })),
                            { label: CARVE_TOOL_COPY.cancel, onClick: () => setCarvePickerOpen(false), variant: 'primary' as const }
                        ]}
                        subtitle={CARVE_TOOL_COPY.pickerBody(carveLinksFor(run))}
                        testId="carve-picker"
                        title={CARVE_TOOL_COPY.pickerTitle}
                    />
                ) : null}

                {/* The doors before an act boss (DGE-026): the way in is the boss's reward. */}
                {/* The self-guided playtest's R6 (ST-8): the held relics as plain choices, none marked as having fired. */}
                {!suppressStatusOverlays && playtestFloorOpen ? (
                    <PlaytestFloorQuestion
                        floor={clearedFloor}
                        onContinue={answerPlaytestFloor}
                        relics={heldRelicIds(run).map((id) => ({ id, title: relicDefinition(id).title }))}
                    />
                ) : null}

                {/* R4 (ST-8): each new relic on the shelf predicted from its text before the shelf can be bought from. */}
                {!suppressStatusOverlays && playtestPredictOpen ? (
                    <PlaytestPredictionCards
                        floor={clearedFloor}
                        onDone={finishPlaytestPredictions}
                        onSave={(prediction) => useAppStore.getState().savePlaytestPrediction(prediction)}
                        predictions={playtestPredictionsOf(saveData)}
                        run={run}
                    />
                ) : null}

                {!suppressStatusOverlays && storeOpen && !playtestPredictOpen ? (
                    <StoreVault
                        floor={run.lastLevelResult?.level ?? 0}
                        onDescend={leaveStore}
                        onEvolve={(id) => {
                            playMenuOpen();
                            evolveAtStop(id);
                        }}
                        onFuse={(id) => {
                            playMenuOpen();
                            fuseAtStop(id);
                        }}
                        onReroll={() => {
                            playMenuOpen();
                            rerollAtStop();
                        }}
                        onSell={(id) => {
                            playMenuOpen();
                            sellRelicAtStop(id);
                        }}
                        onSetAside={setAsideAtStop}
                        reduceMotion={reduceMotion}
                        onBuy={(id) => {
                            const before = useAppStore.getState().run;
                            playMenuOpen();
                            buyStoreItem(id);
                            return useAppStore.getState().run !== before;
                        }}
                        run={run}
                    />
                ) : null}

                {!suppressStatusOverlays && travelOpen && run.realmDoors ? (
                    <RealmTravel
                        attunement={run.realmAttunement ?? {}}
                        bossReward={(door) => bossDoorRewardLine(door, runBlueprints(run), run.runRulesVersion)}
                        doors={run.realmDoors}
                        endedIn={runRealmId(run)}
                        floorsIn={run.realmFloorsThisRun ?? {}}
                        emblem={nextBossEmblem(run)}
                        heading={BOSS_DOOR_COPY}
                        lean={settingsGraphicsQuality === 'low'}
                        onChoose={(index) => {
                            playMenuOpen();
                            travelThroughRealmDoor(index);
                        }}
                        reduceMotion={reduceMotion}
                    />
                ) : null}

                {/* The Warden's clear asks (DGE-006): the win ends the run, Endless carries the same run on. */}
                {!suppressStatusOverlays && wardenChoiceOpen ? (
                    <OverlayModal
                        actions={[
                            { label: WARDEN_CHOICE_COPY.takeWin, onClick: continueToNextLevel, variant: 'primary' },
                            { label: WARDEN_CHOICE_COPY.descend, onClick: descendIntoEndlessAction, variant: 'secondary' }
                        ]}
                        headerPlateTone="success"
                        ornamentalHeaderPlate
                        subtitle={WARDEN_CHOICE_COPY.body}
                        testId="warden-choice"
                        title={WARDEN_CHOICE_COPY.title}
                    />
                ) : null}

                {!suppressStatusOverlays && abandonRunConfirmOpen ? (
                    <OverlayModal
                        actions={[
                            {
                                label: tr.s('Cancel'),
                                onClick: () => {
                                    playUiBack();
                                    setAbandonRunConfirmOpen(false);
                                },
                                variant: 'secondary'
                            },
                            {
                                label: ABANDON_DIALOG_COPY.saveAndLeave,
                                onClick: () => {
                                    playUiBack();
                                    setAbandonRunConfirmOpen(false);
                                    leaveRunForLater();
                                },
                                variant: 'secondary'
                            },
                            {
                                label: tr.s('Abandon run'),
                                onClick: () => {
                                    playUiBack();
                                    setAbandonRunConfirmOpen(false);
                                    goToMenu();
                                },
                                variant: 'danger'
                            }
                        ]}
                        headerPlateTone="danger"
                        onEscape={() => {
                            playUiBack();
                            setAbandonRunConfirmOpen(false);
                        }}
                        ornamentalHeaderPlate
                        subtitle={ABANDON_DIALOG_COPY.subtitle}
                        title={tr.s("Abandon run?")}
                    />
                ) : null}
            </div>
        </section>
    );
};

export default GameScreen;
