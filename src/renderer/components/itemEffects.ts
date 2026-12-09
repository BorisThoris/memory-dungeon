import { create } from 'zustand/react';
import type { BoardState, CarveDirection, GraphicsQualityPreset, RealmId, RelicTrigger, TileSuit } from '../../shared/contracts';
import type { RelicTriggerBeat, RelicTriggerFeedbackItem } from '../gameplay/relicTriggerFeedbackModel';
import { REALMS } from '../../shared/realm-rules';
import type { GameplayEvent } from '../../shared/gameplay-core-contracts';
import { hashStringToSeed } from '../../shared/rng';
import type { BoardArcBurst, BoardParticleBurst, BoardParticleShape } from './boardParticleSystem';
import { CARD_DEPARTURE_SHAPES } from './cardDepartureParticles';
import { CARD_DISSOLVE_EDGE } from './cardDissolveMaterial';

/**
 * What using an item looks, feels and sounds like (2026-10-08).
 *
 * The owner: "we need to add actual effects to meteors, bombs, and other items." Before this a bomb
 * and a meteor shook nothing and every tool made the same arming click (`power-arm`). The research
 * behind it (Eiserloh's "Juicing Your Cameras With Math", via the Bevy screen-shake example) says an
 * impact should add **trauma** that decays, with shake as trauma squared or cubed: the board already
 * runs that model (`boardTrauma.ts`), so each item adds its own pulse to it, scaled by the player's
 * screen-shake setting (Xbox accessibility guideline 117: shake must be avoidable or adjustable).
 *
 * Every effect is read off the gameplay journal, the record the rules already write for every
 * command (`board.bombed`, `board.peeked`, `board.tiles_swapped`, ...), so an effect plays exactly
 * when its item was used, through whatever path used it, and never replays on a restore.
 *
 * Each effect is a recipe of the board particle system's own pieces - the shockwave ripple, the
 * blast, element-shaped motes, lightning arcs - so it costs no draw call of its own.
 */
export type ItemEffectKind =
    | 'bomb'
    | 'meteor'
    | 'crucible'
    | 'storm_glass'
    | 'misers_purse'
    | 'still_bell'
    | 'peek'
    | 'pin'
    | 'shuffle'
    | 'row_shuffle'
    | 'swap'
    | 'flash'
    | 'undo'
    | 'wild'
    | 'gambit'
    // The verbs (2026-11-04): before this each made the same arming click and nothing on the board.
    | 'reprise'
    | 'carve'
    | 'hold'
    | 'hold_release'
    | 'ignite'
    | 'resolve'
    // A held relic firing (rules 109, `relicTriggerFeedbackModel.ts`): a ring on the cards it acted on.
    | 'relic';

export interface ItemEffect {
    /** The journal event's id: unique, so an effect plays once. */
    key: string;
    kind: ItemEffectKind;
    /** The cards it acts on, by id; empty for the meteor, which lands on a cell. */
    tileIds: readonly string[];
    /** The meteor's impact cell, from `board.meteorImpact`. */
    cell?: number;
    /** The Crucible: the element melted and the element it was recast in; `tileIds` holds the melted pair first. */
    melt?: { from: TileSuit | null; to: TileSuit | null; meltedCount: number };
    /** The Storm Glass: the realm whose weather it called; `tileIds` holds the cards the storm touched. */
    realm?: RealmId;
    /** The Still Bell: how many of `tileIds` (first) it let go; the rest are the realm's answer. */
    freedCount?: number;
    /** A relic firing: what it changed and how big a beat it is (`relicTriggerFeedbackModel.ts`). */
    relic?: { effect: RelicTrigger['effect']; beat: RelicTriggerBeat };
}

/** The realm's colour for an effect, or the curio violet when the journal named no realm it knows. */
const realmTint = (realm: RealmId | undefined): string => (realm && realm in REALMS ? REALMS[realm].color : '#b69bff');

/** Trauma each item adds to the board (0..1; shake is trauma cubed, `boardTrauma.ts`). */
export const ITEM_EFFECT_TRAUMA: Readonly<Record<ItemEffectKind, number>> = {
    bomb: 0.62,
    meteor: 0.85,
    crucible: 0.42,
    storm_glass: 0.7,
    misers_purse: 0.12,
    still_bell: 0.3,
    peek: 0,
    pin: 0,
    shuffle: 0.22,
    row_shuffle: 0.16,
    swap: 0.12,
    flash: 0.08,
    undo: 0.1,
    wild: 0.25,
    gambit: 0.2,
    reprise: 0.32,
    carve: 0.3,
    hold: 0.08,
    hold_release: 0.65,
    ignite: 0.35,
    resolve: 0.55,
    // A relic firing is a beat to see, not a hit to feel: it never shakes the board.
    relic: 0
};

const cardsOf = (board: BoardState | null | undefined, tileId: string): string[] => {
    const tile = board?.tiles.find((candidate) => candidate.id === tileId);
    if (!tile || !board) return [tileId];
    return board.tiles.filter((candidate) => candidate.pairKey === tile.pairKey).map((candidate) => candidate.id);
};

/**
 * The item effects among `events` (the journal entries since the last look). `boardBefore` is the
 * board the command acted on, for a bomb's twin; `boardAfter` carries the meteor's impact.
 */
export const itemEffectsFromEvents = (
    events: readonly GameplayEvent[],
    boardBefore: BoardState | null | undefined,
    boardAfter: BoardState | null | undefined
): ItemEffect[] => {
    const effects: ItemEffect[] = [];
    for (const event of events) {
        const key = event.eventId;
        switch (event.type) {
            case 'board.bombed':
                effects.push({ key, kind: 'bomb', tileIds: cardsOf(boardBefore ?? boardAfter, event.targetTileId) });
                break;
            // The trait charges (rules 115): a swept pair goes the bomb's way; an inscribed pair is marked like a pin, both cards.
            case 'board.swept':
                effects.push({ key, kind: 'bomb', tileIds: [...event.tileIds] });
                break;
            case 'board.inscribed':
                effects.push({ key, kind: 'pin', tileIds: cardsOf(boardBefore ?? boardAfter, event.targetTileId) });
                break;
            case 'run.relic_taken': {
                // The purse opens over the board: its gold falls on the face-down cards.
                const hidden = (boardAfter ?? boardBefore)?.tiles.filter((tile) => tile.state === 'hidden').map((tile) => tile.id) ?? [];
                effects.push({ key, kind: 'misers_purse', tileIds: hidden });
                break;
            }
            case 'realm.stilled':
                effects.push({ key, kind: 'still_bell', tileIds: [...event.freedTileIds, ...event.answerTileIds], realm: event.realmId as RealmId, freedCount: event.freedTileIds.length });
                break;
            case 'realm.weather_called':
                effects.push({ key, kind: 'storm_glass', tileIds: [...event.touchedTileIds], realm: event.realmId as RealmId });
                break;
            case 'board.transmuted':
                effects.push({
                    key,
                    kind: 'crucible',
                    tileIds: [...event.meltedTileIds, ...event.recastTileIds],
                    melt: { from: event.fromSuit, to: event.toSuit, meltedCount: event.meltedTileIds.length }
                });
                break;
            case 'board.peeked':
                effects.push({ key, kind: 'peek', tileIds: [event.targetTileId] });
                break;
            case 'board.pin_changed':
                if (event.pinned) effects.push({ key, kind: 'pin', tileIds: [event.targetTileId] });
                break;
            case 'board.shuffled':
                effects.push({ key, kind: 'shuffle', tileIds: event.affectedTileIds });
                break;
            case 'board.region_shuffled':
                effects.push({ key, kind: 'row_shuffle', tileIds: event.affectedTileIds });
                break;
            case 'board.tiles_swapped':
                effects.push({ key, kind: 'swap', tileIds: [event.firstTileId, event.secondTileId] });
                break;
            case 'board.flash_pair_revealed':
                effects.push({ key, kind: 'flash', tileIds: [...event.revealedTileIds] });
                break;
            case 'board.resolve_undone':
                effects.push({ key, kind: 'undo', tileIds: event.restoredTileIds });
                break;
            case 'wild_match.consumed':
                effects.push({ key, kind: 'wild', tileIds: [event.wildTileId, event.pairedTileId] });
                break;
            case 'board.gambit_commit.requested':
                effects.push({ key, kind: 'gambit', tileIds: [] });
                break;
            case 'feedback.requested':
                if (event.cue === 'power.meteor.used' && boardAfter?.meteorImpact) {
                    effects.push({ key, kind: 'meteor', tileIds: [], cell: boardAfter.meteorImpact.cell });
                }
                break;
            default:
                break;
        }
    }
    return effects;
};

/** `ids` thinned to at most `max`, evenly across the list, so an effect on a big board reaches all of it. */
export const spreadTileIds = (ids: readonly string[], max = ITEM_EFFECT_MAX_CARDS): string[] => {
    if (ids.length <= max) return [...ids];
    return Array.from({ length: max }, (_, index) => ids[Math.floor((index * ids.length) / max)]!);
};

type VerbEffectKind = Extract<ItemEffectKind, 'reprise' | 'carve' | 'hold' | 'hold_release' | 'ignite' | 'resolve'>;
let verbEffectSerial = 0;

/**
 * The effect of a verb the rules apply outside the gameplay journal (`reprise`, `carve`, the Hold
 * and the Zone), on the cards it acts on: `before` is the board as the verb found it. A carve's
 * cards come ordered the way it cuts, so its sweep runs that way across the board.
 */
export const verbItemEffect = (
    kind: VerbEffectKind,
    before: Pick<BoardState, 'tiles' | 'columns' | 'flippedTileIds'> | null | undefined,
    options: { heldTileIds?: readonly string[]; direction?: CarveDirection } = {}
): ItemEffect => {
    verbEffectSerial += 1;
    const key = `verb:${kind}:${verbEffectSerial}`;
    const tiles = before?.tiles ?? [];
    const hidden = tiles.filter((tile) => tile.state === 'hidden').map((tile) => tile.id);
    switch (kind) {
        case 'hold_release':
            return { key, kind, tileIds: spreadTileIds(options.heldTileIds ?? []) };
        case 'resolve':
            return { key, kind, tileIds: spreadTileIds(before?.flippedTileIds ?? []) };
        case 'reprise':
            return { key, kind, tileIds: spreadTileIds(tiles.filter((tile) => tile.state !== 'removed').map((tile) => tile.id)) };
        case 'carve': {
            const columns = Math.max(1, before?.columns ?? 1);
            const direction = options.direction ?? 'right';
            const placed = tiles.map((tile, index) => ({ tile, col: index % columns, row: Math.floor(index / columns) })).filter(({ tile }) => tile.state === 'hidden');
            const along = (entry: { col: number; row: number }): number =>
                direction === 'right' ? entry.col * 1000 + entry.row : direction === 'left' ? -entry.col * 1000 + entry.row : direction === 'down' ? entry.row * 1000 + entry.col : -entry.row * 1000 + entry.col;
            return { key, kind, tileIds: spreadTileIds(placed.sort((a, b) => along(a) - along(b)).map(({ tile }) => tile.id)) };
        }
        case 'hold':
        case 'ignite':
            return { key, kind, tileIds: spreadTileIds(hidden) };
    }
};

/** A relic's ring takes the palette's gold and paper, or ice for knowledge (the effects rules: no new hues). */
const RELIC_EFFECT_TINT: Readonly<Record<RelicTrigger['effect'], string>> = {
    life: '#fff1c4',
    free_miss: '#fff1c4',
    cap: '#fff1c4',
    reveal: '#e8f6ff',
    light: '#e8f6ff',
    time: '#e8f6ff',
    gold: '#ffd56a',
    score: '#ffd56a',
    loss: '#fff1c4',
    links: '#ffd56a',
    combo: '#fff1c4',
    pop: '#ffd56a'
};

/** The board effect of a relic firing on cards; null when it acted on none. */
export const relicTriggerItemEffect = (item: Pick<RelicTriggerFeedbackItem, 'seq' | 'effect' | 'beat' | 'tileIds'>, runKey: string | number): ItemEffect | null =>
    item.tileIds.length === 0
        ? null
        : { key: `relic:${runKey}:${item.seq}`, kind: 'relic', tileIds: spreadTileIds(item.tileIds), relic: { effect: item.effect, beat: item.beat } };

export interface ItemEffectAnchor {
    x: number;
    y: number;
    z: number;
}

/** When a meteor's impact lands in its strike (`MeteorStrike.tsx`: the shader's impact begins at 0.16 of 1.65 s). */
export const METEOR_IMPACT_DELAY_SECONDS = 0.26;
/** The most cards one effect bursts on, so a shuffle of a big board stays inside the particle budget. */
export const ITEM_EFFECT_MAX_CARDS = 12;

/**
 * The bursts and bolts an effect is made of, at the anchors of its cards (or its cell). Pure: the
 * board particle system (`TileBoardParticles`) emits them, and the tests read them.
 */
export const itemEffectRecipe = ({
    effect,
    anchors,
    time,
    quality,
    reduceMotion
}: {
    effect: ItemEffect;
    /** Where each of the effect's cards (or, for the meteor, its cell) stands now. */
    anchors: readonly ItemEffectAnchor[];
    time: number;
    quality: GraphicsQualityPreset;
    reduceMotion: boolean;
}): { bursts: BoardParticleBurst[]; arcs: BoardArcBurst[] } => {
    const bursts: BoardParticleBurst[] = [];
    const arcs: BoardArcBurst[] = [];
    const seed = (part: string) => hashStringToSeed(`${effect.key}:${part}`);
    const at = anchors.slice(0, ITEM_EFFECT_MAX_CARDS);
    const base = { time, quality, reduceMotion, priority: 'event' as const };
    const motes = (anchor: ItemEffectAnchor, shape: BoardParticleShape, tint: string, energy: number, part: string, delay = 0, sizeScale = 1): void => {
        bursts.push({ ...base, kind: 'ember', shape, tint, energy, sizeScale, delay, x: anchor.x, y: anchor.y, z: anchor.z, seed: seed(part) });
    };
    const shockwave = (anchor: ItemEffectAnchor, energy: number, part: string, delay = 0): void => {
        bursts.push({ ...base, kind: 'ripple', energy, delay, x: anchor.x, y: anchor.y, z: 0, seed: seed(part) });
    };
    switch (effect.kind) {
        case 'bomb': {
            // A white-hot core, a shockwave on the floor, fire licking up and smoke rolling out.
            at.forEach((anchor, index) => {
                shockwave(anchor, 0.9, `wave${index}`);
                bursts.push({ ...base, kind: 'bomb', energy: 1, x: anchor.x, y: anchor.y, z: anchor.z, seed: seed(`blast${index}`) });
                motes(anchor, 'flame', '#ff8a2a', 1, `fire${index}`, 0.02, 1.4);
                motes(anchor, 'spark', '#fff1c4', 1, `sparks${index}`);
                motes(anchor, 'vapor', '#5b4a44', 0.6, `smoke${index}`, 0.12, 1.3);
            });
            if (at.length === 2) {
                arcs.push({ from: at[0]!, to: at[1]!, seed: seed('link'), time, intensity: 0.7, reduceMotion, quality, tint: '#ffb34b' });
            }
            break;
        }
        case 'meteor': {
            const anchor = at[0];
            if (!anchor) break;
            const delay = METEOR_IMPACT_DELAY_SECONDS;
            // The rock lands: two shockwaves, a crater of fire, molten shards thrown wide, dust.
            shockwave(anchor, 1, 'wave', delay);
            shockwave(anchor, 0.7, 'wave2', delay + 0.12);
            bursts.push({ ...base, kind: 'bomb', energy: 1, delay, x: anchor.x, y: anchor.y, z: anchor.z, seed: seed('blast') });
            motes(anchor, 'flame', '#ff6a1a', 1, 'fire', delay, 1.8);
            motes(anchor, 'shard', '#ffb070', 1, 'rock', delay, 1.6);
            motes(anchor, 'spark', '#fff4d6', 1, 'sparks', delay);
            motes(anchor, 'vapor', '#4a3c38', 0.8, 'dust', delay + 0.18, 1.8);
            break;
        }
        case 'crucible': {
            // The pair melts its own element's way, white-hot at the core; then the new element runs
            // out across every card it recast, a wave from the melt outward, each card its spark.
            const melted = effect.melt?.meltedCount ?? 2;
            const from = effect.melt?.from ?? null;
            const to = effect.melt?.to ?? null;
            const fromTint = CARD_DISSOLVE_EDGE[from ?? 'none'];
            const toTint = CARD_DISSOLVE_EDGE[to ?? 'none'];
            const fromShape: BoardParticleShape = from ? CARD_DEPARTURE_SHAPES[from][0]! : 'flame';
            const toShape: BoardParticleShape = to ? CARD_DEPARTURE_SHAPES[to][0]! : 'spark';
            const melt = at.slice(0, melted);
            const recast = at.slice(melted);
            melt.forEach((anchor, index) => {
                shockwave(anchor, 0.7, `melt-wave${index}`);
                bursts.push({ ...base, kind: 'bomb', energy: 0.55, x: anchor.x, y: anchor.y, z: anchor.z, seed: seed(`melt${index}`) });
                motes(anchor, fromShape, fromTint, 1, `melt-element${index}`, 0.02, 1.3);
                motes(anchor, 'flame', '#ffcf6a', 0.8, `melt-heat${index}`, 0.04, 1.1);
                motes(anchor, 'vapor', '#6a5876', 0.5, `melt-smoke${index}`, 0.16, 1.2);
            });
            const origin = melt[0];
            recast.forEach((anchor, index) => {
                const delay = 0.22 + index * 0.05;
                motes(anchor, toShape, toTint, 0.85, `recast${index}`, delay, 1.1);
                motes(anchor, 'spark', '#fff6e0', 0.6, `recast-spark${index}`, delay);
                shockwave(anchor, 0.3, `recast-ring${index}`, delay);
                if (origin && index < 4) {
                    arcs.push({ from: origin, to: anchor, seed: seed(`recast-arc${index}`), time: time + delay, intensity: 0.5, reduceMotion, quality, tint: toTint });
                }
            });
            break;
        }
        case 'still_bell': {
            // The bell's ring goes out across the board: a still white ring and a breath of vapour on every
            // card let go; then, a beat later, the realm's answer sparks in its own colour where it lands.
            const freed = effect.freedCount ?? at.length;
            const tint = realmTint(effect.realm);
            at.slice(0, freed).forEach((anchor, index) => {
                const delay = index * 0.03;
                shockwave(anchor, 0.35, `bell-ring${index}`, delay);
                motes(anchor, 'vapor', '#e8f4ff', 0.45, `bell-breath${index}`, delay, 0.9);
                motes(anchor, 'spark', '#ffffff', 0.4, `bell-glint${index}`, delay);
            });
            at.slice(freed).forEach((anchor, index) => {
                const delay = 0.45 + index * 0.04;
                motes(anchor, 'spark', tint, 0.8, `answer${index}`, delay);
                shockwave(anchor, 0.3, `answer-ring${index}`, delay);
            });
            break;
        }
        case 'misers_purse':
            // Coins: gold glints tumbling over the board in a wave, a soft ring where each lands.
            at.forEach((anchor, index) => {
                const delay = index * 0.045;
                motes(anchor, 'shard', '#ffd56a', 0.7, `coin${index}`, delay, 0.8);
                motes(anchor, 'spark', '#fff1b8', 0.5, `glint${index}`, delay + 0.05);
                shockwave(anchor, 0.2, `coin-ring${index}`, delay + 0.08);
            });
            break;
        case 'storm_glass': {
            // The glass breaks over the board and the realm pours out of it: shards of glass and the
            // realm's light on every card the storm reached, a bolt running card to card, a ring under each.
            const tint = realmTint(effect.realm);
            at.forEach((anchor, index) => {
                const delay = index * 0.035;
                motes(anchor, 'shard', '#e6f6ff', 0.75, `glass${index}`, delay, 0.9);
                motes(anchor, 'spark', tint, 0.9, `storm${index}`, delay);
                shockwave(anchor, 0.4, `storm-ring${index}`, delay);
                const next = at[index + 1];
                if (next && index < 7) arcs.push({ from: anchor, to: next, seed: seed(`storm-arc${index}`), time: time + delay, intensity: 0.75, reduceMotion, quality, tint });
            });
            break;
        }
        case 'peek':
            // An eye opening: a cool glint, a breath of light lifting off the card, two soft rings.
            at.forEach((anchor, index) => {
                motes(anchor, 'spark', '#9cf2ff', 0.7, `glint${index}`, 0, 1.2);
                motes(anchor, 'vapor', '#bff6ff', 0.4, `gaze${index}`, 0.04, 1.1);
                shockwave(anchor, 0.25, `ring${index}`);
                shockwave(anchor, 0.18, `ring-echo${index}`, 0.14);
            });
            break;
        case 'pin':
            // A gold nail driven in: a few hard shards and a tight ring at the point.
            at.forEach((anchor, index) => {
                motes(anchor, 'shard', '#ffd977', 0.5, `pin${index}`, 0, 0.8);
                motes(anchor, 'spark', '#fff1c4', 0.45, `pin-glint${index}`);
                shockwave(anchor, 0.25, `pin-ring${index}`);
            });
            break;
        case 'reprise':
            // The last turns ring again: a gold echo running across the board, each card struck
            // like a coin, then a ring out from it. It has to read as a payout on a busy deep floor.
            at.forEach((anchor, index) => {
                const delay = index * 0.04;
                motes(anchor, 'spark', '#ffe27a', 1, `echo${index}`, delay, 1.5);
                motes(anchor, 'shard', '#ffd24a', 0.75, `echo-coin${index}`, delay, 1.1);
                motes(anchor, 'vapor', '#ffb347', 0.6, `echo-haze${index}`, delay + 0.1, 1.5);
                shockwave(anchor, 0.7, `echo-ring${index}`, delay + 0.05);
            });
            break;
        case 'carve': {
            // A blade drawn across the board the way the next pop will break: copper shards and
            // sparks in a sweep along the cards, which come ordered along the carve.
            at.forEach((anchor, index) => {
                const delay = index * 0.022;
                motes(anchor, 'shard', '#c8804a', 0.7, `carve${index}`, delay, 0.8);
                motes(anchor, 'spark', '#ff7a3a', 0.6, `carve-spark${index}`, delay + 0.04);
                shockwave(anchor, 0.3, `carve-ring${index}`, delay);
            });
            const first = at[0];
            const last = at[at.length - 1];
            if (first && last && at.length > 1) arcs.push({ from: first, to: last, seed: seed('carve-edge'), time, intensity: 0.6, reduceMotion, quality, tint: '#ffb070' });
            break;
        }
        case 'hold':
            // Embers drawn in and banked: a low glow breathing over the face-down cards.
            at.forEach((anchor, index) => {
                const delay = index * 0.045;
                motes(anchor, 'vapor', '#ff6a2a', 0.3, `bank${index}`, delay, 1.3);
                motes(anchor, 'flame', '#ff9a3a', 0.4, `ember${index}`, delay + 0.18);
            });
            break;
        case 'hold_release': {
            // Everything held breaks at once: white-hot cores, gold fire, a ring under each, and the
            // light running from the first held card to the rest.
            at.forEach((anchor, index) => {
                const delay = index * 0.02;
                shockwave(anchor, 0.8, `release-wave${index}`, delay);
                bursts.push({ ...base, kind: 'bomb', energy: 0.7, delay: delay + 0.02, x: anchor.x, y: anchor.y, z: anchor.z, seed: seed(`release${index}`) });
                motes(anchor, 'spark', '#ffffff', 0.9, `release-spark${index}`, delay, 1.5);
                motes(anchor, 'flame', '#ffd24a', 1, `release-fire${index}`, delay + 0.05, 1.7);
            });
            const origin = at[0];
            at.slice(1, 6).forEach((anchor, index) => {
                if (origin) arcs.push({ from: origin, to: anchor, seed: seed(`release-arc${index}`), time, intensity: 0.8, reduceMotion, quality, tint: '#ffe08a' });
            });
            break;
        }
        case 'ignite':
            // A cold flame rushes over the board as the zone opens.
            at.forEach((anchor, index) => {
                const delay = index * 0.04;
                motes(anchor, 'vapor', '#4fc8ff', 0.8, `rush${index}`, delay, 1.5);
                motes(anchor, 'flame', '#5a7cff', 0.9, `coldfire${index}`, delay + 0.1, 1.2);
                shockwave(anchor, 0.5, `ignite-ring${index}`, delay);
            });
            break;
        case 'resolve':
            // The zone snaps shut: ice shatters off every face-up card at once.
            at.forEach((anchor, index) => {
                const delay = index * 0.015;
                shockwave(anchor, 0.7, `snap${index}`, delay);
                bursts.push({ ...base, kind: 'bomb', energy: 0.55, delay: delay + 0.04, x: anchor.x, y: anchor.y, z: anchor.z, seed: seed(`snap-core${index}`) });
                motes(anchor, 'shard', '#e0ffff', 0.85, `ice${index}`, delay, 0.9);
            });
            break;
        case 'shuffle':
        case 'row_shuffle':
            // The deck is riffled: a gust of vapour through the cards it moved.
            at.forEach((anchor, index) => motes(anchor, 'vapor', '#cfe2ff', 0.4, `gust${index}`, index * 0.025, 0.8));
            break;
        case 'swap':
            if (at.length === 2) {
                arcs.push({ from: at[0]!, to: at[1]!, seed: seed('swap'), time, intensity: 0.55, reduceMotion, quality, tint: '#9cebea' });
            }
            at.forEach((anchor, index) => motes(anchor, 'spark', '#9cebea', 0.6, `swap${index}`));
            break;
        case 'flash':
            at.forEach((anchor, index) => {
                motes(anchor, 'spark', '#ffffff', 0.9, `flash${index}`);
                shockwave(anchor, 0.35, `ring${index}`);
            });
            break;
        case 'undo':
            at.forEach((anchor, index) => motes(anchor, 'vapor', '#b9a7ff', 0.5, `rewind${index}`));
            break;
        case 'wild':
            at.forEach((anchor, index) => {
                motes(anchor, 'petal', '#ff9de6', 0.9, `petals${index}`);
                motes(anchor, 'spark', '#b6f3ff', 0.9, `prism${index}`);
            });
            if (at.length === 2) {
                arcs.push({ from: at[0]!, to: at[1]!, seed: seed('wild'), time, intensity: 0.8, reduceMotion, quality, tint: '#ff9de6' });
            }
            break;
        case 'gambit':
            break;
        case 'relic': {
            // Line, not fill: a hairline ring on the table under each card the relic acted on, in
            // proportion to the beat; a big beat rings twice and lifts a few glints at the card's
            // edge. Cards shown or lit are being read, so they get the ring alone (nothing over a face).
            const beat = effect.relic?.beat ?? 'small';
            const tint = RELIC_EFFECT_TINT[effect.relic?.effect ?? 'score'] ?? '#fff1c4';
            const read = effect.relic?.effect === 'reveal' || effect.relic?.effect === 'light';
            // Medium juice: the big ring is a peek's and a half, well under a bomb's (looked at 2026-11-27).
            const ring = beat === 'big' ? 0.36 : beat === 'medium' ? 0.26 : 0.18;
            at.forEach((anchor, index) => {
                const delay = index * 0.04;
                shockwave(anchor, ring, `relic-ring${index}`, delay);
                if (beat === 'big') shockwave(anchor, ring * 0.6, `relic-echo${index}`, delay + 0.16);
                if (!read && beat !== 'small') motes(anchor, 'spark', tint, beat === 'big' ? 0.55 : 0.35, `relic-glint${index}`, delay, 0.8);
            });
            break;
        }
    }
    return { bursts, arcs };
};

/**
 * The channel the game screen publishes effects on and the board's scene, particles and sound
 * read: a tiny external store, so it reaches inside the 3D canvas without threading a prop through
 * the board's layers (the same shape as `realmAmbience.ts`).
 */
export const useItemEffectChannel = create<{ latest: readonly ItemEffect[]; serial: number }>(() => ({ latest: [], serial: 0 }));

export const publishItemEffects = (effects: readonly ItemEffect[]): void => {
    if (effects.length === 0) return;
    useItemEffectChannel.setState((state) => ({ latest: effects, serial: state.serial + 1 }));
};
