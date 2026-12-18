import { plural, tr } from '../../shared/i18n';
import { Fragment, memo, useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactElement } from 'react';
import { rememberToolCharges, risenToolCharges, toolChargeBaseline, TOOL_FRESH_MS } from './runShellFreshTools';
import { keyCodeLabel, TOOL_KEY_ACTIONS, toolSlotForCode } from '../../shared/key-bindings';
import { currentKeyBindings, useKeyBindings } from '../keyboard/keyBindingsLive';
import { getMemorizeClock, subscribeMemorizeClock } from '../store/memorizeClock';
import type { GameShellLayout } from '../gameShellLayout';
import type { RunState } from '../../shared/contracts';
import { runNonNegativeInteger } from '../../shared/run-number-guards';
import { COMBO_HEAT_THEMES, comboHeatLevels, comboHeatThemeForRun, comboStageLabel } from '../../shared/combo-heat-rules';
import { comboPays, runComboMultiplier } from '../../shared/combo-pay-rules';
import { bankKeeps, comboCashInActive, comboPotHasValue, runComboPot } from '../../shared/combo-cash-in-rules';
import { PlasmaRail } from './PlasmaRail';
import { isZoneActive } from '../../shared/zone-rules';
import { parTurnsForRun, turnsTakenThisFloor } from '../../shared/floor-par';
import { missesLeft } from '../../shared/miss-bank';
import { runGold } from '../../shared/run-store-rules';
import { MUTATOR_CATALOG } from '../../shared/mechanics-encyclopedia';
import { MutatorGlyph } from '../ui/inkGlyphs';
import { handleHorizontalToolbarKeyDown, syncToolbarTabIndices } from '../a11y/toolbarRoving';
import { useFocusLossRecovery } from '../a11y/focusLossRecovery';
import { GameplayItemsIcon, GameplayMenuIcon } from '../ui/gameplayIcons';
import { useCountUp } from '../hooks/useCountUp';
import { REALMS, realmWeatherClockRuns, runRealmId, runRealmSecondaryId, runRealmSeverity, turnsUntilRealmWeather } from '../../shared/realm-rules';
import { nextRealmWeather } from '../../shared/realm-weather-rules';
import { DAILY_MUSIC_COPY, DREAD_HUD_COPY, MILESTONE_HUD_COPY, REALM_HUD_COPY } from '../copy/realmCopy';
import { DREAD_TIERS, dreadForRun, dreadTier } from '../../shared/dread-rules';
import { nextMilestone } from '../../shared/milestone-rules';
import { endlessRentDue } from '../../shared/endless-rent-rules';
import { isWardenFloor, wardenRedealEvery } from '../../shared/warden-rules';
import { REALM_SWAY_TIP, leadingSway, runRealmSway } from '../../shared/realm-sway-rules';
import ElementResonanceStrip from './ElementResonanceStrip';
import FloorResident from './FloorResident';
import styles from './RunShell.module.css';
import { FEATURED_FLOOR_GOAL_COPY, MEMORIZE_SKIP_COPY, MISS_BANK_TITLE, RUN_SHELL_LABELS, RUN_SHELL_LINE_COPY, RUN_SHELL_PAR_COPY } from '../copy/runDialogCopy';
import { PASS_AND_PLAY_COPY } from '../copy/passAndPlay';
import { PLAYTEST_COPY } from '../copy/playtestQuestionsCopy';
import { CHAIN_BEAT_COPY, CHAIN_TIER_LABELS } from '../copy/chainBeat';
import { chainRungScoreMultiplier } from '../../shared/chain-rung-value-rules';
import {
    chainRungApproach,
    chainTierRungs,
    runChainMeter,
    runChainTier
} from '../../shared/chain-tier-rules';
import { playStudyClosingTickSfx } from '../audio/gameSfx';
import { tapStudyClosing, tapToolPress } from '../input/touchHaptics';
import { memorizeUrgency } from './memorizeUrgency';
import { isPassAndPlayRun, PASS_AND_PLAY_FLOORS } from '../../shared/pass-and-play-rules';
import { getSecondaryObjectiveProgress } from '../../shared/secondary-objectives';
import { ELEMENT_NAMES } from '../../shared/element-alchemy-rules';
import { TILE_SUIT_CATALOG } from '../../shared/tile-suit-rules';
import { lookingGlassHudTitle } from '../copy/lookingGlassBeat';
import { lookingGlassMatchesUntilTurn } from '../../shared/looking-glass-rules';
import type { TileSuit } from '../../shared/contracts';
import { useGamepadPrompts } from '../input/lastInputDevice';
import { trialModifiers } from '../../shared/daily-seed';
import { trialModifiersLine } from '../../shared/trial-modifiers';
import { authoredChallenge } from '../../shared/authored-challenges';
import { CHALLENGE_COPY, trialRunLabel } from '../copy/trialsCopy';

/** How open the Dread's eye is at a tier: 0 at the first, 1 at the last. */
const dreadEyeOpen = (tierId: string): number => Math.max(0, DREAD_TIERS.findIndex((tier) => tier.id === tierId)) / Math.max(1, DREAD_TIERS.length - 1);

/** An element's name in a goal's recipe, in that element's colour, as the board's own odd-card chips are. */
const ELEMENT_BY_NAME = new Map<string, TileSuit>([
    ...(Object.entries(ELEMENT_NAMES) as [TileSuit, string][]).map(([suit, name]) => [name, suit] as [string, TileSuit]),
    // The calm goal says Ice for the frost element.
    [tr.s('Ice'), 'bone']
]);
const recipeWords = (recipe: string): ReactElement[] =>
    recipe.split(new RegExp(`(\\b(?:${[...ELEMENT_BY_NAME.keys()].join('|')})\\b)`, 'u')).filter(Boolean).map((part, index) => {
        const suit = ELEMENT_BY_NAME.get(part);
        return suit
            ? <span className={styles.goalElement} key={index} style={{ '--goal-hue': TILE_SUIT_CATALOG[suit].hue } as CSSProperties}>{part}</span>
            : <span key={index}>{part}</span>;
    });

/**
 * The HTML layer over the 3D board during a run: "The Margin".
 *
 * The chrome is type and hairlines, nothing boxed. A running head along the top carries the
 * floor, the par and the score on one rule, the way a page carries its title and folio. The chain
 * is a ladder in the left margin on a desktop — four rungs, a marker climbing them, the rung's
 * multiplier set large beside it — and one short line under the head on a phone. The run line is
 * a caption under the board, kicker over sentence, and the tools are set into the same bottom
 * rule, glyph over word. Nothing else is drawn over the board.
 */

export interface RunShellTool {
    id: string;
    label: string;
    /** Accessible name when the short dock label is not it (e.g. "Fit board" for "Fit"). */
    name?: string;
    glyph: ReactElement;
    charges?: number;
    armed?: boolean;
    disabled?: boolean;
    title?: string;
    onClick: () => void;
}

export interface RunShellProps {
    run: RunState;
    /** The self-guided playtest is on (`playtest-answers.ts`, ST-8): a tag beside the floor, like the test pace's. */
    playtest?: boolean;
    /**
     * True once this run's floor passes the profile's deepest on record and the run counts. The
     * marker is the one piece of the profile the head shows, because the moment it appears is the
     * moment the run became the best one.
     */
    personalBestDepth: boolean;
    /** Today's piece playing on this floor (`DAILY_MUSIC_COPY.credit`), or null on the recorded loops. */
    musicCredit?: string | null;
    /** The one line under the board. Feedback wins over the first-run instruction. */
    feedback?: string | null;
    feedbackPriority?: 'info' | 'error';
    /** First-run instruction, shown only until the first clear. */
    onboardingLine?: string | null;
    /** A curio item held and not yet used this run: how to use it, when nothing else is being said (`curioItemHint`). */
    hintLine?: string | null;
    /** Screen-reader status line, unchanged from the previous HUD's contract. */
    politeAnnouncement?: string;
    /** Reduced motion: the score total changes on the frame rather than counting up. */
    reduceMotion?: boolean;
    /**
     * Sfx gain for the study clock's last ticks. 0 or omitted is silence, which is what a screen
     * with no run behind it and a player with the volume down both get.
     */
    sfxGain?: number;
    /**
     * The shell's layout, so the head can leave out what a layout has no room for instead of
     * hiding it: a phone upright has one row for the head and the mutator's name is the lane that
     * does not fit (the pause dialog states it in full). A cell that is not drawn is not in the DOM.
     */
    shellLayout?: GameShellLayout;
    tools: readonly RunShellTool[];
    onPause: () => void;
    onGreetResident?: () => void;
}

/** How long the ladder reads as draining after a chain drops. */
const CHAIN_METER_DROP_MS = 700;

/** How long the ladder holds its arrival at Fever; longer than the drop, because it is earned. */
const CHAIN_METER_FEVER_MS = 1100;

/** How often the memorize count in the head is refreshed. Four ticks a second reads as a clock. */
const MEMORIZE_TICK_MS = 250;
const compactStat = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/**
 * A HUD beat: shown on the next tick, hidden `ms` later. The hide timer belongs to the beat, not to
 * the effect that fired it, so the HUD changing again inside the beat (the next match) cannot cancel
 * the hide and leave the beat up for good - which is how a stale "Lost 8" sat under a combo of 43
 * for twenty floors (the playtest's shots, 2026-11-13). Returns the show timer for the effect to
 * cancel, since a show overtaken before it lands should not land.
 */
const useBeat = <T,>(idle: T): [T, (shown: T, ms: number) => number] => {
    const [value, setValue] = useState<T>(idle);
    const idleRef = useRef(idle);
    const hideRef = useRef<number | undefined>(undefined);
    useEffect(() => () => window.clearTimeout(hideRef.current), []);
    const fire = useCallback((shown: T, ms: number): number => {
        window.clearTimeout(hideRef.current);
        hideRef.current = window.setTimeout(() => setValue(idleRef.current), ms);
        return window.setTimeout(() => setValue(shown), 0);
    }, []);
    return [value, fire];
};

/**
 * The chain-drop beat on the ladder. When momentum falls from Clean or better to nothing, the
 * fill drains red for a beat instead of snapping empty: the loss is half of the loop, and a
 * meter that vanished silently taught nothing. Timer-set so the render never sets state.
 */
const useChainMeterDrop = (momentum: number, cleanRung: number): boolean => {
    const [dropping, fire] = useBeat(false);
    const previousRef = useRef(momentum);
    useEffect(() => {
        const previous = previousRef.current;
        previousRef.current = momentum;
        if (!(previous >= cleanRung && momentum === 0)) {
            return undefined;
        }
        const start = fire(true, CHAIN_METER_DROP_MS);
        return () => window.clearTimeout(start);
    }, [momentum, cleanRung, fire]);
    return dropping;
};

/** How long the HUD holds what a broken combo cost before it fades. */
export const COMBO_LOST_MS = 1800;

/**
 * What a miss broke (dogma 6, `tasks/back-to-the-base/00-dogmas.md`): a stake the player cannot see
 * is not felt, so when a combo of three or more breaks the HUD says what went - the links and the
 * multiplier they were paying - and lets it fall away. Timer-set like the drop.
 */
/*
 * Under cash-in (`combo-cash-in-rules.ts`, `?combo2=1`) a cash-in also ends the combo, and that is a
 * win, not a loss: it is skipped. A miss there takes the pot too, so the line says so.
 */
const useComboLost = (chain: number, multiplier: number, cashIns = 0, pot = 0): { links: number; multiplier: number; pot: number } | null => {
    const [lost, fire] = useBeat<{ links: number; multiplier: number; pot: number } | null>(null);
    const previousRef = useRef({ chain, multiplier, cashIns, pot });
    useEffect(() => {
        const previous = previousRef.current;
        previousRef.current = { chain, multiplier, cashIns, pot };
        if (!(previous.chain >= 3 && chain < previous.chain) || cashIns > previous.cashIns) {
            return undefined;
        }
        const start = fire({ links: previous.chain, multiplier: previous.multiplier, pot: previous.pot }, COMBO_LOST_MS);
        return () => window.clearTimeout(start);
    }, [chain, multiplier, cashIns, pot, fire]);
    return lost;
};

/**
 * What a bank paid (cash in, `?combo2=1`): the stamp is a word, so the HUD says the rest - the pot
 * and the combo's drop - for the same moment the lost line holds. Read off the last cash-in's key,
 * so a mount never replays one.
 */
const useComboBanked = (last: RunState['lastComboCashIn']): NonNullable<RunState['lastComboCashIn']> | null => {
    const [shown, fire] = useBeat<NonNullable<RunState['lastComboCashIn']> | null>(null);
    const seenRef = useRef(last?.key ?? null);
    useEffect(() => {
        if (!last || last.key === seenRef.current) return undefined;
        seenRef.current = last.key;
        const start = fire(last, COMBO_LOST_MS);
        return () => window.clearTimeout(start);
    }, [last, fire]);
    return shown;
};

/**
 * The arrival at Fever on the ladder.
 *
 * Losing a chain had a beat here and reaching the top did not, so the ladder said more about
 * failing than about the thing a run is played for — while the board and the room both flash on
 * arrival. This is the ladder's half of that moment: the rail lights once as the meter fills.
 *
 * It fires on the rising edge only, so a run that sits at Fever is not strobed, and again if the
 * chain is lost and taken back. Timer-set like the drop, so the render never sets state.
 */
/**
 * A miss earned mid-floor: the count beside the par goes up, once, when a chain crosses a rung
 * (`miss-bank.ts`). The bank is the one number that ends the run, and the only way it climbs
 * while a floor is being played is the chain, so the head says so on the count itself rather
 * than on the ladder. Rising edge only, timer-set like the beats above it.
 */
const MISS_EARNED_MS = 1400;
const useMissEarned = (missesRemaining: number | null): number => {
    const [earned, setEarned] = useState(0);
    const previousRef = useRef(missesRemaining);
    useEffect(() => {
        const previous = previousRef.current;
        previousRef.current = missesRemaining;
        if (missesRemaining == null || previous == null || missesRemaining <= previous) {
            // A spend, or no bank: whatever beat was showing is over, so the miss's own beat is
            // not read against a count still saying "earned".
            const clear = window.setTimeout(() => setEarned(0), 0);
            return () => window.clearTimeout(clear);
        }
        const gained = missesRemaining - previous;
        const start = window.setTimeout(() => setEarned(gained), 0);
        const end = window.setTimeout(() => setEarned(0), MISS_EARNED_MS);
        return () => {
            window.clearTimeout(start);
            window.clearTimeout(end);
        };
    }, [missesRemaining]);
    return earned;
};

const useChainMeterFeverArrival = (full: boolean): boolean => {
    const [arriving, fire] = useBeat(false);
    const previousRef = useRef(full);
    useEffect(() => {
        const previous = previousRef.current;
        previousRef.current = full;
        if (!full || previous) {
            return undefined;
        }
        const start = fire(true, CHAIN_METER_FEVER_MS);
        return () => window.clearTimeout(start);
    }, [full, fire]);
    return arriving;
};

/**
 * The beat under the closing study window: a tick, and a tap on a device that can.
 *
 * Fires once per whole second, only while the window is genuinely closing, and never twice for the
 * same second — the countdown re-reads four times a second, so keying this on the seconds value
 * rather than on the tick is what keeps it a clock instead of a buzz.
 *
 * Both channels fire together on purpose, because they miss different people. The sound misses a
 * muted phone; the HUD bar beside them misses anyone actually watching the board, which is what
 * memorizing *is*. A player gets whichever of the three reaches them, and a desktop with the sound
 * on and no vibration hardware simply hears the tick.
 */
const useStudyClosingBeats = (
    seconds: number | null,
    closing: boolean,
    gain: number,
    reduceMotion: boolean
): void => {
    const lastTickedRef = useRef<number | null>(null);
    useEffect(() => {
        if (!closing || seconds === null || seconds <= 0) {
            lastTickedRef.current = null;
            return;
        }
        if (lastTickedRef.current === seconds) {
            return;
        }
        lastTickedRef.current = seconds;
        playStudyClosingTickSfx(gain, seconds);
        tapStudyClosing(reduceMotion);
    }, [closing, seconds, gain, reduceMotion]);
};

interface MemorizeCountdown {
    /** Whole seconds left, rounded up so the head never reads 0 while the board is still shown. */
    seconds: number;
    /** 0..1 of the study period spent; the bar drawn along the head's rule. */
    progress: number;
    /**
     * How long this stretch of study is, in whole seconds, fixed from the moment it began. The
     * sentence under the board says how long the faces show; handed `seconds` instead, it counted
     * down beside the head's own count, ended on "shows for 0 seconds", and - being the dock's
     * `role="status"` line - was read out again by a screen reader every second of the study.
     */
    windowSeconds: number;
}

/**
 * The study period as a count. The store keeps the remaining time only as a scheduled timer and a
 * snapshot on the run (`timerState.memorizeRemainingMs`, refreshed on pause and resume), so the
 * head keeps its own clock from that snapshot while the status is `memorize`. Entering the status
 * again — a new floor, or a resume — restarts it from the fresh snapshot.
 */
const useMemorizeCountdown = (run: RunState): MemorizeCountdown | null => {
    const memorizing = run.status === 'memorize';
    const snapshotMs = run.timerState.memorizeRemainingMs;
    const [countdown, setCountdown] = useState<MemorizeCountdown | null>(null);
    // The store's own start (`memorizeClock.ts`): until the board is dealt it has not begun.
    const clock = useSyncExternalStore(subscribeMemorizeClock, getMemorizeClock, getMemorizeClock);
    useEffect(() => {
        if (!memorizing) {
            const clear = window.setTimeout(() => setCountdown(null), 0);
            return () => window.clearTimeout(clear);
        }
        const startedAt = clock?.startedAt ?? null;
        const totalMs = Math.max(0, clock?.durationMs ?? snapshotMs ?? 0);
        const read = (): MemorizeCountdown => {
            const elapsed = startedAt === null ? 0 : Math.max(0, Date.now() - startedAt);
            const remaining = Math.max(0, totalMs - elapsed);
            return {
                seconds: Math.ceil(remaining / 1000),
                progress: totalMs > 0 ? Math.min(1, elapsed / totalMs) : 1,
                windowSeconds: Math.ceil(totalMs / 1000)
            };
        };
        // Timer-set so the render never sets state; the first read lands on the next tick.
        const first = window.setTimeout(() => setCountdown(read()), 0);
        const tick = window.setInterval(() => setCountdown(read()), MEMORIZE_TICK_MS);
        return () => {
            window.clearTimeout(first);
            window.clearInterval(tick);
        };
    }, [memorizing, snapshotMs, clock]);
    if (!memorizing) {
        return null;
    }
    const snapshotSeconds = Math.ceil(Math.max(0, snapshotMs ?? 0) / 1000);
    return countdown ?? { seconds: snapshotSeconds, progress: 0, windowSeconds: snapshotSeconds };
};

const RunShell = ({
    run,
    playtest = false,
    personalBestDepth,
    musicCredit = null,
    feedback,
    feedbackPriority = 'info',
    onboardingLine,
    hintLine = null,
    politeAnnouncement,
    tools,
    onPause,
    onGreetResident,
    reduceMotion = false,
    sfxGain = 0,
    shellLayout = 'desktop'
}: RunShellProps): ReactElement => {
    // The looking glass carries its clock in its chip: the board cannot show when it will turn.
    const mutatorTitles = run.activeMutators.map((id) =>
        id === 'looking_glass'
            ? lookingGlassHudTitle(lookingGlassMatchesUntilTurn(runNonNegativeInteger(run.matchResolutionsThisFloor)))
            : MUTATOR_CATALOG[id]?.title ?? id
    );
    // The total counts up to what a break paid (thesis §45.2): the rise is the part the player
    // watches land, and a number that snaps from 70 to 575 gives it nothing to look at.
    const shownScore = useCountUp(runNonNegativeInteger(run.stats.totalScore), { reduceMotion });
    const compactHud = shellLayout?.startsWith('phone') ?? false;
    const formatStat = (value: number): string => compactHud && value >= 10_000 ? compactStat.format(value) : value.toLocaleString();
    const meter = runChainMeter(run);
    const tier = runChainTier(run);
    const chain = runNonNegativeInteger(run.stats.currentStreak);
    // Links the combo brought down the stairs: the whole ladder carries until a miss, and saying
    // how much of it arrived with the player is what makes a floor opening at Fever read as earned.
    const carried = Math.min(chain, runNonNegativeInteger(run.comboLinksCarried));
    // The ladder above the ladder: the combo's heat stage (`combo-heat-rules.ts`), which keeps the
    // HUD escalating past Fever - flames up the rail, an aura on the number, a hotter palette.
    const heat = comboHeatLevels(chain);
    const temper = comboHeatThemeForRun(run);
    // The combo pays (`combo-pay-rules.ts`, rules 106): the number beside the combo is what a match is paid at.
    const paysMatch = comboPays(run);
    const matchMultiplier = paysMatch ? runComboMultiplier(run) : chainRungScoreMultiplier(tier);
    // One set of words for the stages on the HUD, whatever the temper: its colours are the run's, its words were noise.
    const stageWords = paysMatch ? COMBO_HEAT_THEMES[0]!.labels : temper.labels;
    // Cash in (`combo-cash-in-rules.ts`, `?combo2=1` only): what the streak has paid into the pot, unbanked.
    const cashIn = comboCashInActive(run);
    const pot = runComboPot(run);
    const comboLost = useComboLost(chain, matchMultiplier, runNonNegativeInteger(run.comboCashIns), pot.score);
    const comboBanked = useComboBanked(run.lastComboCashIn);
    const rungs = chainTierRungs(run.board?.pairCount ?? null);
    // One rule for what the chain is climbing toward, so the ladder, the goal copy and the lean-in
    // below can never disagree about which rung is next or how far off it is.
    const approach = chainRungApproach(meter.momentum, run.board?.pairCount ?? null);
    const nextTier = approach.next;
    const chainMeterDropping = useChainMeterDrop(meter.momentum, rungs.clean);
    const chainMeterArriving = useChainMeterFeverArrival(meter.full);
    const memorize = useMemorizeCountdown(run);
    // The window closing is the one thing the study period never said. Only the HUD answers it:
    // the player's task right now is looking at the board, so the stage must not be touched.
    const urgency = memorizeUrgency(memorize?.progress ?? 0);
    useStudyClosingBeats(memorize?.seconds ?? null, urgency.closing, sfxGain, reduceMotion);
    const turnsTaken = turnsTakenThisFloor(run);
    const parTurns = parTurnsForRun(run);
    // The run's remaining life, in the only currency that can end it while the player keeps
    // playing: misses before one ends the run (`miss-bank.ts`). A run with no bank shows none.
    const missesRemaining = missesLeft(run);
    const missesEarned = useMissEarned(missesRemaining);
    const pairCount = run.board?.pairCount ?? 0;
    const realm = runRealmId(run);
    const swayLead = realm ? leadingSway(runRealmSway(run), realm) : null;
    const realmSeverity = runRealmSeverity(run);
    const weatherIn = realm ? turnsUntilRealmWeather(realm, realmSeverity, runNonNegativeInteger(run.turnsThisFloor)) : 0;
    const realmSecondary = runRealmSecondaryId(run);
    const comingWeather = nextRealmWeather(run);
    // Dread (`dread-rules.ts`): where the run is, never how it plays. A shared game counts floors to an end instead.
    const dread = isPassAndPlayRun(run.passAndPlay) ? null : dreadTier(dreadForRun(run));
    // The milestone ahead (`milestone-rules.ts`), as a share of the act: effort follows the fraction left.
    const milestone = isPassAndPlayRun(run.passAndPlay) ? null : nextMilestone(run.board?.level ?? 1, run.runRulesVersion);
    // Endless's rent (`endless-rent-rules.ts`): what this floor owes, shown in the milestone's place.
    const rent = endlessRentDue(run);

    // The caption under the board: a kicker naming the moment, then the one sentence about it. The
    // announcer clears its line to an empty string between beats, which is no line at all.
    const objective = getSecondaryObjectiveProgress(run);
    const elementalGoal = objective?.id === 'amplified_reaction' || objective?.id === 'calm_reaction' ? objective : null;
    const said = feedback || null;
    // The Warden states its rules in the study window, before the first flip (DGE-005).
    const warden = isWardenFloor(run.board);
    const line = memorize
        ? said ?? (warden ? RUN_SHELL_LINE_COPY.wardenStudy(wardenRedealEvery(run)) : RUN_SHELL_LINE_COPY.study(pairCount, memorize.windowSeconds))
        : said ?? onboardingLine ?? hintLine ?? null;
    const lineTone = said ? feedbackPriority : 'info';
    const kicker = memorize
        ? warden
            ? RUN_SHELL_LINE_COPY.wardenKicker
            : RUN_SHELL_LINE_COPY.studyKicker
        : lineTone === 'error'
          ? RUN_SHELL_LINE_COPY.missKicker
          : !said && onboardingLine
            ? RUN_SHELL_LINE_COPY.firstFloorKicker
            : !said && hintLine
              ? RUN_SHELL_LINE_COPY.newItemKicker
            : RUN_SHELL_LINE_COPY.chainKicker(chain, CHAIN_TIER_LABELS[tier]);
    const kickerTier = memorize || lineTone === 'error' || (!said && (onboardingLine || hintLine)) ? 'none' : tier;
    const visibleTools = tools.filter((tool) => tool.charges === undefined || tool.charges > 0 || tool.armed);

    // A tool that just came into the hand glows for a moment (`runShellFreshTools.ts`).
    const freshTimers = useRef(new Set<ReturnType<typeof setTimeout>>());
    const [freshTools, setFreshTools] = useState<ReadonlySet<string>>(() => new Set());
    useEffect(() => {
        const { counts, risen } = risenToolCharges(toolChargeBaseline(run.runSeed), tools);
        rememberToolCharges(run.runSeed, counts);
        if (risen.length === 0) return;
        // The counts are read against a baseline outside React (it outlives the remount between floors),
        // so the glow is set from the effect that compares them, once per rise.
         
        setFreshTools((current) => new Set([...current, ...risen]));
        const timer = setTimeout(() => {
            freshTimers.current.delete(timer);
            setFreshTools((current) => new Set([...current].filter((id) => !risen.includes(id))));
        }, TOOL_FRESH_MS);
        freshTimers.current.add(timer);
    }, [tools, run.runSeed]);
    useEffect(() => () => freshTimers.current.forEach(clearTimeout), []);

    /*
     * A phone folds the dock into one Items button beside Pause. Ten tools in two rows took a
     * quarter of an upright phone and left the board a strip in the middle; the board is the game,
     * and the tools are reached for a few times a floor. The tray opens over the board rather than
     * pushing it, so the board never refits when the player looks in the bag, and it closes again
     * once a tool is chosen or the floor changes (keyed on the floor, so no effect has to reset it).
     */
    const compactDock = shellLayout === 'phone-portrait' || shellLayout === 'phone-landscape';
    const floorLevel = run.board?.level ?? 0;
    const [trayOpenOnFloor, setTrayOpenOnFloor] = useState<number | null>(null);
    const trayOpen = compactDock && trayOpenOnFloor === floorLevel;
    // Escape closes the open tray and nothing else. Caught on the window in the capture phase so it
    // runs before the game screen's pause shortcut (capture on the document), which then sees it handled.
    useEffect(() => {
        if (!trayOpen) return;
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            event.preventDefault();
            setTrayOpenOnFloor(null);
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [trayOpen]);
    const armedTool = visibleTools.find((tool) => tool.armed);
    // Fit undoes a pinch, so once there is a pinch to undo it stands on the bar beside Items.
    const barTools = compactDock ? visibleTools.filter((tool) => tool.id === 'fit' && !tool.disabled) : [];
    const trayTools = compactDock ? visibleTools.filter((tool) => !barTools.includes(tool)) : visibleTools;
    const usableToolCount = trayTools.filter((tool) => !tool.disabled).length;
    const chooseTool = (tool: RunShellTool): void => {
        if (compactDock) {
            setTrayOpenOnFloor(null);
        }
        tapToolPress(reduceMotion);
        tool.onClick();
    };
    // Number keys 1-9 use the dock's tools, left to right (2026-11-13): a keyboard player could
    // reach a tool only by tabbing to the dock, where Slay the Spire puts its cards on the numbers.
    const toolKeyRef = useRef({ tools: visibleTools, choose: chooseTool, live: false });
    const keyBindings = useKeyBindings();
    const toolKeysLive = run.status === 'playing' || run.status === 'memorize' || run.status === 'resolving';
    useEffect(() => {
        toolKeyRef.current = { tools: visibleTools, choose: chooseTool, live: toolKeysLive };
    });
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
            const slot = toolSlotForCode(currentKeyBindings(), event.code);
            if (slot === null) return;
            const target = event.target;
            if (target instanceof HTMLElement && (target.closest('input, textarea, select, [role="dialog"]') || target.isContentEditable)) return;
            const { tools: keyed, choose, live } = toolKeyRef.current;
            const tool = keyed[slot];
            if (!live || !tool || tool.disabled) return;
            event.preventDefault();
            choose(tool);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);
    // Under a pad the key hints in the titles go (SR-C2): the pad has no 1-9 or P.
    const padPrompts = useGamepadPrompts();
    const toolKey = (tool: RunShellTool): string | undefined => {
        const action = TOOL_KEY_ACTIONS[visibleTools.indexOf(tool)];
        return action && keyBindings[action] ? keyCodeLabel(keyBindings[action]) : undefined;
    };
    const toolButton = (tool: RunShellTool): ReactElement => (
        <button
            aria-keyshortcuts={toolKey(tool)}
            aria-label={tool.name ?? tool.title ?? tool.label}
            aria-pressed={tool.armed !== undefined ? tool.armed : undefined}
            className={`${styles.tool} ${tool.armed ? styles.toolArmed : ''}`.trim()}
            data-fresh={freshTools.has(tool.id) ? 'true' : undefined}
            data-testid={`tool-${tool.id}`}
            disabled={tool.disabled}
            key={tool.id}
            onClick={() => chooseTool(tool)}
            title={compactDock ? undefined : !padPrompts && toolKey(tool) && tool.title ? `${tool.title} (${toolKey(tool)})` : tool.title}
            type="button"
        >
            <span className={styles.toolGlyph}>{tool.glyph}</span>
            <span className={styles.toolLabel}>{tool.label}</span>
            {tool.charges !== undefined && tool.charges > 0 ? (
                <span aria-hidden="true" className={styles.toolCount}>
                    {tool.charges}
                </span>
            ) : null}
        </button>
    );

    /*
     * One tab stop for the dock, re-synced on every render.
     *
     * Keying this on the visible tool ids was not enough, measured in a real run: the dock held
     * FOUR tab stops on arrival and only fell to one after a modal had opened and closed. A tool
     * stays mounted and goes `disabled` when its charges run out, so the id list never changed
     * while the set of buttons roving applies to did - `getToolbarButtons` skips disabled ones, and
     * the ones it skipped kept the `tabIndex 0` React gave them.
     *
     * Every render, then, and the current stop is passed back in so a player arrowing along the
     * dock is not yanked to the first tool by the next score tick. When that stop is gone -
     * spent, hidden - `syncToolbarTabIndices` falls back to the first button, which is where a
     * fresh Tab into a toolbar belongs.
     */
    const dockRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        const root = dockRef.current;
        if (!root) {
            return;
        }
        const current = root.querySelector<HTMLElement>('button[tabindex="0"]:not([disabled])');
        syncToolbarTabIndices(root, current);
    });
    // Spending the last bomb takes Bomb out of the dock while it holds focus; focus stays in the
    // dock, on the tool that took its place, rather than falling to the top of the page.
    useFocusLossRecovery(dockRef, {
        selector: 'button',
        onRecovered: (next) => syncToolbarTabIndices(dockRef.current, next)
    });

    const ladderStyle = {
        '--chain-meter-clean': `${(meter.ticks.clean * 100).toFixed(1)}%`,
        '--chain-meter-sharp': `${(meter.ticks.sharp * 100).toFixed(1)}%`,
        '--chain-meter-fill': `${(meter.fill * 100).toFixed(1)}%`,
        '--chain-meter-fill-n': meter.fill.toFixed(3)
    } as CSSProperties;

    const rung = (
        tierName: 'fever' | 'sharp' | 'clean' | 'none',
        label: string,
        position: string
    ): ReactElement => (
        <span
            aria-hidden="true"
            className={styles.rung}
            data-rung={tierName}
            data-rung-reached={tierName === 'none' || meter.momentum >= rungs[tierName] ? 'true' : 'false'}
            /* The rung being climbed to, and whether it is one pair off. A rung the chain is merely
               heading for is marked all the way up; only the last step is a moment. */
            data-rung-next={tierName === nextTier ? 'true' : undefined}
            data-rung-imminent={tierName === nextTier && approach.imminent ? 'true' : undefined}
            style={{ '--rung-at': position } as CSSProperties}
        >
            <span className={styles.rungTick} />
            <span className={styles.rungLabel}>
                {label}
                <span className={styles.rungMultiplier}>×{chainRungScoreMultiplier(tierName)}</span>
            </span>
        </span>
    );

    return (
        <div
            className={styles.shell}
            data-layout={shellLayout}
            data-chain-tier={tier}
            data-combo-stage={heat.stage}
            data-paused={run.status === 'paused' ? 'true' : 'false'}
            data-combo-theme={temper.id}
            data-memorize={memorize ? 'true' : 'false'}
            data-testid="run-shell"
            style={{ '--combo-heat': heat.heat, '--combo-aura': heat.aura, '--combo-hue': `${heat.hueDeg}deg`, '--combo-flame': temper.colors[heat.stageIndex], '--combo-surge': heat.surge } as CSSProperties}
        >
            <header className={styles.head} data-testid="game-hud">
                <div className={styles.stats} role="group" aria-label={tr.s("Run stats")}>
                    <div className={styles.identity}>
                        {/* A shared game runs to an agreed number of floors, so the floor count is a
                            progress reading rather than a depth reading. */}
                        <span
                            className={styles.floor}
                            data-personal-best={personalBestDepth ? 'true' : undefined}
                            data-testid="hud-floor"
                        >
                            <span className={styles.floorWord}>{tr.s("Floor")}</span>{' '}
                            <span className={styles.floorNumber}>
                                {isPassAndPlayRun(run.passAndPlay)
                                    ? PASS_AND_PLAY_COPY.floorProgress(run.board?.level ?? 1, PASS_AND_PLAY_FLOORS)
                                    : String(run.board?.level ?? 1)}
                            </span>
                            {personalBestDepth ? (
                                <span
                                    aria-label={RUN_SHELL_LABELS.personalBestAria}
                                    className={styles.personalBest}
                                    data-testid="hud-personal-best"
                                    role="img"
                                >
                                    {compactHud ? '✦' : RUN_SHELL_LABELS.personalBest}
                                </span>
                            ) : null}
                            {run.descentPace === 'fast' ? (
                                <span
                                    aria-label={RUN_SHELL_LABELS.testPaceAria}
                                    className={styles.personalBest}
                                    data-testid="hud-test-pace"
                                    role="img"
                                    title={RUN_SHELL_LABELS.testPaceAria}
                                >
                                    {RUN_SHELL_LABELS.testPace}
                                </span>
                            ) : null}
                            {playtest ? (
                                <span
                                    aria-label={PLAYTEST_COPY.tagAria}
                                    className={styles.personalBest}
                                    data-testid="hud-playtest"
                                    role="img"
                                    title={PLAYTEST_COPY.tagAria}
                                >
                                    {/* A phone's head row has no room for "Playtest" beside a deep score: a short word, readable without the tooltip a touch screen never shows. */}
                                    {compactHud ? PLAYTEST_COPY.tagShort : PLAYTEST_COPY.tag}
                                </span>
                            ) : null}
                            {dread ? (
                                <span
                                    aria-label={DREAD_HUD_COPY.aria(dread.tier.name, dread.next.name, dread.fraction, dread.beyond)}
                                    className={styles.dread}
                                    data-dread-tier={dread.tier.id}
                                    data-testid="hud-dread"
                                    role="img"
                                    style={{ '--dread-fill': dread.fraction, ...(realm ? { '--dread-next': REALMS[realm].color } : {}) } as CSSProperties}
                                    title={DREAD_HUD_COPY.title}
                                >
                                    {/* The Dread's eye (DGE-030): shut at Quiet, opening a step a tier, wide and red at It is coming. */}
                                    <svg aria-hidden="true" className={styles.dreadEye} data-dread-eye={dreadEyeOpen(dread.tier.id).toFixed(2)} viewBox="0 0 24 14">
                                        <path d="M1 7Q12 -2 23 7Q12 16 1 7Z" fill="#140d0b" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                                        <ellipse cx="12" cy="7" rx={2.2 + 2.6 * dreadEyeOpen(dread.tier.id)} ry={0.4 + 4.6 * dreadEyeOpen(dread.tier.id)} fill="var(--dread-iris, #c9a56f)" />
                                        <ellipse cx="12" cy="7" rx="0.9" ry={0.2 + 2.8 * dreadEyeOpen(dread.tier.id)} fill="#0a0706" />
                                    </svg>
                                    <span className={styles.dreadTier}>{dread.tier.name}{DREAD_HUD_COPY.beyond(dread.beyond)}</span>
                                    {compactHud ? null : (
                                        <span aria-hidden="true" className={styles.dreadNext}>
                                            <span className={styles.dreadBar} />
                                            {dread.next.name}
                                        </span>
                                    )}
                                </span>
                            ) : null}
                        </span>
                        {milestone ? (
                            <span
                                aria-label={
                                    rent
                                        ? MILESTONE_HUD_COPY.rentAria(rent.paid, rent.rent)
                                        : MILESTONE_HUD_COPY.aria(milestone.name, milestone.floorsDone, milestone.floorsTotal)
                                }
                                className={styles.milestone}
                                data-rent-paid={rent ? (rent.paid >= rent.rent ? 'true' : 'false') : undefined}
                                data-testid="hud-milestone"
                                role="img"
                                style={{ '--milestone-fill': rent ? Math.min(1, rent.paid / rent.rent) : milestone.fraction } as CSSProperties}
                                title={rent ? MILESTONE_HUD_COPY.rentTitle : MILESTONE_HUD_COPY.title}
                            >
                                {compactHud ? null : (
                                    <span className={styles.milestoneName}>{rent ? MILESTONE_HUD_COPY.rentName : MILESTONE_HUD_COPY.name(milestone.name)}</span>
                                )}
                                <span className={styles.milestoneFraction}>
                                    {rent ? MILESTONE_HUD_COPY.rentFraction(rent.paid, rent.rent) : MILESTONE_HUD_COPY.fraction(milestone.floorsDone, milestone.floorsTotal)}
                                </span>
                                <span aria-hidden="true" className={styles.milestoneBar} />
                            </span>
                        ) : null}
                        {missesRemaining != null ? (
                            <span className={styles.lives} data-testid="hud-misses-left"
                                data-low={missesRemaining <= 1 ? 'true' : undefined}
                                data-miss-earned={missesEarned > 0 ? 'true' : undefined}
                                role="img" aria-label={tr`${plural(missesRemaining, { one: '{0} life', other: '{0} lives' })} left`}
                                title={MISS_BANK_TITLE}>
                                <svg aria-hidden="true" viewBox="0 0 32 36" data-life-icon="relic-heart">
                                    <path d="m16 33-12-13-2-10 5-6 5-1 4 5 4-5 5 1 5 6-2 10Z" fill="#2b1c20" stroke="#ae8247" strokeWidth="1.5" strokeLinejoin="round" />
                                    <path d="m16 29-10-11-1-7 4-5 3-.5 4 6 4-6 3 .5 4 5-1 7Z" fill="var(--life-stone)" />
                                    <path d="m5 11 7-5.5 4 6-7 4Z" fill="var(--life-light)" />
                                    <path d="m16 11.5 4-6 7 5.5-4 4.5Z" fill="#bb6557" />
                                    <path d="m9 15.5 7-4 7 4L16 29Z" fill="var(--life-stone)" />
                                    <path d="m6 18 3-2.5L16 29Zm17-2.5 3 2.5-10 11Z" fill="#491f2d" />
                                    <path d="m4 10 4-5 4-1m8 0 5 1 3 5M16 29V15" fill="none" stroke="#edc58a" strokeWidth=".8" strokeLinecap="round" opacity=".8" />
                                    <path d="m16 1 1.5 2L16 5l-1.5-2Z" fill="#edc58a" />
                                </svg>
                                <span className={styles.lifeCount}>{missesRemaining}</span>
                                <span className={styles.lifeLabel}>{missesRemaining === 1 ? tr.s('life') : tr.s('lives')}</span>
                                {missesEarned > 0 ? <span className={styles.parEarned} data-testid="hud-miss-earned">{RUN_SHELL_PAR_COPY.earned(missesEarned)}</span> : null}
                            </span>
                        ) : null}
                        {elementalGoal ? (
                            <p className={styles.featuredGoal} data-testid="featured-floor-goal" role="status" aria-live="polite"
                                title={`${elementalGoal.condition} ${elementalGoal.reward}`}>
                                {FEATURED_FLOOR_GOAL_COPY.label} {recipeWords(elementalGoal.id === 'calm_reaction' ? FEATURED_FLOOR_GOAL_COPY.calm : FEATURED_FLOOR_GOAL_COPY.amplified)}
                                {' · '}{elementalGoal.state === 'completed' ? FEATURED_FLOOR_GOAL_COPY.secured : elementalGoal.reward}
                            </p>
                        ) : null}
                        <details className={styles.context} data-testid="run-details" onKeyDown={(event) => {
                            if (event.key !== 'Escape') return;
                            event.preventDefault();
                            event.stopPropagation();
                            event.currentTarget.open = false;
                            event.currentTarget.querySelector('summary')?.focus();
                        }}>
                            <summary tabIndex={0} aria-label={tr.s("Run details")} title={tr.s("Turns, realm and modifiers")}><span aria-hidden="true">···</span></summary>
                            <div className={styles.contextPanel}>
                                {/* Secondary run readings remain available without filling the top bar. */}
                                <span
                                    className={styles.par}
                                    data-ceiling-near={missesRemaining != null && missesRemaining <= 1 ? 'true' : undefined}
                                    data-testid="hud-par"
                                >
                                    <span
                                        aria-label={RUN_SHELL_PAR_COPY.aria(turnsTaken, parTurns, missesRemaining)}
                                        role="img"
                                        title={RUN_SHELL_PAR_COPY.title}
                                    >
                                        <span className={styles.parNumbers}>
                                            {turnsTaken} of {parTurns}
                                        </span>
                                        <span className={styles.parWord}> turns</span>

                                    </span>
                                </span>
                                {/* The realm (`realm-rules.ts`): where this floor is, how hard the weather blows,
                                    and how many turns until it comes, available in the details disclosure. */}
                                {realm ? (
                                    <span className={styles.realmAnchor}>
                                    <span
                                        aria-label={realmWeatherClockRuns(realmSeverity) ? REALM_HUD_COPY.aria(realm, realmSeverity, comingWeather?.name ?? REALMS[realm].weather, weatherIn, realmSecondary) : REALM_HUD_COPY.ariaNoClock(realm, realmSeverity, realmSecondary)}
                                        className={styles.realm}
                                        data-peak-next={comingWeather?.peak ? 'true' : undefined}
                                        data-realm={realm}
                                        data-weather-soon={weatherIn === 1 ? 'true' : undefined}
                                        data-testid="hud-realm"
                                        role="img"
                                        style={{ '--realm-color': REALMS[realm].color } as CSSProperties}
                                    >
                                        <span className={styles.realmName}>{REALM_HUD_COPY.name(realm, realmSeverity, realmSecondary)}</span>
                                        {/* The weather's own clock runs on a raging floor only; elsewhere the cards make the weather. */}
                                        {realmWeatherClockRuns(realmSeverity) ? (
                                            <span className={styles.realmClock} data-testid="hud-realm-clock">
                                                {REALM_HUD_COPY.clock(comingWeather?.name ?? REALMS[realm].weather, weatherIn)}
                                            </span>
                                        ) : null}
                                        {/* The sway: the realm the player's matches lean the floor toward, from two pairs. */}
                                        {swayLead && swayLead.pairs >= 2 ? (
                                            <span
                                                className={styles.realmSway}
                                                data-sway-near={swayLead.pairs >= REALM_SWAY_TIP - 1 ? 'true' : undefined}
                                                data-testid="hud-realm-sway"
                                                style={{ '--sway-color': REALMS[swayLead.realm].color } as CSSProperties}
                                            >
                                                {REALM_HUD_COPY.sway(swayLead.realm, swayLead.pairs, REALM_SWAY_TIP)}
                                            </span>
                                        ) : null}
                                    </span>
                                    {/* The elements' stacks and the streak in hand (`element-resonance-rules.ts`), hung under the chip. */}
                                    <ElementResonanceStrip run={run} />
                                    </span>
                                ) : null}
                                {mutatorTitles.length > 0 && shellLayout !== 'phone-portrait' ? (
                                    <span className={styles.mutator} data-testid="hud-mutators" title={tr.s("Mutator")}>
                                        {mutatorTitles.map((title, index) => (
                                            <Fragment key={run.activeMutators[index]}>
                                                {index > 0 ? ' · ' : null}
                                                <MutatorGlyph className={styles.mutatorGlyph} id={run.activeMutators[index]!} live={!reduceMotion} />
                                                {title}
                                            </Fragment>
                                        ))}
                                    </span>
                                ) : null}
                                {/* A seeded trial or an authored challenge: what this run is, and the modifiers it plays under. */}
                                {run.dailySeed ? (
                                    <span className={styles.music} data-testid="hud-trial">
                                        {trialRunLabel(run.dailySeed.dateKey)}
                                        {trialModifiers(run.dailySeed.dateKey).length > 0 ? ` · ${trialModifiersLine(trialModifiers(run.dailySeed.dateKey))}` : ''}
                                    </span>
                                ) : null}
                                {authoredChallenge(run.challengeId) ? (
                                    <span className={styles.music} data-testid="hud-challenge">
                                        {CHALLENGE_COPY.runLabel(authoredChallenge(run.challengeId)!.name)} · {authoredChallenge(run.challengeId)!.premise}
                                    </span>
                                ) : null}
                                {musicCredit ? (
                                    <span className={styles.music} data-testid="hud-music" title={DAILY_MUSIC_COPY.title}>
                                        {musicCredit}
                                    </span>
                                ) : null}

                            </div>
                        </details>
                        {/* Only on a shared game. The run's own score stays: the table is still playing
                            one run together, and these say who has earned which part of it. */}
                        {isPassAndPlayRun(run.passAndPlay) ? (
                            <span aria-label={PASS_AND_PLAY_COPY.seatsLabel} className={styles.seats} data-testid="hud-pass-and-play" role="group">
                                {run.passAndPlay.seats.map((seat, index) => (
                                    <span
                                        aria-label={PASS_AND_PLAY_COPY.seatAnnouncement(seat.label, seat.score, seat.bestChain)}
                                        className={styles.seat}
                                        data-active={index === run.passAndPlay?.activeSeatIndex ? 'true' : 'false'}
                                        data-testid={`hud-seat-${seat.id}`}
                                        key={seat.id}
                                        role="img"
                                    >
                                        {/* Both names ship and CSS picks one: the row has to narrow
                                            without the seat count changing what it means, and the
                                            aria-label carries the full name either way. */}
                                        <span aria-hidden="true" className={styles.seatLabel}>
                                            <span className={styles.seatLabelLong}>{seat.label}</span>
                                            <span className={styles.seatLabelShort}>
                                                {PASS_AND_PLAY_COPY.seatShortLabel(index + 1)}
                                            </span>
                                        </span>
                                        <span aria-hidden="true" className={styles.seatScore}>
                                            {seat.score.toLocaleString()}
                                        </span>
                                    </span>
                                ))}
                            </span>
                        ) : null}
                    </div>

                    {/* The rule the head is set on. During the study period it carries the clock as
                        a bar, and the count sits on it where the eye lands first. */}
                    <span aria-hidden="true" className={styles.headRule}>
                        {memorize ? (
                            <span
                                className={styles.memorizeBar}
                                data-closing={urgency.closing ? 'true' : undefined}
                                data-testid="hud-memorize-bar"
                                style={
                                    {
                                        width: `${(memorize.progress * 100).toFixed(1)}%`,
                                        '--memorize-urgency': urgency.level
                                    } as CSSProperties
                                }
                            />
                        ) : null}
                    </span>

                    <span className={styles.score} data-testid="hud-score">
                        <span className={styles.scoreLabel}>{tr.s("Score")}</span>
                        <span className={styles.scoreValue} title={shownScore.toLocaleString()} aria-label={tr`${shownScore.toLocaleString()} points`}>{formatStat(shownScore)}</span>
                        {/* The purse (run-store-rules.ts), beside the score it is earned with. */}
                        <span className={styles.gold} data-testid="hud-gold" title={RUN_SHELL_LABELS.goldTitle}>
                            <span className={styles.goldValue} title={runGold(run).toLocaleString()}>{formatStat(runGold(run))}</span>{' '}
                            <span className={styles.goldLabel}>{RUN_SHELL_LABELS.gold}</span>
                        </span>
                    </span>

                    {/* The ladder you are climbing. Peggle's multiplier reads at a glance because it
                        is a meter; this is that meter turned on its side, with the rungs named and
                        the rung's worth — the multiplier a break here is scored with — set beside the
                        marker (thesis §30.3a). A tier that only exists in the rules is a tier the
                        player never planned around. */}
                    <div
                        className={styles.chain}
                        // A phone folds the row away at no combo; it stays up while it says what a miss broke.
                        data-chain-active={chain > 0 || isZoneActive(run) || comboLost ? 'true' : 'false'}
                        data-chain-tier={tier}
                        data-meter-arrive={chainMeterArriving ? 'true' : 'false'}
                        data-meter-drop={chainMeterDropping ? 'true' : 'false'}
                        data-meter-full={meter.full ? 'true' : 'false'}
                        data-testid="hud-chain"
                        style={ladderStyle}
                    >
                        <span
                            aria-label={CHAIN_BEAT_COPY.meterLabel(meter.momentum, meter.feverAt, meter.full, meter.tier, run.board?.floorArchetypeId)}
                            className={styles.ladder}
                            data-chain-tier={meter.tier}
                            data-meter-drop={chainMeterDropping ? 'true' : 'false'}
                            data-meter-fill={meter.fill.toFixed(3)}
                            data-meter-full={meter.full ? 'true' : 'false'}
                            data-testid="hud-chain-meter"
                            role="img"
                        >
                            <span className={styles.ladderRail} />
                            {rung('fever', CHAIN_TIER_LABELS.fever, '100%')}
                            {rung('sharp', CHAIN_TIER_LABELS.sharp, 'var(--chain-meter-sharp)')}
                            {rung('clean', CHAIN_TIER_LABELS.clean, 'var(--chain-meter-clean)')}
                            {rung('none', tr.s('Lone'), '0%')}
                            <span className={styles.ladderFlames} data-testid="hud-chain-flames" />
                            {/* The beam of plasma up the rail (`PlasmaRail.tsx`). */}
                            <PlasmaRail colour={temper.colors[heat.stageIndex] ?? '#ffb34b'} combo={chain} fill={meter.fill} reduceMotion={reduceMotion} />
                            <span className={styles.ladderFill} />
                            <span className={styles.ladderMarker} />
                        </span>
                        <div className={styles.chainRead}>
                            {/* The combo is the headline: it carries floor to floor until a miss.
                                The rung below it is this floor's pop multiplier, and restarts. */}
                            <span
                                className={styles.combo}
                                data-combo={chain}
                                data-combo-carried={carried > 0 ? 'true' : 'false'}
                                data-testid="hud-combo"
                            >
                                <span className={styles.comboCount} key={chain}>
                                    {chain}
                                </span>
                                <span className={styles.comboLabel}>
                                    <span data-testid="hud-combo-stage">
                                        {/* The stage and its numeral wrap as one: "Legendary" then a lone "II" read as two things. */}
                                        {stageWords[heat.stage] ? <>{tr.s("Combo ·")} <span className={styles.comboStageWord}>{comboStageLabel(stageWords, chain)}</span></> : tr.s('Combo')}
                                    </span>
                                    {isZoneActive(run) ? (
                                        <span className={styles.comboPerks} data-perks-active="true" data-testid="hud-zone">
                                            ZONE
                                        </span>
                                    ) : null}
                                </span>
                            </span>
                            <span className={styles.tierRow}>
                                <span
                                    aria-label={
                                        paysMatch
                                            ? tr`Your matches pay ×${matchMultiplier}. ${CHAIN_BEAT_COPY.rungValue(tier, run.board?.floorArchetypeId)}`
                                            : CHAIN_BEAT_COPY.rungValue(tier, run.board?.floorArchetypeId)
                                    }
                                    className={styles.rungValue}
                                    data-chain-tier={tier}
                                    data-match-multiplier={matchMultiplier}
                                    data-rung-multiplier={chainRungScoreMultiplier(tier)}
                                    data-testid="hud-chain-rung-value"
                                    role="img"
                                >
                                    {`×${matchMultiplier}`}
                                </span>
                                {comboLost ? (
                                    <span
                                        aria-live="polite"
                                        className={styles.comboLost}
                                        data-reduce-motion={reduceMotion ? 'true' : undefined}
                                        data-testid="hud-combo-lost"
                                    >
                                        {RUN_SHELL_LABELS.comboLost(comboLost.links, comboLost.multiplier, comboLost.pot)}
                                    </span>
                                ) : null}
                                {comboBanked ? (
                                    <span
                                        aria-live="polite"
                                        className={styles.comboBanked}
                                        data-reduce-motion={reduceMotion ? 'true' : undefined}
                                        data-testid="hud-combo-banked"
                                    >
                                        {RUN_SHELL_LABELS.comboBanked(comboBanked.score, comboBanked.combo, bankKeeps(comboBanked.combo))}
                                    </span>
                                ) : null}
                                {cashIn && comboPotHasValue(pot) ? (
                                    <span className={styles.comboPot} data-testid="hud-combo-pot" title={RUN_SHELL_LABELS.comboPotTitle}>
                                        {RUN_SHELL_LABELS.comboPot(pot.score, pot.gold)}
                                    </span>
                                ) : null}
                            </span>
                        </div>
                    </div>
                </div>

                {memorize ? (
                    <div
                        className={styles.memorizeHead}
                        data-closing={urgency.closing ? 'true' : undefined}
                        data-testid="hud-memorize"
                        style={{ '--memorize-urgency': urgency.level } as CSSProperties}
                    >
                        <span className={styles.memorizeTitle}>
                            {tr.s("Memorize")} <span className={styles.memorizeCount}>· {memorize.seconds}</span>
                        </span>
                        <span className={styles.memorizeHint}>{MEMORIZE_SKIP_COPY.hint}</span>
                    </div>
                ) : null}
            </header>

            <footer className={styles.foot} data-testid="game-action-dock">
                {onGreetResident ? <FloorResident key={`${run.runSeed}:${run.board?.level ?? 0}`} onGreet={onGreetResident} run={run} /> : null}
                {/*
                  * The caption under the board is no longer drawn (2026-09-30): the owner read it as
                  * filler - a sentence restating what the board, the combo and the score pop had just
                  * shown. It stays in the page for screen readers and for the tests that read what
                  * the HUD said, and takes no room on the stage.
                  */}
                {line ? (
                    <div className={styles.srOnly} data-testid="run-shell-caption">
                        <span className={styles.kicker} data-chain-tier={kickerTier}>
                            {kicker}
                        </span>
                        {/*
                          * A status line for what only it says - the study window, the first
                          * floor's prompt - and silent while it echoes the announcer. `feedback`
                          * is the text the HUD's own polite region (below) and the board's score
                          * pop already speak, so a live caption made a screen reader say every
                          * bomb, flinch and lantern twice, measured in a real run.
                          */}
                        <p
                            aria-live={said ? 'off' : undefined}
                            className={`${styles.line} ${lineTone === 'error' ? styles.lineError : ''}`.trim()}
                            data-run-shell-line-tone={lineTone}
                            data-testid="run-shell-line"
                            role="status"
                        >
                            {line}
                        </p>
                    </div>
                ) : null}
                <span aria-hidden="true" className={styles.footRule} />
                {/*
                  * The one `role="toolbar"` this game ships, and until Gen 258 it declared the role
                  * and wired none of the pattern: measured in a real run, all nine dock buttons
                  * carried `tabIndex 0` - nine tab stops where the role promises one - and
                  * ArrowRight on the first tool left focus exactly where it was. Opening and
                  * closing any modal then rearranged them, because `acquireToolbarRovingPause`
                  * releases by INSTALLING the roving indices it was meant to be restoring.
                  * `a11y/toolbarRoving.ts` had implemented all of this, with tests, reached by
                  * nothing.
                  */}
                <div
                    aria-label={tr.s("Game controls")}
                    className={styles.dock}
                    onKeyDown={handleHorizontalToolbarKeyDown}
                    ref={dockRef}
                    role="toolbar"
                >
                    {trayOpen ? (
                        <div aria-label={tr.s("Items")} className={styles.tray} data-testid="tool-tray" id="run-shell-item-tray" role="group">
                            {trayTools.map(toolButton)}
                        </div>
                    ) : null}
                    {compactDock ? (
                        trayTools.length > 0 ? (
                            <button
                                aria-controls="run-shell-item-tray"
                                aria-expanded={trayOpen}
                                aria-label={armedTool ? tr`${armedTool.name ?? armedTool.title ?? armedTool.label} is armed. Items` : tr.s('Items')}
                                className={`${styles.tool} ${styles.toolTray} ${armedTool ? styles.toolArmed : ''}`.trim()}
                                data-fresh={trayTools.some((tool) => freshTools.has(tool.id)) ? 'true' : undefined}
                                data-testid="tool-tray-toggle"
                                onClick={() => setTrayOpenOnFloor(trayOpen ? null : floorLevel)}
                                type="button"
                            >
                                <span className={styles.toolGlyph}>{armedTool ? armedTool.glyph : <GameplayItemsIcon />}</span>
                                <span className={styles.toolLabel}>{armedTool ? armedTool.label : tr.s('Items')}</span>
                                {usableToolCount > 0 && !armedTool ? (
                                    <span aria-hidden="true" className={styles.toolCount}>
                                        {usableToolCount}
                                    </span>
                                ) : null}
                            </button>
                        ) : null
                    ) : (
                        visibleTools.map(toolButton)
                    )}
                    {barTools.map(toolButton)}
                    {visibleTools.length > 0 && !compactDock ? <span aria-hidden="true" className={styles.dockDivider} /> : null}
                    <button
                        aria-label={RUN_SHELL_LABELS.pause}
                        className={`${styles.tool} ${styles.toolPause}`}
                        data-testid="game-toolbar-main-menu"
                        onClick={onPause}
                        title={padPrompts ? tr.s("Pause") : tr.s("Pause (P / Esc)")}
                        type="button"
                    >
                        <span className={styles.toolGlyph}>
                            <GameplayMenuIcon />
                        </span>
                        <span className={styles.toolLabel}>{tr.s("Pause")}</span>
                    </button>
                </div>
            </footer>

            <div
                aria-atomic="true"
                aria-live="polite"
                className={styles.srOnly}
                data-testid="hud-polite-live-region"
                role="status"
            >
                {politeAnnouncement}
            </div>
        </div>
    );
};

export default memo(RunShell);
