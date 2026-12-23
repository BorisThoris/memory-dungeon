/**
 * The sound effects half of the browser page (`audio-page.ts`).
 *
 * `recordCues` plays long random sequences of the game's cues (`gameSfx.ts`, `uiSfx.ts`, `realmAmbientBed.ts`, imported
 * read-only) on a stand-in AudioContext that makes no sound and writes down every node it is asked for: each voice's
 * pitch, filter and gain ramps, its start and stop, and every voice cut short. md-audio's `Sfx` plays the same
 * sequences and must decide the same voices, number for number (`rust/md-audio/tests/cue_parity.rs`).
 *
 * `renderCues` plays single cues on a real OfflineAudioContext instead, for `cue_render.rs` to compare as sound.
 */
import * as sfx from '../../src/renderer/audio/gameSfx';
import * as ui from '../../src/renderer/audio/uiSfx';
import * as sampled from '../../src/renderer/audio/sampledSfx';
import { setRealmAmbientBed } from '../../src/renderer/audio/realmAmbientBed';
import { resetSharedAudioContextForTests } from '../../src/renderer/audio/webAudioContext';
import type { RunState } from '../../src/shared/contracts';
import { SOAK_PLAYERS, soakRun } from '../../src/shared/run-soak';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Ramp = [name: string, value: number, time: number];

// ------------------------------------------------------------------------------------------ the clock and the timers

const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, AudioContext: window.AudioContext };

class Clock {
    now = 0;
    private order = 0;
    private queue: { due: number; order: number; run: () => void }[] = [];
    later = (run: () => void, delay = 0): number => this.at(this.now + delay, run);
    at = (due: number, run: () => void): number => {
        this.order += 1;
        this.queue.push({ due, order: this.order, run });
        return this.order;
    };
    cancel = (order: number): void => void (this.queue = this.queue.filter((entry) => entry.order !== order));
    next = (): number | null => (this.queue.length === 0 ? null : Math.min(...this.queue.map((entry) => entry.due)));
    /** Runs everything due by `to`, each at its own time, or all at `to` (`at`: a context that wakes in blocks). */
    advance = (to: number, at?: 'end'): void => {
        if (at) this.now = to;
        for (;;) {
            this.queue.sort((a, b) => a.due - b.due || a.order - b.order);
            const first = this.queue[0];
            if (!first || first.due > to) break;
            this.queue.shift();
            if (!at) this.now = Math.max(this.now, first.due);
            first.run();
        }
        this.now = to;
    };
}

/** The game's timers go to `clock` while `play` runs. */
const withTimers = <T>(clock: Clock, play: () => T): T => {
    Object.assign(globalThis, { setTimeout: clock.later, clearTimeout: clock.cancel });
    try {
        return play();
    } finally {
        Object.assign(globalThis, { setTimeout: real.setTimeout, clearTimeout: real.clearTimeout });
    }
};

// ------------------------------------------------------------------------------------------------ the stand-in context

class FakeParam {
    events: Ramp[] = [];
    private kept: { time: number; value: number } | null = null;
    constructor(private readonly clock: Clock, private initial: number) {}
    get value(): number {
        const now = this.clock.now / 1000;
        // Chrome's `value` is the last one it worked out: cancelling the ramps does not change it yet.
        return this.kept?.time === now ? this.kept.value : this.at(now);
    }
    set value(value: number) {
        this.initial = value;
    }
    private at(time: number): number {
        const next = this.events.findIndex((event) => event[2] > time);
        const last = next < 0 ? this.events[this.events.length - 1] : this.events[next - 1];
        const [from, since] = last ? [last[1], last[2]] : [this.initial, 0];
        const to = next < 0 ? undefined : this.events[next];
        if (!to || to[0] === 'set') return from;
        const along = (time - since) / (to[2] - since);
        return to[0] === 'linear' ? from + (to[1] - from) * along : from * (to[1] / from) ** along;
    }
    setValueAtTime = (value: number, time: number): void => void this.events.push(['set', value, time]);
    linearRampToValueAtTime = (value: number, time: number): void => void this.events.push(['linear', value, time]);
    exponentialRampToValueAtTime = (value: number, time: number): void => void this.events.push(['exponential', value, time]);
    cancelScheduledValues = (time: number): void => {
        this.kept = { time: this.clock.now / 1000, value: this.value };
        this.events = this.events.filter((event) => event[2] < time);
    };
    plain = (): number => this.initial;
}

interface FakeNode {
    kind: 'gain' | 'filter' | 'source';
    to: FakeNode | FakeParam | null;
    [key: string]: unknown;
}

const bufferNames = new WeakMap<AudioBuffer, string>();

const fakeContext = (clock: Clock, log: Json[], ids: { next: number }): AudioContext => {
    const node = (kind: FakeNode['kind'], more: object): FakeNode => {
        const made: FakeNode = { kind, to: null, ...more };
        // The fade of a realm's voice reads the time off its gain's own context.
        Object.defineProperty(made, 'context', { get: () => context });
        made.connect = (to: FakeNode | FakeParam) => void (made.to = to);
        made.disconnect = () => undefined;
        return made;
    };
    const destination = node('gain', { destination: true });
    const source = (more: object): FakeNode => {
        let id = 0;
        let ended: (() => void) | null = null;
        const params: Record<string, FakeParam> = {};
        const made = node('source', {
            ...more,
            addEventListener: (_: string, run: () => void) => (ended = run),
            start: (at: number, offset?: number) => {
                made.startedAt = at;
                made.offset = offset ?? 0;
            },
            stop: (at?: number) => {
                const now = clock.now / 1000;
                if (id === 0) {
                    ids.next += 1;
                    id = ids.next;
                    const filter = (made.to as FakeNode).kind === 'filter' ? (made.to as FakeNode) : null;
                    const gain = (filter ?? made).to as FakeNode;
                    made.gainNode = gain;
                    const buffer = made.buffer as AudioBuffer | undefined;
                    const start: { [key: string]: Json } = { id, start: made.startedAt as number, stop: at!, gain: (gain.gain as FakeParam).events.map((e) => [...e]) };
                    if (filter) Object.assign(start, { noise: filter.type, q: (filter.Q as FakeParam).plain(), hz: (filter.frequency as FakeParam).events.map((e) => [...e]) });
                    else if (buffer) Object.assign(start, { sample: bufferNames.get(buffer) ?? '?', rate: params.playbackRate!.plain(), detune: params.detune!.plain() });
                    else Object.assign(start, { tone: made.type, hz: params.frequency!.events.map((e) => [...e]) });
                    log.push(start);
                    clock.at(at! * 1000, () => ended?.());
                } else {
                    // A later stop: at once, or (a realm's voice) at the end of a fade from the gain it had.
                    const ramps = ((made.gainNode as FakeNode).gain as FakeParam).events;
                    log.push({ stop: id, at: now, fade: at === undefined ? null : ramps[ramps.length - 2]![1] });
                }
            }
        });
        for (const [name, initial] of [['frequency', 440], ['detune', 0], ['playbackRate', 1]] as const) made[name] = params[name] = new FakeParam(clock, initial);
        return made;
    };
    const context = {
        state: 'running',
        sampleRate: 48_000,
        destination,
        get currentTime() {
            return clock.now / 1000;
        },
        createOscillator: () => source({ type: 'sine' }),
        createBufferSource: () => source({ buffer: undefined, loop: false }),
        createGain: () => node('gain', { gain: new FakeParam(clock, 1) }),
        createBiquadFilter: () => node('filter', { type: 'lowpass', frequency: new FakeParam(clock, 350), Q: new FakeParam(clock, 1) }),
        createBuffer: (_: number, length: number, sampleRate: number) => ({ sampleRate, length, getChannelData: () => new Float32Array(length) }),
        decodeAudioData: () => Promise.reject(new Error('decoded before')),
        close: () => Promise.resolve(),
        resume: () => Promise.resolve()
    };
    return context as unknown as AudioContext;
};

/** The game's shared context is `context` from here on. */
const useContext = (context: AudioContext | null): void => {
    resetSharedAudioContextForTests();
    window.AudioContext = context ? (function () { return context; } as unknown as typeof AudioContext) : real.AudioContext;
};

// ----------------------------------------------------------------------------------------------------- the recordings

const files = import.meta.glob<string>('../../src/renderer/assets/audio/{sfx,ui}/*.ogg', { eager: true, query: '?url', import: 'default' });

/**
 * Loads the recordings through the game's own preload, on an offline context's decoder. `keep` says which files the
 * decoder manages, so the synthesised stand-ins are played too. Returns every cue's length in seconds.
 */
const loadSamples = async (keep: (name: string) => boolean): Promise<Record<string, number>> => {
    const print = (bytes: ArrayBuffer): string => `${bytes.byteLength}:${new Uint8Array(bytes).reduce((sum, b) => (Math.imul(sum, 31) + b) | 0, 7)}`;
    const names = new Map<string, string>();
    for (const [path, url] of Object.entries(files)) {
        const [folder, file] = path.split('/').slice(-2);
        names.set(print(await (await fetch(url)).arrayBuffer()), `${folder}/${file!.replace('.ogg', '')}`);
    }
    if (names.size !== Object.keys(files).length) throw new Error('two recordings are the same file');
    const decoder = new OfflineAudioContext(2, 1, 48_000);
    const lengths: Record<string, number> = {};
    const loader = {
        state: 'running',
        close: () => Promise.resolve(),
        decodeAudioData: async (bytes: ArrayBuffer) => {
            const name = names.get(print(bytes))!;
            if (!keep(name)) throw new Error('not kept');
            const buffer = await decoder.decodeAudioData(bytes);
            bufferNames.set(buffer, name);
            lengths[name] = buffer.duration;
            return buffer;
        }
    };
    useContext(loader as unknown as AudioContext);
    sampled.resetSampledSfxForTests();
    ui.__resetUiSfxEngineForTests();
    useContext(loader as unknown as AudioContext);
    await sampled.preloadSampledSfx();
    await ui.preloadUiSfx();
    const wanted = [...names.values()].filter(keep);
    if (wanted.some((name) => !(name in lengths))) throw new Error(`not loaded: ${wanted.filter((name) => !(name in lengths)).join(', ')}`);
    return lengths;
};

// ------------------------------------------------------------------------------------------------------ the sequences

let seed = 0x5eed;
const random = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
const chance = (p: number): boolean => random() < p;

const TIERS = [null, 'none', 'clean', 'sharp', 'fever'] as const;
const EVENT_KINDS = Object.keys(sfx.REALM_EVENT_SOUND);
const ITEMS = ['bomb', 'meteor', 'crucible', 'storm_glass', 'misers_purse', 'still_bell', 'peek', 'shuffle', 'row_shuffle', 'swap', 'pin', 'flash', 'undo', 'wild', 'gambit', 'reprise', 'carve', 'hold', 'hold_release', 'ignite', 'resolve'];
const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
const UI = { click: ui.playUiClickSfx, confirm: ui.playUiConfirmSfx, back: ui.playUiBackSfx, counter: ui.playUiCounterSfx, menuOpen: ui.playMenuOpenSfx, runStart: ui.playRunStartSfx, introSting: ui.playIntroStingSfx, pauseOpen: ui.playPauseOpenSfx, pauseResume: ui.playPauseResumeSfx, gameOverOpen: ui.playGameOverOpenSfx, copy: ui.playUiCopySfx };

/** The counters a cue reads off a run, with the most a step of one adds here. */
const COUNTERS = {
    chunkPairsBrokenThisFloor: 12, chunkPairsThisChain: 9, skipMomentumThisChain: 3, findablesClaimedThisFloor: 1, flashPairCharges: 1, lookingGlassTurnsThisFloor: 1,
    realmPeaksThisFloor: 1, voidSpewsThisFloor: 1, holdsReleasedThisFloor: 1, wardenRedealsThisFloor: 1, keeperSwapsThisFloor: 1, cartographerTurnsThisFloor: 1,
    spiralRingsSealedThisFloor: 1, sleepersWokenThisFloor: 1, masksDroppedThisFloor: 1, wandererStepsThisFloor: 1, dreadRagingFloors: 2, dreadWildFloors: 2
};
/** What a run needs to be read by md-core at all, and what the cues read. Any other key a cue reads is an error. */
const KEPT = new Set(['status', 'board', 'stats', 'runSeed', 'runRulesVersion', 'timerState', 'activeMutators', 'relics', 'flipHistory', 'peekRevealedTileIds', 'flashPairRevealedTileIds',
    'gambitAvailableThisFloor', 'gambitThirdFlipUsed', 'undoUsesThisFloor', 'stickyBlockIndex', 'resolveDelayMultiplier', 'echoFeedbackEnabled', 'recallFocus', 'lastLevelResult', 'lastRealmEvent', 'heldSeedIds', ...Object.keys(COUNTERS)]);

type State = { [key: string]: Json };
const small = (run: RunState): State => {
    const kept: State = {};
    for (const [key, value] of Object.entries(JSON.parse(JSON.stringify(run)) as State)) if (KEPT.has(key)) kept[key] = value;
    if (kept.board) kept.board = { ...(kept.board as State), tiles: [] };
    return { ...kept, flipHistory: [], lastLevelResult: null };
};
const checked = (run: State | null): RunState =>
    (run && new Proxy(run, {
        get: (target, key) => {
            if (typeof key === 'string' && !KEPT.has(key)) throw new Error(`a cue read run.${key}, which the corpus leaves out`);
            return Reflect.get(target, key);
        }
    })) as unknown as RunState;

/** Turns of real runs, played by the soak's players. */
const realTurns = (): [State, State][] => {
    const turns: [State, State][] = [];
    for (const name of ['careful', 'average', 'sloppy'] as const) {
        for (const runSeed of [1, 2, 3]) {
            soakRun({
                seed: runSeed,
                player: SOAK_PLAYERS[name],
                playerName: name,
                maxFloors: 14,
                observe: (before: RunState, after: RunState) => {
                    if (before.stats.tries !== after.stats.tries || before.stats.matchesFound !== after.stats.matchesFound || sfx.deepGameCues(before, after).length > 0) turns.push([small(before), small(after)]);
                }
            });
        }
    }
    return turns;
};

/** One real turn, to build shown ones from. */
const realTurnsOnce = (): State[] => {
    let state: State | null = null;
    soakRun({ seed: 1, player: SOAK_PLAYERS.careful, playerName: 'careful', maxFloors: 1, observe: (before: RunState) => void (state ??= small(before)) });
    return [state!];
};

/** A real turn with its counters, streak and floor changed at random, to reach what the soak rarely does. */
const madeTurn = ([from]: [State, State]): [State, State] => {
    const streak = pick([0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 15, 24, 40, 200]);
    const traits = { echo: pick([0, 1, 3]), heavy: 0, conduit: pick([0, 2]), stasis: 1 };
    const pairs = pick([4, 8, 12, 20, 40]);
    const stats = from.stats as State;
    const before: State = {
        ...from,
        board: { ...(from.board as State), level: pick([1, 2, 5, 12, 40, 60]), pairCount: pairs },
        stats: { ...stats, matchesFound: 10, tries: 12, currentStreak: streak, tileTraitMismatches: traits },
        lastRealmEvent: chance(0.5) ? { key: 'before', kind: pick(EVENT_KINDS), tileIds: [] } : null,
        heldSeedIds: Array.from({ length: pick([0, 2, 5, 16, 64, 600]) }, (_, i) => `t${i}`)
    };
    for (const key of Object.keys(COUNTERS)) if (chance(0.8)) before[key] = pick([0, 0, 1, 2]);
    const matched = chance(0.6);
    const after: State = { ...before };
    if (chance(0.95)) {
        after.stats = matched
            ? { ...(before.stats as State), matchesFound: 11, currentStreak: streak + 1 }
            : { ...(before.stats as State), tries: 13, currentStreak: chance(0.9) ? 0 : streak, tileTraitMismatches: { ...traits, heavy: pick([0, 1, 2, 5]) } };
    }
    for (const [key, most] of Object.entries(COUNTERS)) if (chance(0.25)) after[key] = ((before[key] as number | undefined) ?? 0) + 1 + Math.floor(random() * most);
    if (chance(0.2)) after.board = { ...(before.board as State), level: ((before.board as State).level as number) + 1 };
    if (chance(0.3)) after.lastRealmEvent = { key: 'after', kind: pick(EVENT_KINDS), tileIds: [] };
    return [before, after];
};

const madePayoff = (): Json => ({
    cascadeCue: pick([null, { tier: pick(['chain', 'combo', 'reward']) }]),
    impactCue: pick([null, { label: pick(['Hit', 'SUPER STACK', 'Cashout ready']) }]),
    payoffLaneMap: pick([null, [], [{ count: 1 }, { count: 2 }], [{ count: 6 }, { count: 3 }], [{ count: 1 }]]),
    payoffSummary: pick([null, { label: pick(['Score', 'Stack cashout', 'Reward']), tier: pick(['chain', 'combo', 'reward', 'score']), value: pick(['2 payoffs', '3  Lanes up', '12 lanes', '5 lanesX', '7payoffs', 'x3', '']) }]),
    rewardBurst: pick([null, { label: pick(['Burst', 'Cashout']), tier: pick(['mega', 'single', 'stack']) }])
});

type Call = [name: string, ...args: Json[]];
const PLAY: Record<string, (now: number, ...args: never[]) => unknown> = {
    flip: (_, gain: number, tier: string | null) => sfx.playFlipSfx(gain, tier ? ({ tier } as never) : null),
    studyTick: (_, gain: number, left: number) => sfx.playStudyClosingTickSfx(gain, left),
    gambit: (_, gain: number) => sfx.playGambitCommitSfx(gain),
    match: (_, gain: number, depth: number, tier: string | null) => sfx.playMatchSfx(gain, depth, tier ? ({ tier } as never) : null),
    comboStage: (_, gain: number, stage: number) => sfx.playComboStageSfx(gain, stage),
    resolve: (_, gain: number, before: State, after: State) => sfx.playResolveSfx(checked(before), checked(after), gain),
    deep: (_, gain: number, before: State | null, after: State) => sfx.playDeepGameSfx(checked(before), checked(after), gain),
    realmEvent: (_, gain: number, kind: string, peak: boolean) => sfx.playRealmEventSfx(gain, kind as never, peak),
    voidSpew: (_, gain: number) => sfx.playVoidSpewSfx(gain),
    lookingGlass: (_, gain: number) => sfx.playLookingGlassSfx(gain),
    opportunity: (_, gain: number, tier: string, beats: number) => sfx.playChainOpportunityBeatSfx(gain, tier as never, beats),
    recovery: (_, gain: number, tier: string, beats: number) => sfx.playMismatchRecoveryCrescendoSfx(gain, tier as never, beats),
    payoff: (_, gain: number, payload: Json) => sfx.playMatchPayoffSfx(gain, payload as never),
    powerArm: (_, gain: number) => sfx.playPowerArmSfx(gain),
    peek: (_, gain: number) => sfx.playPeekPowerSfx(gain),
    shuffle: (_, gain: number, quick: boolean) => sfx.playShuffleSfx(gain, quick),
    floorClear: (_, gain: number) => sfx.playFloorClearSfx(gain),
    relicFire: (now, gain: number, beat: string) => sfx.playRelicFireSfx(gain, beat as never, now),
    storeOpen: (_, gain: number) => sfx.playStoreOpenSfx(gain),
    bossIntro: (_, gain: number) => sfx.playBossIntroSfx(gain),
    item: (_, gain: number, kind: string) => sfx.playItemEffectSfx(gain, kind as never),
    drop: (_, gain: number, rarity: string) => sfx.playItemDropSfx(gain, rarity as never),
    ui: (_, gain: number, cue: string) => UI[cue as keyof typeof UI](gain)
};

const madeCall = (turns: [State, State][]): Call => {
    // Mostly a level a player sets; some at and under the point where a cue, or only its quiet layers, is dropped.
    const gain = chance(0.75) ? pick([1, 0.8, 0.5, 0.25, random()]) : pick([0, 0.0005, 0.001, 0.0011, 0.004, 0.01, 0.03]);
    const turn = (): [State, State] => (chance(0.4) ? pick(turns) : madeTurn(pick(turns)));
    switch (pick(['flip', 'flip', 'match', 'match', 'resolve', 'resolve', 'resolve', 'deep', 'deep', 'realmEvent', 'item', 'item', 'drop', 'ui', 'ui', 'relicFire', 'payoff', 'other', 'other'])) {
        case 'flip': return ['flip', gain, pick(TIERS)];
        case 'match': return ['match', gain, pick([-1, 0, 1, 2, 3, 5, 5.5, 6, 7, 10, 11, 14, 15, 25, 100]), pick(TIERS)];
        case 'resolve': return ['resolve', gain, ...turn()];
        case 'deep': { const [before, after] = turn(); return ['deep', gain, chance(0.05) ? null : before, after]; }
        case 'realmEvent': return ['realmEvent', gain, pick(EVENT_KINDS), chance(0.3)];
        case 'item': return ['item', gain, pick(ITEMS)];
        case 'drop': return ['drop', gain, pick(RARITIES)];
        case 'ui': return ['ui', gain, pick(Object.keys(UI))];
        case 'relicFire': return ['relicFire', gain, pick(['small', 'medium', 'big'])];
        case 'payoff': return ['payoff', gain, madePayoff()];
        default: return pick<() => Call>([
            () => ['studyTick', gain, pick([-1, 0, 0.4, 1, 1.5, 2, 2.5, 3, 7])], () => ['gambit', gain], () => ['comboStage', gain, pick([0, 1, 2, 3, 4, 5, 7])],
            () => ['voidSpew', gain], () => ['lookingGlass', gain], () => ['opportunity', gain, pick(['cashout', 'follow-up', 'route', 'setup', 'surge']), pick([0, 2, 3.7, 5, 9])],
            () => ['recovery', gain, pick(['break', 'recover', 'risk', 'trait-surge']), pick([1, 2, 4, 5, 8])], () => ['powerArm', gain], () => ['peek', gain],
            () => ['shuffle', gain, chance(0.5)], () => ['floorClear', gain], () => ['storeOpen', gain], () => ['bossIntro', gain]
        ])();
    }
};

type Save = (name: string, body: BodyInit) => Promise<void>;

/** Plays `calls` cues with every recording in memory, as many with none, and as many with half of them. */
export const recordCues = async (save: Save, calls: number): Promise<Record<string, number>> => {
    const turns = realTurns();
    const clock = new Clock();
    const lines: string[] = [];
    const counts = { calls: 0, voices: 0, stopped: 0, 'real turns': turns.length };
    for (const [mode, keep] of [['all', () => true], ['none', () => false], ['half', (name: string) => name.length % 2 === 0]] as const) {
        const samples = await loadSamples(keep);
        const log: Json[] = [];
        useContext(fakeContext(clock, log, { next: 0 }));
        lines.push(JSON.stringify({ mode, samples }));
        for (let i = 0; i < calls; i += 1) {
            const at = clock.now + (chance(0.3) ? 0 : chance(0.9) ? Math.floor(random() * 220) : random() * 2500);
            const call = madeCall(turns);
            withTimers(clock, () => {
                clock.advance(at);
                (PLAY[call[0]] as (now: number, ...args: Json[]) => unknown)(at, ...call.slice(1));
            });
            counts.calls += 1;
            counts.voices += log.filter((event) => 'id' in (event as State)).length;
            counts.stopped += log.filter((event) => 'at' in (event as State)).length;
            lines.push(JSON.stringify({ at, call, events: log.splice(0) }));
        }
        withTimers(clock, () => clock.advance(clock.now + 10_000));
        lines.push(JSON.stringify({ at: clock.now, call: ['nothing'], events: log.splice(0) }));
        // The stand-in goes, but not the module's own turns (which take is next): md-audio's go on too.
        useContext(null);
    }
    await save('cues.jsonl', `${lines.join('\n')}\n`);
    return counts;
};

/** The bed under a realm: each call's effect on the gains it holds, and the layers a new one is made of. */
export const recordBed = async (save: Save): Promise<number> => {
    const clock = new Clock();
    let made: { gain: FakeParam; stop: number | null; layers: Json[]; seen: string }[] = [];
    const context = {
        state: 'running',
        sampleRate: 48_000,
        destination: 'out',
        get currentTime() {
            return clock.now / 1000;
        },
        createBuffer: (_: number, length: number, sampleRate: number) => ({ sampleRate, getChannelData: () => new Float32Array(length) }),
        createGain: () => {
            const gain = new FakeParam(clock, 1);
            return { gain, connect: (to: unknown) => void (to === 'out' && made.push({ gain, stop: null, layers: [], seen: '' })), disconnect: () => undefined };
        },
        createBiquadFilter: () => ({ type: 'lowpass', frequency: new FakeParam(clock, 350), Q: new FakeParam(clock, 1), connect: () => undefined }),
        createOscillator: () => scheduled(),
        createBufferSource: () => scheduled(),
        close: () => Promise.resolve()
    };
    const scheduled = () => {
        const bed = made[made.length - 1]!;
        return { frequency: new FakeParam(clock, 440), connect: () => undefined, start: (_: number, offset = 0) => void bed.layers.push(offset), stop: (at: number) => void (bed.stop = at) };
    };
    const lines: string[] = [];
    useContext(context as unknown as AudioContext);
    for (let i = 0; i < 2000; i += 1) {
        const at = clock.now + (chance(0.2) ? 0 : Math.floor(random() * 3000));
        const args = [pick([null, 'frost', 'ember', 'tide', 'storm', 'grove']), pick([0, 0.3, 1, 1.4, random()]), pick([0, 0.01, 0.03, 0.5, 1, random()]), chance(0.95)] as const;
        withTimers(clock, () => {
            clock.advance(at);
            // The same realm twice in a row often enough to change its level.
            const realm = chance(0.6) && lines.length > 0 ? (JSON.parse(lines[lines.length - 1]!) as { args: string[] }).args[0]! : args[0];
            setRealmAmbientBed(realm as never, args[1], args[2], args[3]);
            const changed = made.filter((bed) => bed.seen !== JSON.stringify([bed.gain.events, bed.stop]));
            lines.push(JSON.stringify({ at, args: [realm, ...args.slice(1)], beds: changed.map((bed) => ({ gain: bed.gain.events, stop: bed.stop, layers: bed.layers.length / 2 })) }));
        });
        for (const bed of made) bed.seen = JSON.stringify([bed.gain.events, bed.stop]);
        made = made.filter((bed) => bed.stop === null);
    }
    withTimers(clock, () => setRealmAmbientBed(null, 0, 0));
    useContext(null);
    await save('bed.jsonl', `${lines.join('\n')}\n`);
    return lines.length;
};

// ------------------------------------------------------------------------------------------------ the cues, rendered

/** A turn that breaks a chunk at Fever with everything it can carry, and one that loses a long chain. */
const showTurns = (turn: State): { win: [State, State]; loss: [State, State] } => {
    const stats = turn.stats as State;
    const board = { ...(turn.board as State), level: 5, pairCount: 12 };
    const base: State = { ...turn, board, lastRealmEvent: null };
    for (const key of Object.keys(COUNTERS)) base[key] = 0;
    const before = { ...base, stats: { ...stats, matchesFound: 6, tries: 6, currentStreak: 7 } };
    return {
        win: [before, { ...before, chunkPairsThisChain: 6, chunkPairsBrokenThisFloor: 6, findablesClaimedThisFloor: 1, flashPairCharges: 1, lookingGlassTurnsThisFloor: 1, stats: { ...stats, matchesFound: 7, tries: 7, currentStreak: 8 } }],
        loss: [{ ...before, stats: { ...stats, matchesFound: 6, tries: 6, currentStreak: 12 } }, { ...before, stats: { ...stats, matchesFound: 6, tries: 7, currentStreak: 0 }, lastRealmEvent: { key: 'x', kind: 'wildfire', tileIds: [] }, voidSpewsThisFloor: 1 }]
    };
};

/**
 * Renders each cue by itself at full level on a real offline context, with the recordings and without, waking the
 * context for every queued note as the browser's timers would. Run it on a freshly loaded page: which take of a sound
 * comes next is kept by the game's modules.
 */
export const renderCues = async (save: Save): Promise<number> => {
    const rate = 48_000;
    const [first] = realTurnsOnce();
    const { win, loss } = showTurns(first!);
    const deep: [State, State] = [win[0], { ...win[0], holdsReleasedThisFloor: 1, wardenRedealsThisFloor: 1, keeperSwapsThisFloor: 1, cartographerTurnsThisFloor: 1, spiralRingsSealedThisFloor: 1, sleepersWokenThisFloor: 1, masksDroppedThisFloor: 1, wandererStepsThisFloor: 1 }];
    deep[0] = { ...deep[0], heldSeedIds: Array.from({ length: 16 }, (_, i) => `t${i}`) };
    const dread: [State, State] = [win[0], { ...win[0], board: { ...(win[0].board as State), level: 60 } }];
    /** A scene's name, its calls, and the milliseconds between them (all at once without). */
    const scenes: [string, Call[], number?][] = [
        ...([null, 'clean', 'sharp', 'fever'] as const).map((tier): [string, Call[]] => [`flip-${tier}`, [['flip', 1, tier]]]),
        ...[1, 2, 5, 8, 14, 40].map((depth): [string, Call[]] => [`match-${depth}`, [['match', 1, depth, null]]]),
        ['resolve-win', [['resolve', 1, ...win]]],
        ['resolve-loss', [['resolve', 1, ...loss]]],
        ['deep', [['deep', 1, ...deep]]],
        ['deep-dread', [['deep', 1, ...dread]]],
        ...['lightning', 'static', 'wildfire', 'burnout', 'blizzard', 'frostbite', 'flood', 'snare', 'harvest', 'doused'].map((kind): [string, Call[]] => [`realm-${kind}`, [['realmEvent', 1, kind, false]]]),
        ...ITEMS.filter((kind) => !['peek', 'shuffle', 'gambit'].includes(kind)).map((kind): [string, Call[]] => [`item-${kind}`, [['item', 1, kind]]]),
        ...RARITIES.map((rarity): [string, Call[]] => [`drop-${rarity}`, [['drop', 1, rarity]]]),
        ...Object.keys(UI).map((cue): [string, Call[]] => [`ui-${cue}`, [['ui', 1, cue]]]),
        ['study-tick', [['studyTick', 1, 1]]],
        ['gambit', [['gambit', 1]]],
        ['combo-stage', [['comboStage', 1, 3]]],
        ['void-spew', [['voidSpew', 1]]],
        ['looking-glass', [['lookingGlass', 1]]],
        ['opportunity', [['opportunity', 1, 'cashout', 3]]],
        ['recovery', [['recovery', 1, 'break', 3]]],
        ['payoff', [['payoff', 1, { rewardBurst: { label: 'Burst', tier: 'mega' } }]]],
        ['power-arm', [['powerArm', 1]]],
        ['peek', [['peek', 1]]],
        ['shuffle', [['shuffle', 1, false]]],
        ['floor-clear', [['floorClear', 1]]],
        ['store-open', [['storeOpen', 1]]],
        ['boss-intro', [['bossIntro', 1]]],
        // More realm voices than there is room for, a call every 60 ms: the oldest fade out. Not all at one moment: a
        // voice stolen before Chrome has rendered any of it still reports a gain of 1, so it fades from full level.
        ['crowd', [['voidSpew', 0.5], ['item', 0.5, 'storm_glass'], ['item', 0.5, 'crucible'], ['item', 0.5, 'bomb'], ['realmEvent', 0.5, 'static', false], ['realmEvent', 0.5, 'wildfire', false]], 60]
    ];
    const index: Json[] = [];
    for (const [mode, keep] of [['none', () => false], ['all', () => true]] as const) {
        const samples = await loadSamples(keep);
        const rendered: Json[] = [];
        for (const [name, calls, apart = 0] of scenes) {
            const context = new OfflineAudioContext(2, rate * 5, rate);
            const clock = new Clock();
            const wakes: number[] = [];
            let played = 0;
            const playDue = (): void => {
                for (; played < calls.length && played * apart <= clock.now; played += 1) {
                    const call = calls[played]!;
                    (PLAY[call[0]] as (now: number, ...args: Json[]) => unknown)(0, ...call.slice(1));
                }
            };
            const wake = (): void => {
                const due = Math.min(clock.next() ?? Infinity, played < calls.length ? played * apart : Infinity);
                if (due >= 4900) return;
                void context.suspend(Math.max(due / 1000, context.currentTime + 128 / rate)).then(() => {
                    const time = context.currentTime;
                    wakes.push(time);
                    withTimers(clock, () => {
                        clock.advance(time * 1000, 'end');
                        playDue();
                    });
                    wake();
                    void context.resume();
                });
            };
            useContext(new Proxy(context, {
                get: (target, key) => {
                    if (key === 'state') return 'running';
                    if (key === 'close') return () => Promise.resolve();
                    const value: unknown = Reflect.get(target, key, target);
                    return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
                }
            }) as unknown as AudioContext);
            withTimers(clock, playDue);
            wake();
            const buffer = await context.startRendering();
            const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)];
            let end = left.length;
            while (end > 0 && left[end - 1] === 0 && right[end - 1] === 0) end -= 1;
            const woven = new Float32Array(end * 2);
            for (let i = 0; i < end; i += 1) woven.set([left[i]!, right[i]!], i * 2);
            await save(`cue-${mode}-${name}.f32`, woven);
            rendered.push({ name, calls, apart, wakes });
            useContext(null);
        }
        index.push({ mode, samples, rendered });
    }
    // The bed: in, to a lower level, and out.
    for (const realm of ['frost', 'ember', 'tide', 'storm', 'grove'] as const) {
        const context = new OfflineAudioContext(1, rate * 6, rate);
        useContext(new Proxy(context, {
            get: (target, key) => {
                if (key === 'state') return 'running';
                if (key === 'close') return () => Promise.resolve();
                const value: unknown = Reflect.get(target, key, target);
                return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
            }
        }) as unknown as AudioContext);
        setRealmAmbientBed(realm, 1, 1, true);
        void context.suspend(2.4).then(() => {
            setRealmAmbientBed(realm, 0.1, 0.5, true);
            void context.resume();
        });
        void context.suspend(4).then(() => {
            setRealmAmbientBed(null, 0, 0, true);
            void context.resume();
        });
        await save(`bed-${realm}.f32`, (await context.startRendering()).getChannelData(0).slice());
        useContext(null);
    }
    await save('cues.json', JSON.stringify(index));
    return index.length * scenes.length + 5;
};
