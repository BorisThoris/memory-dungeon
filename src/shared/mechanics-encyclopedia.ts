/**
 * Mechanics encyclopedia — **single source of truth** for player-facing reference copy tied to game IDs
 * (mutators, the one mode, achievements) plus explicit articles for powers, pickups, board specials, and contracts.
 *
 * Every entry describes a rule that exists in `src/shared` today. When a system is removed, its entries go
 * with it rather than staying as history; the history is in the docs/REMOVED_*.md files.
 *
 * **Version** bumps when entries are added, removed, or meaningfully rewritten (helps audits and saves).
 * Gameplay rules remain in `game.ts`; this file is **labels + reference only**.
 */
import { tr } from './i18n';
import { assembleList, assembleRecord } from '../mechanics/assemble';
import { blockMutatorCodex, type MechanicBlockCodexList, type MechanicBlockSlot } from '../mechanics/define';
import { MECHANIC_BLOCKS } from '../mechanics/index';
import { relicPoolCodexText } from './relic-pool-rules';
import {
    CURSED_LAST_BONUS_SCORE,
    FEATURED_OBJECTIVE_STREAK_BONUS_MAX,
    FEATURED_OBJECTIVE_STREAK_BONUS_PER_STEP,
    FEATURED_OBJECTIVE_STREAK_MISS_DECAY,
    FLIP_PAR_BONUS_SCORE,
    SCHOLAR_STYLE_FLOOR_BONUS_SCORE,
    type AchievementId,
    type GameMode,
    type MutatorId
} from './contracts';
import { DESCENT_ACTS } from './floor-mutator-schedule';
import { DREAD_RAGING_MULTIPLIER, DREAD_TIERS, DREAD_WILD_MULTIPLIER } from './dread-rules';
import { WARDEN_DEAL_AGAIN_PAIRS, WARDEN_FELL_PAIRS, WARDEN_REDEAL_EVERY_TURNS } from './warden-rules';
import { HOLD_METER_SEGMENTS } from './hold-rules';
import { VERB_STAIRCASE_FIRST_FLOORS } from './verb-staircase-rules';
import { GATE_OMEN_FROM_FLOOR, OMEN_DISCOVERIES, TWO_OMENS_AFTER_RUNS } from './run-signature-rules';
import { CARVE_BURST_EXTRA_PAIRS, CARVE_LINKS } from './carve-rules';
import { ECHO_CHAMBER_TURNS, REPRISE_TURNS } from './reprise-rules';
import { MASK_FROM_FLOOR, masksForFloor } from './mask-rules';
import { SLEEPER_CHAIN_HOLDS, SLEEPER_FROM_FLOOR, SLEEPER_WAKE_TURNS, sleepersForFloor } from './sleeper-rules';
import { KEEPER_SWAP_EVERY_TURNS } from './keeper-rules';
import { FEATS } from './feat-unlocks';
import { DEPTH_RUNGS, MAX_DEPTH } from './depth-rules';
import { DREAD_EXTRA_CAP, DREAD_POINTS_PER_DOUBLING, DREAD_PRICES } from './dread-composition-rules';
import { CARTOGRAPHER_TURN_EVERY_MATCHES } from './cartographer-rules';
import { WANDERER_FROM_FLOOR, WANDERER_STEP_EVERY_TURNS } from './wanderer-rules';
import { FOLD_FROM_FLOOR } from './board-fold-rules';
import { BOSS_WILD_GOLD } from './boss-reward-rules';
import { CROWN_AWAKENS_AT, HALO_AWAKENS_AT } from './snowball-relic-rules';
import { GAME_RULES_VERSION } from './contracts';
import { descentLengthFor, lastLevelForDescentFloor, levelForDescentFloor } from './descent-length-rules';

/** Monotonic reference doc version (increment when the encyclopedia meaningfully changes). */
export const ENCYCLOPEDIA_VERSION = 148 as const;

/** A floor the rules were written for, as the run numbers it today (`descent-length-rules.ts`: forty floors from rules 93). */
const floorOf = (descentFloor: number): number => levelForDescentFloor(descentFloor, GAME_RULES_VERSION);

/**
 * The Codex entries written here, plus the mechanic blocks' `codex` (`src/mechanics/<name>/mechanic.ts`):
 * a migrated mechanic leaves a `mechanicBlockSlot` where its entry was, so the Codex keeps its order,
 * and a new block's entry is appended (`docs/internal-wiki/MECHANIC_BLOCKS.md`).
 */
const withBlockMutators = (
    legacy: Partial<Record<MutatorId, MutatorDefinition | MechanicBlockSlot>>
): Record<MutatorId, MutatorDefinition> =>
    assembleRecord<MutatorDefinition>('the mutator Codex', legacy as Record<string, MutatorDefinition | MechanicBlockSlot>, MECHANIC_BLOCKS, (block) => {
        const entry = blockMutatorCodex(block);
        return entry ? [entry.id, entry] : null;
    }) as Record<MutatorId, MutatorDefinition>;

const withBlockTopics = (list: MechanicBlockCodexList, legacy: ReadonlyArray<CodexCoreTopic | MechanicBlockSlot>): CodexCoreTopic[] =>
    assembleList<CodexCoreTopic>(`the Codex ${list} topics`, legacy, MECHANIC_BLOCKS, (block) =>
        'topic' in block.codex && block.codex.topic.list === list ? [{ ...block.codex.topic.entry }] : []
    );

export interface MutatorDefinition {
    id: MutatorId;
    title: string;
    description: string;
}

/** Steam + in-app achievement copy — must include **every** `AchievementId`. */
export interface AchievementCodexEntry {
    id: AchievementId;
    title: string;
    description: string;
}

export interface GameModeCodexEntry {
    id: GameMode;
    title: string;
    description: string;
}

export interface CodexCoreTopic {
    id: string;
    title: string;
    description: string;
}

/** Same shape as core topics — used for powers, pickups, board, contracts in Codex. */
export type EncyclopediaTopic = CodexCoreTopic;

export interface MechanicsGlossaryTerm {
    id:
        | 'mutators'
        | 'contracts'
        | 'findables'
        | 'tile_traits'
        | 'recall_focus'
        | 'perfect_memory'
        | 'powers';
    preferredLabel: string;
    shortDefinition: string;
    avoidLabels: string[];
    surfaces: string[];
}

export const MECHANICS_GLOSSARY_TERMS: readonly MechanicsGlossaryTerm[] = [
    {
        id: 'mutators',
        preferredLabel: tr.s('Mutators'),
        shortDefinition: tr.s('Rule modifiers that change floor pressure, presentation, scoring, or board constraints.'),
        avoidLabels: [tr.s('debuffs only'), 'mods'],
        surfaces: ['HUD', tr.s('Codex'), tr.s('Floor banner')]
    },
    {
        id: 'contracts',
        preferredLabel: tr.s('Contracts'),
        shortDefinition: tr.s('Optional run constraints chosen on the setup sheet, with explicit failure rules.'),
        avoidLabels: [tr.s('quests when constraint is active')],
        surfaces: [tr.s('Setup sheet'), tr.s('Inventory'), tr.s('Codex')]
    },
    {
        id: 'findables',
        preferredLabel: tr.s('Findables'),
        shortDefinition: tr.s('Bonus pickup pairs on the board; match to claim, or let a chunk break spill one.'),
        avoidLabels: [tr.s('loot boxes'), tr.s('random drops')],
        surfaces: [tr.s('Tile a11y'), 'HUD', tr.s('Codex')]
    },
    {
        id: 'tile_traits',
        preferredLabel: tr.s('Tile traits'),
        shortDefinition: tr.s('Pair-level modifiers - Echo, Heavy, Conduit, and Stasis - that add match rewards or a miss drawback.'),
        avoidLabels: [tr.s('random punishments'), tr.s('status ailments')],
        surfaces: [tr.s('Board'), tr.s('Tile a11y'), tr.s('Codex')]
    },
    {
        id: 'recall_focus',
        preferredLabel: tr.s('Recall Focus'),
        shortDefinition: tr.s('Run-floor memory meter: clean remembered matches build it, mistakes and memory aids break it, and forgotten tile markers settle when recalled pairs are matched.'),
        avoidLabels: ['mana', 'energy', tr.s('combo only')],
        surfaces: ['HUD', tr.s('Results'), tr.s('Codex')]
    },
    {
        id: 'perfect_memory',
        preferredLabel: tr.s('Perfect Memory'),
        shortDefinition: tr.s('Achievement gate: clear without mismatches and without disallowed powers that run.'),
        avoidLabels: [tr.s('perfect floor score'), tr.s('S++ only')],
        surfaces: ['HUD', tr.s('Game over'), tr.s('Codex')]
    },
    {
        id: 'powers',
        preferredLabel: tr.s('Powers'),
        shortDefinition: tr.s('Player-triggered board tools such as shuffle, row shuffle, tile swap, peek, pin, and flash pair.'),
        avoidLabels: [tr.s('boosters for sale')],
        surfaces: [tr.s('Toolbar'), tr.s('Inventory'), tr.s('Codex')]
    }
];

const DEFAULT_MECHANICS_GLOSSARY_TERM: MechanicsGlossaryTerm = {
    id: 'mutators',
    preferredLabel: tr.s('Mutators'),
    shortDefinition: tr.s('Rule modifiers that change floor pressure, presentation, scoring, or board constraints.'),
    avoidLabels: [tr.s('debuffs only'), 'mods'],
    surfaces: ['HUD', tr.s('Codex'), tr.s('Floor banner')]
};

export const glossaryTermById = (id: MechanicsGlossaryTerm['id']): MechanicsGlossaryTerm =>
    MECHANICS_GLOSSARY_TERMS.find((term) => term.id === id) ?? DEFAULT_MECHANICS_GLOSSARY_TERM;

export const MECHANICS_GLOSSARY = MECHANICS_GLOSSARY_TERMS;

/**
 * Achievements — single source for `achievements.ts` blurbs and Codex “Achievements” section.
 */
export const ACHIEVEMENT_CATALOG: Record<AchievementId, AchievementCodexEntry> = {
    ACH_FIRST_CLEAR: {
        id: 'ACH_FIRST_CLEAR',
        title: tr.s('First Lantern'),
        description: tr.s('Complete your first level.')
    },
    ACH_LEVEL_FIVE: {
        id: 'ACH_LEVEL_FIVE',
        title: tr.s('Deep Delver'),
        description: tr.s('Reach level five in a single run.')
    },
    ACH_SCORE_THOUSAND: {
        id: 'ACH_SCORE_THOUSAND',
        title: tr.s('Gold Mind'),
        description: tr.s('Score 10,000 total points in one run.')
    },
    ACH_PERFECT_CLEAR: {
        id: 'ACH_PERFECT_CLEAR',
        title: tr.s('Perfect Memory'),
        // One sentence, like every other achievement here. The full list of disallowed powers
        // is rule detail and lives in the Codex entry for Perfect Memory, which is where a
        // player goes to look a rule up; a card in a grid of twenty cannot hold it.
        description: tr.s('Clear a floor with zero mismatches and no powers that run. Pins are allowed.')
    },
    ACH_LAST_LIFE: {
        // The id is a Steam API name and stays; the achievement it names changed in Gen 183, when
        // lives went and the turn ceiling came in (docs/REMOVED_LIVES.md).
        id: 'ACH_LAST_LIFE',
        title: tr.s('Last Turn Standing'),
        description: tr.s('Clear a floor with your last miss already spent.')
    },
    ACH_ENDLESS_TEN: {
        id: 'ACH_ENDLESS_TEN',
        title: tr.s('Abyssal Ten'),
        description: tr.s('Reach floor 10 in a single Endless run.')
    },
    ACH_ENDLESS_CYCLE: {
        id: 'ACH_ENDLESS_CYCLE',
        title: tr.s('Full Circuit'),
        description: tr.s('Reach floor 12 in one Endless run, the length of a full mutator cycle.')
    },
    ACH_ENDLESS_TWENTY: {
        id: 'ACH_ENDLESS_TWENTY',
        title: tr.s('Twenty Down'),
        description: tr.s('Reach floor 20 in a single Endless run.')
    },
    ACH_SCORE_TEN_THOUSAND: {
        id: 'ACH_SCORE_TEN_THOUSAND',
        title: tr.s('Vault Mind'),
        description: tr.s('Score 100,000 total points in one run.')
    },
    ACH_STREAK_TEN: {
        id: 'ACH_STREAK_TEN',
        title: tr.s('Unbroken Ten'),
        description: tr.s('Reach a ten-match clean streak in one run.')
    },
    ACH_TRAIT_SCHOLAR: {
        id: 'ACH_TRAIT_SCHOLAR',
        title: tr.s('Trait Scholar'),
        description: tr.s('Match all four tile traits in a single run.')
    },
    ACH_NO_POWERS_TEN: {
        id: 'ACH_NO_POWERS_TEN',
        title: tr.s('Bare Hands'),
        description: tr.s('Reach floor 10 in a run where you used no powers.')
    },
    ACH_FIRST_FEVER: {
        id: 'ACH_FIRST_FEVER',
        title: tr.s('Fever'),
        description: tr.s('Break a chunk at the Fever rung of the chain.')
    },
    ACH_CHUNK_SIX: {
        id: 'ACH_CHUNK_SIX',
        title: tr.s('Fourfold'),
        description: tr.s('Take four pairs or more with a single chunk break - a Fever break at its cap.')
    },
    ACH_EXTREME_FEVER: {
        id: 'ACH_EXTREME_FEVER',
        title: tr.s('Extreme Fever'),
        description: tr.s('Clear a floor with the chain still at Fever when the last pair goes.')
    },
    ACH_NOTHING_HELD_IT: {
        id: 'ACH_NOTHING_HELD_IT',
        title: tr.s('Nothing held it'),
        description: tr.s('Watch a suit\'s last pairs drop with a break, without a match touching them.')
    },
    ACH_CHAIN_REACTION: {
        id: 'ACH_CHAIN_REACTION',
        title: tr.s('Chain reaction'),
        description: tr.s('Send a pop three waves deep: the wave walks on from where it stopped, and on again.')
    },
    /*
     * The retention curve, graded. Across nine comparable products the market survey found almost
     * every published statistic is a one-time unlock, so nobody can tell a player who tried a game
     * once from one who played it for a year. Exactly one - Luck be a Landlord - instruments repeat
     * play, and its numbers are the only real engagement data in public anywhere in the survey:
     * 41.1% reach 5 wins, 30.8% reach 10, 8.1% reach 25, 2.2% reach 50, 0.9% reach 100. The spacing
     * here is that spacing, so this game's own curve can be read against the one comparable that
     * publishes theirs. These exist to be read after launch; they are not content.
     */
    ACH_RUNS_FIVE: {
        id: 'ACH_RUNS_FIVE',
        title: tr.s('Five Descents'),
        description: tr.s('Finish five runs.')
    },
    ACH_RUNS_TEN: {
        id: 'ACH_RUNS_TEN',
        title: tr.s('Ten Descents'),
        description: tr.s('Finish ten runs.')
    },
    ACH_RUNS_TWENTY_FIVE: {
        id: 'ACH_RUNS_TWENTY_FIVE',
        title: tr.s('Twenty-Five Descents'),
        description: tr.s('Finish twenty-five runs.')
    },
    ACH_RUNS_FIFTY: {
        id: 'ACH_RUNS_FIFTY',
        title: tr.s('Fifty Descents'),
        description: tr.s('Finish fifty runs.')
    },
    ACH_RUNS_HUNDRED: {
        id: 'ACH_RUNS_HUNDRED',
        title: tr.s('A Hundred Descents'),
        description: tr.s('Finish a hundred runs.')
    },
    /* The reach curve (DGE-028): each one falls out of playing a Classic run. */
    ACH_REACH_KEEPER: {
        id: 'ACH_REACH_KEEPER',
        title: tr.s("The Keeper's Door"),
        description: tr`Reach floor ${floorOf(24)}, where the Keeper of Halls waits.`
    },
    ACH_REACH_CARTOGRAPHER: {
        id: 'ACH_REACH_CARTOGRAPHER',
        title: tr.s("The Cartographer's Table"),
        description: tr`Reach floor ${floorOf(40)}, where the Cartographer waits.`
    },
    ACH_REACH_WARDEN: {
        id: 'ACH_REACH_WARDEN',
        title: tr.s("Before the Warden"),
        description: tr`Reach floor ${floorOf(60)}, where the Warden waits.`
    },
    ACH_WARDEN_FELLED: {
        id: 'ACH_WARDEN_FELLED',
        title: tr.s("Warden Felled"),
        description: tr`Clear floor ${floorOf(60)} and fell the Warden.`
    },
    ACH_ENDLESS_ENTERED: {
        id: 'ACH_ENDLESS_ENTERED',
        title: tr.s("Past the Warden"),
        description: tr.s("Fell the Warden and descend into Endless.")
    },
    ACH_DEPTH_FIVE: {
        id: 'ACH_DEPTH_FIVE',
        title: tr.s("Depth 5"),
        description: tr.s("Fell the Warden at Depth 5 or deeper.")
    },
    ACH_DEPTH_TEN: {
        id: 'ACH_DEPTH_TEN',
        title: tr.s("Depth 10"),
        description: tr.s("Fell the Warden at Depth 10 or deeper.")
    },
    ACH_DEPTH_FIFTEEN: {
        id: 'ACH_DEPTH_FIFTEEN',
        title: tr.s("Depth 15"),
        description: tr.s("Fell the Warden at Depth 15 or deeper.")
    },
    ACH_DEPTH_TWENTY: {
        id: 'ACH_DEPTH_TWENTY',
        title: tr.s("Depth 20"),
        description: tr.s("Fell the Warden at Depth 20, the deepest.")
    }
};

/**
 * Mutators — must include **every** `MutatorId`.
 */
export const MUTATOR_CATALOG: Record<MutatorId, MutatorDefinition> = withBlockMutators({
    sticky_fingers: {
        id: 'sticky_fingers',
        title: tr.s('Sticky fingers'),
        description:
            tr.s('After a match, a **face-down card touching** the first card of the pair **sticks**: your **next turn cannot open on it**, though it can still be the second card. The stuck card is marked on the board. Nothing sticks when the match has no face-down neighbour, or when one pair is left.')
    },
    restless_floor: {
        id: 'restless_floor',
        title: tr.s('Restless floor'),
        description:
            tr.s('The floor keeps changing while you play it. Every **third turn**, match or miss, hidden cards trade places — one pair the first time, two the second, three from then on. Matched, flipped and pinned cards stay put. Clear what you know before the floor takes it back.')
    },
    short_memorize: {
        id: 'short_memorize',
        title: tr.s('Short memorize'),
        description: tr.s('Less time to study the board before pairs go hidden.')
    },
    wide_recall: {
        id: 'wide_recall',
        title: tr.s('Wide recall'),
        description:
            tr.s('Play phase de-emphasizes symbols vs labels on flipped tiles; each successful match scores slightly less.')
    },
    silhouette_twist: {
        id: 'silhouette_twist',
        title: tr.s('Silhouette twist'),
        description: tr.s('Silhouette-style face reads during play; each successful match scores slightly less.')
    },
    n_back_anchor: {
        id: 'n_back_anchor',
        title: tr.s('The anchor'),
        description:
            tr.s('After your first match, the floor picks a pair still face down as the **anchor** and **marks one of its cards**. You know where half of it is: find the other half and match them for an **extra chain link**. Leave it for two matches and the anchor moves to another pair.')
    },
    distraction_channel: {
        id: 'distraction_channel',
        title: tr.s('Distraction channel'),
        description:
            tr.s('Optional cycling digit HUD during play (settings; off by default; hidden when reduced motion). Cosmetic only—each successful match still scores slightly less while the mutator is active.')
    },
    findables_floor: {
        id: 'findables_floor',
        title: tr.s('Dense pickups'),
        description:
            tr.s('Baseline procedural floors already spawn pickups. This mutator makes the floor denser by guaranteeing **two** pickup pairs.')
    },
    shifting_spotlight: {
        id: 'shifting_spotlight',
        title: tr.s('Shifting spotlight'),
        description:
            tr.s('Each flip sequence (match, miss, or gambit) moves a Ward pair (lower match score) and a Bounty pair (bonus score) among remaining pairs. Distinct from the cursed “match last” pair.')
    },
    magpie_thief: {
        id: 'magpie_thief',
        title: tr.s('The magpie'),
        description:
            tr.s('Something bright-eyed is nesting on this floor. Every **third miss** it drops in, takes a **pair you already cleared**, and hides it again somewhere you have never looked. Your **score keeps the points** — what it takes is the knowing.')
    },
    looking_glass: {
        id: 'looking_glass',
        title: tr.s('Looking glass'),
        description:
            tr.s('Every **third match** of the floor turns the board over in a **mirror**: each card trades places with its reflection across the board\u2019s long side - left and right on a wide board, top and bottom on a tall one. Everything you know stays true, only reflected. **Pinned** cards stay put, and so does the pair you just matched.')
    },
    lantern_light: {
        id: 'lantern_light',
        title: tr.s('Lantern light'),
        description:
            tr.s('Every **match** lights the cards beside it: up to **three** of the face-down cards touching the matched pair show their faces until you **turn the next card**. Nothing is spent. A pair matched at the edge lights little; one matched where you have not looked lights the most - so choose where to match.')
    },
    skittish_cards: {
        id: 'skittish_cards',
        title: tr.s('Skittish cards'),
        description:
            tr.s('The cards on this floor do not like being looked at. When you **miss**, each of the two cards you just saw **flinches one step** — up, down, left or right — into a face-down neighbour’s cell. A card you missed is still **next to where you saw it**: check beside it first. A clean floor never flinches, and a **pinned** card never moves.')
    }
});

export const GAME_MODE_CODEX: GameModeCodexEntry[] = [
    {
        id: 'endless',
        title: tr.s('Classic Run'),
        description:
            tr.s('Remember pairs and build momentum through procedural floors. At Clean, matches can pop nearby pairs of the same suit; climb to Sharp and Fever for larger reactions. Each floor has its own layout, hint and bonus objective, and stands in a **realm** with weather of its own. You open with **three misses**; clearing floors and long chains earn more, and a miss with none left ends the run. Every third floor the **camp** spends your gold on an upgrade. Choose your run settings before you descend.')
    },
];

/** High-level topics — see also granular `ENCYCLOPEDIA_POWER_TOPICS` etc. */
export const CODEX_CORE_TOPICS: CodexCoreTopic[] = withBlockTopics('core', [
    {
        id: 'pairs',
        title: tr.s('Pairs and matching'),
        description:
            tr.s('Flip two hidden tiles; a match clears the pair for score. Wild and contract rules can change what counts as a match.')
    },
    {
        id: 'memorize',
        title: tr.s('Memorize phase'),
        description:
            tr.s('Each floor begins with tiles face-up briefly, then play continues hidden. Mutators such as Short memorize can shorten this window, and some floor residents lend or take a little of it.')
    },
    {
        id: 'store',
        title: tr.s('Gold, the stop and relics'),
        description:
            tr.s('Build combos to earn **gold**: every rung the combo climbs pays 2, and the clear pays 3 for every step of the floor’s best rung (Clean one, Sharp two, Fever three, one more for every rung past Fever), plus up to three for turns under par. Arena difficulty can increase the payout. ') +
            tr.s('Every third floor the **stop** opens: misses, a peek and a bomb, and **three relics** drawn by rarity - **common**, **uncommon** or **rare**, rare ones a little likelier every act - never one you hold. When you hold a relic, at least one of the three **works with it**, and the shelf says which. Not what you need? **Reroll** the three for gold, a little more each time at the same stop. **Set aside** one relic to find it on the next stop’s shelf. Buy what you like, then **Descend**. ') +
            tr.s('**Long Look** lights where both cards’ partners lie after the first two, three or four misses of every floor. **Deep Pockets** adds one miss slot and restores one miss per rank, up to seven slots, and the board says when a miss is paid from it. **Gilded Chain** pays 2, 3 or 4 gold every five matches in a row. **Tallow Candle** lights the cards beside the first three, four or five matches of every floor. Each comes in three strengths, and the shelf’s rarity says which: **common** the first, **uncommon** the second, **rare** the third. It keeps that strength to the end of the run and costs what it is worth, and every price on the shelf climbs with each act. ') +
            tr.s('Most relics act on the floor that would end your run: they show you cards, put misses back in the bank, or let a miss cost nothing, and the board shows each one firing. **Cinder Heart**: an Ember match lights up to two face-down cards beside it until your next flip. **Tide Heart**: the first miss each floor that turns a Tide card costs nothing, and the first Tide match each floor shows a face-down Tide pair until your next flip. **Moss Heart**: a Moss match puts a spent miss back in the bank, or holds one above its cap when the bank is full, twice a floor. **Bone Heart**: the first Bone card you turn each floor shows every other face-down Bone card until your next flip. **Frenzy Dial**: every three matches in a row hold a miss above the bank’s cap for that floor, up to two. **Second Wind**: one miss on every floor costs nothing. **Gambler’s Purse**, offered only at a stop after a floor cleared without a miss: a floor cleared at Sharp or better holds three more misses above the bank’s cap on the next floor, and a miss made at Sharp or better costs one more. **Interest Coin**: every floor’s clear pays the stop’s interest too. Two rare relics **grow** and multiply the score of every match: **Minted Halo** 2% for every gold you hold, up to ×3; **Glass Crown** 25% for every floor in a row cleared without a miss, and a miss breaks the streak. Relics that multiply multiply each other, but only your score: never your gold. A relic that grows, held, **awakens** on the floor clear where its own count reaches its mark, and keeps a stronger rule to the end of the run: the **Sovereign Halo**, holding 30 gold, climbs to ×5; the **Diamond Crown**, at three clean floors in a row, halves a broken streak instead of losing it. ') +
            // Rules 114 (`relic-pool-rules.ts`): one line per pool relic once it ships; empty while none is ready.
            relicPoolCodexText() +
            tr.s('A run carries **four relics** at most: a fifth needs a free slot, and a relic found beyond the four asks which one to give up, its ranks with it. At a stop you can **sell** a relic for half what you paid for it and its ranks, and its slot is free again. Misses, peeks and bombs are the cheapest things on the shelf, each repeat a little more. Every stop pays **interest** as it opens: a gold for every five you hold, up to ten, so saving is a choice. New runs start with one bomb; the last pair must be matched. ') +
            // Rules 115 (`trait-charge-rules.ts`): the trait charges.
            tr.s('The shelf also sells two **trait charges**, spent on the board through the dock. A **Sweep**: name a trait and one face-down pair carrying it leaves the board, with no flip, no miss and no turn - a pair you have not turned a card of when there is one, never the floor’s last. An **Inscription**: turn both cards of a plain pair first, then write **Echo**, **Conduit** or **Stasis** onto it; the pair plays by that trait from then on, its backs show the mark you wrote, and a relic that reads the trait reads it too. Heavy is never written: it only adds a miss at risk. ') +
            tr.s('Unspent gold carries between floors. Gold and relics reset when the run ends. The next arena is chosen for you, except on the clear before an act boss, which offers three doors.')
    },
    {
        id: 'miss_budget',
        title: tr.s('Misses'),
        description:
            tr.s('A run has a small bank of **misses**, and it is earned. It opens with **three**; clearing a floor earns **one**, and **one more for every seven pairs** the floor held, and every **fifth match in a row** earns one too. Each miss you earn lasts **three floors** past the one you earned it on - the oldest go first - and the bank holds **four** at most, **one more for every six pairs** on the floor, and one more for each rank of Deep Pockets. A miss spends one (two on a Heavy card) - it still resets the chain, counts a try and a turn, and nothing else - and a miss with none left ends the run. That is the only way a run ends on its own; otherwise it ends when you stop. The run bar shows turns against par and how many misses you have left, and turns red on the last one.')
    },
    {
        id: 'scoring',
        title: tr.s('Score, the par, and the floor-end bonus'),
        description:
            tr.s('Every floor states a **par**: the turns a competent player needs, about **0.72 turns a pair** (a little more past thirteen pairs), rounded up, plus **one** turn to spare (**three** on the first six floors), and never more turns than the floor has pairs, shown as **turns / par** on the run bar. A turn is a pair of flips resolved, match or miss. Clearing a floor pays **100 × floor**, multiplied by the chain tier still standing when the last pair went (**Clean ×1.5, Sharp ×2.5, Fever ×5**), plus **50 × floor** for every turn under par. Missing par costs nothing else. Match score, streaks and the break\'s own scoring are under **Scoring & survival**. **Perfect Memory** (achievement) requires a flawless **floor** (zero tries) **and** no disallowed powers this **run**.')
    },
    {
        id: 'powers',
        title: tr.s('Powers and charges (overview)'),
        description:
            tr.s('Board tools (shuffle, row shuffle, tile swap, peek, pins, flash) and meta-actions (undo resolve, gambit third flip) use charges or per-floor budgets. See **Powers & tools** in this Codex for each one. A Scholar contract disables board shuffle.')
    },
    {
        id: 'mutators',
        title: tr.s('Mutators'),
        description:
            tr.s('Classic chapters telegraph mutators before play: the banner names the chapter theme, active pressure, featured objective, and pacing tag so the player knows how to adapt.')
    }
]);

/** Toolbar / store powers and related actions (one entry per major mechanic). */
export const ENCYCLOPEDIA_POWER_TOPICS: readonly EncyclopediaTopic[] = withBlockTopics('power', [
    {
        id: 'power_zone',
        title: tr.s('The Zone (Ignite)'),
        description:
            tr.s('At **Inferno** or better, with nothing face up, press **Ignite**. Your combo **burns to zero** and the Zone opens for **three pairs** (**four** at Legendary, one more for every ascension, six at most). Inside it, time stops: every card you turn **stays up** and **nothing resolves**. Turn the last allowed card, or press **Resolve**, and everything face up plays at once: every complete pair **matches first**, so the chain climbs and the pop widens through them; what is left is played as **misses**, two cards at a time, at full price from the bank (a lone leftover card costs nothing). On top, a Zone bonus of **100 × pairs matched²**. A perfect Zone leaves a fresh combo standing; a bad one costs what those cards would have cost as turns.')
    },
    {
        id: 'power_full_shuffle',
        title: tr.s('Full-board shuffle'),
        description:
            tr.s('Spends a shuffle charge to permute hidden tiles (rules may use weaker “rows only” shuffle). May incur shuffle score tax when enabled.')
    },
    {
        id: 'power_region_shuffle',
        title: tr.s('Row / region shuffle'),
        description:
            tr.s('Shuffles tiles within a single row (charges per run). Distinct from full-board shuffle.')
    },
    {
        id: 'power_peek',
        title: tr.s('Peek'),
        description:
            tr.s('Reveals a hidden tile briefly without committing a full flip sequence (charges). Peeking a findable shows it without claiming it. Useful for verification; still counts as a power where perfect-clear rules apply.')
    },
    {
        id: 'power_pin',
        title: tr.s('Pin tiles'),
        description:
            tr.s('Marks tiles to track mentally (pin budget per run; scholar contracts may cap total pins). Pins do **not** disqualify perfect clear by themselves.')
    },
    {
        id: 'power_flash_pair',
        title: tr.s('Flash pair'),
        description:
            tr.s('Briefly reveals a pair (practice / wild-style paths). Treated as a power for perfect-clear and FTUE tracking where applicable.')
    },
    {
        id: 'power_undo_resolve',
        title: tr.s('Undo (during resolve)'),
        description:
            tr.s('Cancels the pending mismatch/match window before it resolves, restoring flips (limited undos per floor). Counts as a power for perfect clear.')
    },
    {
        id: 'power_gambit',
        title: tr.s('Gambit (third flip)'),
        description:
            tr.s('Once per floor, after two flips, you may try a third card to complete a pair; a wrong gambit still costs a miss. Counts as a power for perfect clear when used. Resolve **feel** can differ from a normal two-flip miss when **Echo** is on—see **Resolve timing & echo**.')
    },
    {
        id: 'power_wild',
        title: tr.s('Wild / joker match'),
        description:
            tr.s('Special wild tile can pair with a real symbol under rules shown on the board. Wild use counts as a power for perfect-clear tracking.')
    },
    {
        id: 'power_crucible',
        title: tr.s('Curios and the Crucible'),
        description:
            tr.s('From floor 2 some pickups are **Curios**, a violet ring on the card once it is face up: match the pair and a **curio item** is yours, kept in the dock until you use it. A break that takes a Curio smashes it. A Curio holds a **Crucible**, a **Storm Glass**, a **Still Bell** or, once a run, the **Miser\'s Purse**. The **Crucible**: Turn a card over and press **Crucible**: that card and its twin **melt** off the board with no turn, no miss and no score (never the last pair on the floor). Then every other face-down pair of the **same element** is **recast** as the element it puts out (Fire becomes Frost, Frost becomes Grove, Grove becomes Water, Water becomes Fire), under **faces you have never seen**, shuffled among the same cells. A free pair and a board leaning to a new element, at the price of everything you remembered about the old one. Cards the realm is holding and an Hourglass keep their element. The **Storm Glass**: on a realm floor with nothing face up, break it and the realm\'s **peak** strikes now (whiteout, firestorm, springtide, thunderclap, bloom), on top of its own clock, which keeps its count. On a calm or wild floor, where the weather never comes by itself, it is the only storm there is. The cards a moving storm carried stay **lit face up until your next flip**, so you see where they went; a firestorm or a bloom lays out fires to douse and vines to cut, which pay gold. Fire that meets only Fire cards charges them instead. The **Miser\'s Purse** is offered, not forced: it waits in your dock until you press **Purse**, and once taken up it is kept to the end of the run. Every floor clear pays **twice the gold**, so the camps buy their ranks sooner, but the miss bank holds **one fewer** (and gives up its soonest-to-expire miss if it was full). The **Still Bell**: on a realm floor with nothing face up and cards held, ring it and every frozen, snowed, vined or burning card is **let go** at once - but the realm **answers** with one strike of its everyday weather, on top of its own clock. A fire or vine the bell frees pays nothing.')
    }
]);

/**
 * Floor bonuses, streak rewards, and optional rules that affect score — mirrors `finalizeLevel` / match resolution in `game.ts`.
 */
export const ENCYCLOPEDIA_SCORING_AND_SURVIVAL_TOPICS: readonly EncyclopediaTopic[] = withBlockTopics('scoring', [
    {
        // Built from the schedule's own act table (`DESCENT_ACTS`), so the Codex cannot drift from the run.
        id: 'sys_descent',
        title: tr.s('The Descent'),
        description:
            tr`The run is a **Descent** of ${DESCENT_ACTS.length} acts to floor ${descentLengthFor(GAME_RULES_VERSION)}: ` +
            DESCENT_ACTS.map((act) => tr`**${act.title}** (floors ${floorOf(act.firstFloor)}-${lastLevelForDescentFloor(act.lastFloor, GAME_RULES_VERSION)})`).join(', ') +
            `. Each act after the first ends on its own **boss floor** (${DESCENT_ACTS.flatMap((act) => (act.bossFloor ? [floorOf(act.bossFloor)] : [])).join(', ')}), ` +
            tr`a room whose mutators stack as no floor before it does. The last, on floor ${descentLengthFor(GAME_RULES_VERSION)}, is **the Warden**: clear its hall and the Descent is won. ` +
            tr`No two runs walk it the same way: past each act's first three floors the rooms come in **the run's own order**, and every run has an **omen**, a Wanderer pair or a mask on its Gate floors from floor ${floorOf(GATE_OMEN_FROM_FLOOR)}, the deep met early. ` +
            tr`**The dungeon remembers you**: after ${OMEN_DISCOVERIES.find((d) => d.omen === 'sleeper')!.afterRuns} finished runs **Sleepers** join the omens, and from your ${TWO_OMENS_AFTER_RUNS}th a run walks with **two**. What the Gate holds grows; the numbers do not.`
    },
    {
        id: 'sys_cartographer',
        title: tr.s('The Cartographer'),
        description:
            tr`Floor 40, the end of the Deep, is the **Cartographer**: the one boss floor dealt **two decks deep**, and for the study window the deck beneath is **charted** - each waiting card's edge shows its element. Then **every ${CARTOGRAPHER_TURN_EVERY_MATCHES}rd match** the deck beneath turns a **quarter, clockwise**: each ring of cells carries its waiting cards a quarter of the way round. The cards on top never move. A **pinned** card keeps what lies under it. What the Cartographer gives when it falls is the door you took before it.`
    },
    {
        id: 'sys_keeper',
        title: tr.s('The Keeper of Halls'),
        description:
            tr`Floor 24, the end of the Living Dungeon, is the **Keeper of Halls**: a Fold, two rooms and a doorway, whose rooms **swap sides every ${KEEPER_SWAP_EVERY_TURNS}th turn**. Each card keeps its place inside its room, so what you know stays true, a room's width over. A **pinned** card stays where it is, and so does the card across from it. The swap comes before the Wanderers step. What the Keeper gives when it falls is the door you took before it.`
    },
    {
        id: 'sys_warden',
        title: tr.s('The Warden'),
        description:
            tr`Floor ${descentLengthFor(GAME_RULES_VERSION)} is the Warden's hall, the end the Descent is built toward. **Every turn past par takes a miss from your bank**, a match as much as a miss, and a turn owed a miss with the bank empty ends the run. ` +
            tr`**Every ${WARDEN_REDEAL_EVERY_TURNS}th turn the face-down cards are dealt again** among their own cells; a pinned card stays where it is. The turn that clears the hall costs nothing: it wins the run. **Met behind the wild or raging door, the Warden is complete**: it falls only to a **Hold released at ${WARDEN_FELL_PAIRS} pairs** or more, and that release wins with pairs left. An empty board does not beat it: it deals ${WARDEN_DEAL_AGAIN_PAIRS} fresh pairs into the cleared cells and the floor goes on, and while you hold, its re-deal waits. Then you choose: take the win, or go on into **Endless**, where the four acts come round again, each cycle half as long, every cycle ending on its Warden. In Endless every floor owes **rent**: a score its clear must pay, shown on the run bar, rising every cycle. A floor that pays less ends the run.`
    },
    {
        id: 'sys_dread_spends',
        title: tr.s('The Dread spends'),
        description:
            tr`From **Awake**, the Dread **buys** more of what a floor already holds: ${DREAD_POINTS_PER_DOUBLING} points, and ${DREAD_POINTS_PER_DOUBLING} more each time the Dread doubles, spent round its price table, dearest first - a **Sleeper pair ${DREAD_PRICES.sleeper}**, a **mask ${DREAD_PRICES.mask}**, a **Wanderer pair ${DREAD_PRICES.wanderer}** - up to ${DREAD_EXTRA_CAP} more of each. It buys only a family the floor already deals, and once the Dread is deep a Wanderer is too cheap to be worth it, so the deepest floors are Sleepers and masks. What it bought is said above the board before your first flip.`
    },
    {
        id: 'sys_dread',
        title: tr.s('Dread'),
        description:
            tr.s('Beside the floor number, **Dread** says how bad the dungeon has become. It rises with every floor, and every floor entered in a ') +
            tr`**wild** realm raises it ${Math.round((DREAD_WILD_MULTIPLIER - 1) * 100)}% more and every **raging** one ${Math.round((DREAD_RAGING_MULTIPLIER - 1) * 100)}%. ` +
            tr.s('It never falls in a run and nothing you play moves it. Its tiers, the next always named before it arrives: ') +
            DREAD_TIERS.map((tier) => `**${tier.name}**`).join(', ') +
            '. Past the last, it only deepens.'
    },
    {
        // Rules 116 (`rarity-rank-rules.ts`, ST-6): every way a relic grows, on one page.
        id: 'sys_relic_growth',
        title: tr.s('How a relic grows'),
        description:
            tr`A relic grows two ways, and no other. **Its rarity**: Long Look, Deep Pockets, Gilded Chain and the Tallow Candle each come in three strengths, and the shelf’s rarity is the one on offer - **common** the first, **uncommon** the second, **rare** the third. It keeps that strength to the end of the run. A relic you hold is never on the shelf, so a stronger one is found, not bought: sell yours, and it can come back rarer. ` +
            tr`**Awakening**: the **Minted Halo** awakens on the floor clear that ends with ${HALO_AWAKENS_AT} gold held, and the **Glass Crown** on the clear that makes ${CROWN_AWAKENS_AT} clean floors in a row; each takes a new name and keeps a stronger rule to the end of the run, and the clear says so. ` +
            tr.s('No other relic grows, and no rank is sold.')
    },
    {
        id: 'sys_boss_rewards',
        title: tr.s('Doors before the boss'),
        description:
            tr`When the next floor is an act boss - the Keeper, the Deep's boss, the Warden - the clear offers **three doors** again: calm, wild and raging. The door you take is how hard the boss floor's weather blows, and what the boss gives when it falls: **calm** the clear and nothing more, **wild** and **raging** ${BOSS_WILD_GOLD} gold.`
    },
    {
        id: 'sys_layers',
        title: tr.s('Layers'),
        description:
            tr.s('In the Deep, some cells hide a second card underneath. When the card on top leaves its cell - matched, popped, bombed or melted - the card beneath **rises** into it, face down. You never see the lower deck at the start of a floor, and its pairs come in just two elements, so the longest chains of a run are dug out from under the board you learned. A floor is cleared only when nothing is left beneath.')
    },
    {
        id: 'sys_fold',
        title: tr.s('The Fold'),
        description:
            tr`From floor ${floorOf(FOLD_FROM_FLOOR)}, some floors are two rooms with a wall between them and a **doorway** through it. Nothing reaches through the wall: not a pop, not the realm, not a card that moves. A match made in the doorway, on a card either side of it, sends its pop through into the other room; a match anywhere else keeps it on its own side. Each room leans to two elements, so the crossing is worth planning.`
    },
    {
        id: 'sys_wanderers',
        title: tr.s('Wanderers'),
        description:
            tr`From floor ${floorOf(WANDERER_FROM_FLOOR)}, some pairs are **Wanderers**. Every ${WANDERER_STEP_EVERY_TURNS}rd turn, match or miss, each one still face down steps one cell up, down, left or right, trading places with the face-down card there, and leaves a **footprint** on the cell it left for one turn. A pinned card never moves and is never moved. You only learn a card is a Wanderer by turning it, so watch the footprints.`
    },
    {
        id: 'sys_feats',
        title: tr.s('Feats'),
        description:
            tr`**Feats** are things done in the deep game, each said before you do it, in the Collection. Each unlocks a **title**, and some an option; none unlocks a number the game asks of you. ${FEATS.map((feat) => `**${feat.name}**: ${feat.condition} ${feat.unlocks}`).join(' ')} The **Evolve** camp preference ranks the relics your blueprints ask for first.`
    },
    {
        id: 'sys_depths',
        title: tr.s('The Depths'),
        description:
            tr`**Fell the Warden** and the **Depths** open: Depth 1, and each time you fell it at a Depth, the next one, up to ${MAX_DEPTH}. Choose the Depth when you set up a run. Each Depth adds **one named rule**, and a run plays every rule of its Depth and the ones above it; the board crown names the deepest. ${DEPTH_RUNGS.map((rung) => `**${rung.depth}. ${rung.name}**: ${rung.line}`).join(' ')}`
    },
    {
        id: 'sys_learned_rule',
        title: tr.s('It learned you'),
        description:
            tr`From floor ${floorOf(41)} every floor **tells you one thing it learned** about how you play, before your first flip: the **element you have matched most** this run is the one it uses. The table has three rules, and the floor names its own: that element **hides behind the masks**, or **the Wanderers** are that element, or **the Sleepers** are. A rule only chooses **which** cards the masks, the Wanderers or the Sleepers land on - **never how many**, and never anything the floor would not deal anyway. Nothing is adjusted in secret: the same run, playing the same way, is told the same rule.`
    },
    {
        id: 'sys_spiral',
        title: tr.s('The Spiral'),
        description:
            tr`**Floors ${floorOf(44)} and ${floorOf(56)} are Spirals**: survived, not cleared. The board is rings. Clear the **outer ring** and it **seals** - those cells leave the board for the floor - and fresh pairs, faces you have not seen, are dealt into the cleared cells inside it. The floor ends when your turns reach **par**, whatever is left, or when the last ring seals. **Score**, not clearance, is the goal; the miss bank still charges your misses.`
    },
    {
        id: 'sys_sleepers',
        title: tr.s('Sleepers'),
        description:
            tr`From floor ${floorOf(SLEEPER_FROM_FLOOR)} some pairs are **Sleepers**: ${sleepersForFloor(SLEEPER_FROM_FLOOR)} a floor, ${sleepersForFloor(55)} from floor ${floorOf(51)}. Match one on a **chain of ${SLEEPER_CHAIN_HOLDS} or more** and it stays down. Match it on less and it **sleeps**: ${SLEEPER_WAKE_TURNS} turns later it comes back, face down, in other cleared cells, to be found again. A Sleeper shows on its face, never on its back. If you clear the board while one sleeps, it wakes at once and the floor goes on.`
    },
    {
        id: 'sys_masks',
        title: tr.s('Masks'),
        description:
            tr`From floor ${floorOf(MASK_FROM_FLOOR)} a few backs **lie**: a masked card shows an element that is not its own, ${masksForFloor(MASK_FROM_FLOOR)} a floor, ${masksForFloor(40)} from floor ${floorOf(33)}. The first time you turn it the mask drops, and its back tells the truth for the rest of the floor. Only one card of a pair is ever masked, so every pair keeps one honest back. A masked card is its true element to everything it does: what it casts, what it pops, how it reacts.`
    },
    {
        id: 'sys_reprise',
        title: tr.s('Reprise'),
        description:
            tr`From floor ${floorOf(VERB_STAIRCASE_FIRST_FLOORS.reprise)}, once a floor, **Reprise** pays your last **${REPRISE_TURNS} turns** again, in order: each **match** scores what it scored and adds a link to your chain; each **miss** costs its miss again and breaks the chain. No card moves and no turn is counted, so press it after good turns. The **Echo Chamber** evolution makes it ${ECHO_CHAMBER_TURNS}.`
    },
    {
        id: 'sys_carve',
        title: tr.s('Carve'),
        description:
            tr`From floor ${floorOf(VERB_STAIRCASE_FIRST_FLOORS.carve)}, **Carve** spends ${CARVE_LINKS} links of the Hold meter to aim your next pop: up, right, down or left, drawn on the board until it is used. A realm's reaction takes the pairs on that side first and ${CARVE_BURST_EXTRA_PAIRS} more of each element; a plain pop takes that side first and reaches one card further along it. A held match pops nothing, so a carve set while holding shapes the **release**. A carve with nothing on its side is spent by the next pop all the same. It never costs a turn or a miss, and the floor's end takes it.`
    },
    {
        id: 'sys_flurry',
        title: tr.s('The Flurry'),
        description:
            tr.s('Past the Gate the study is a **Flurry**. While the faces are up and the clock runs, tap both cards of a pair and they are yours at once - matched, scored, the chain climbing - and the study goes on. Tap two that are not a pair and the study ends there: the faces go down, no miss is charged, and the floor is memory again. Every pair you grab is one you need not remember, and a wrong tap throws away the study you were using to remember the rest. A Flurry stops when half the floor’s pairs are gone; a three, a boss floor and the Spiral keep their quiet study.')
    },
    {
        id: 'sys_match_rules',
        title: tr.s('Match rules'),
        description:
            tr.s('Plain floors change **what makes a pair**, more of them the deeper you go - one in the Gate, two in the Living Dungeon, three in the Deep, and in the Abyss every plain floor after its first - and the crown says so before your first flip. On **Opposites** every pair is one picture in two **opposite elements** - ember with tide, moss with bone: one card of each pair wears its opposite on its back and its face, so a card’s partner wears the other colour. Each card is still its true element to everything it does: what it casts, what it pops, how it reacts. On **Element pairs** any two plain cards of **one element** are a pair, whatever the picture, and the backs keep their element hidden: remember the colours you turn. A marked card - a Wanderer, a mask, a Sleeper, an odd card - keeps its own partner, and the two cards left behind by an element match become a pair of their own. On **Triples** some pictures come in **threes**, and each card of a three wears three pips on its back. Turn two of a three and they wait face up: the **third** claims all three as one match; any other card is a miss, and all three turn back. Past the Gate a floor may take **Sequences**: threes whose cards wear one, two or three pips, their **place** in the three. Turn the one, then the two, then the three of one picture to claim them; a two before its one, or a three before its two, is a miss at once.')
    },
    {
        id: 'sys_hold',
        title: tr.s('The Hold'),
        description:
            tr`From floor ${floorOf(VERB_STAIRCASE_FIRST_FLOORS.hold)}, every link of your chain fills the **Hold** meter, ${HOLD_METER_SEGMENTS} to arm it. Press **Hold** and every pair you match keeps its pop: it scores and counts, but nothing breaks around it. Press **Release** and every held pair breaks at once, at the chain you hold then - one break for each element. On a realm floor an element that meets no other **bursts its own**: its nearest face-down pairs go, one for each pair of it you held. A miss while holding drops the oldest half of what you hold, but never all of it.`
    },
    {
        id: 'sys_void_spew',
        title: tr.s('The void spews'),
        description:
            tr.s('Lose a combo of **Inferno** (16) or better to a miss and the room collapses into the **void** - and the void spits. It lays **brand-new pairs**, faces you have not seen on this floor, face down into cells you had already cleared (one, plus one for every ten links over sixteen, three at most), and then **reshuffles every face-down card on the board**, pinned ones too. A big combo lost costs what you knew, and leaves more to find.')
    },
    {
        id: 'sys_combo_heat_perks',
        title: tr.s('Heat: what a hot combo changes'),
        description:
            tr.s('Your **combo** carries from floor to floor until a miss, and past **Warm** (3) it gets hot: **Hot** at 6, **Blazing** at 10, **Inferno** at 16, **Legendary** at 25, and an **ascension** every 25 after. Heat changes the board, not just the room. **Afterglow**: from Hot, every match lights face-down cards touching it until your next flip - **one** at Hot, **two** at Blazing, **three** from Inferno - nothing spent, not a peek. **The wider pop**: from Blazing a break may take **one pair more** than its rung allows. **The longer reach**: from Inferno the first wave walks **a step further** along the clump. The heat you carry **into** a turn is what counts, and it buys **no misses**: a miss at any heat ends the combo and costs the bank the same.')
    },
    {
        id: 'sys_floor_schedule_and_featured_objective',
        title: tr.s('Floor schedule, featured objectives, and the objective streak'),
        description:
            tr`Rules 64 add **Amplified reaction** in Anchor Chain and **Calm the realm** in Trap Hall. Match two pairs of one element, then another without a miss; for Calm the realm use Water, Water, Ice to hold hazards still with Freeze-over. Each pays **+${FLIP_PAR_BONUS_SCORE}** score and uses the existing objective streak. Seeded circuits and ribbons guarantee a stable three-pair recipe while the rest of the deck can deepen. ` +
            tr`**Classic Run** uses a repeating chapter schedule: each floor has a **name**, a short **hint**, and **one featured objective** — **Scholar style**, **Flip par**, or **Cursed last** — that pays a floor bonus when you clear with it intact. Consecutive featured-objective clears build an **objective streak**: the first clear starts it, and each clear after that adds a **+${FEATURED_OBJECTIVE_STREAK_BONUS_PER_STEP}** score kicker per streak step, capped at **+${FEATURED_OBJECTIVE_STREAK_BONUS_MAX}**. Missing the featured objective on a clear decays the streak by **${FEATURED_OBJECTIVE_STREAK_MISS_DECAY}**; a floor without a featured objective leaves it untouched.`
    },
    {
        id: 'sys_perfect_floor_vs_achievement',
        title: tr.s('Perfect floor vs Perfect Memory (achievement)'),
        description:
            tr.s('A **perfect floor** means **zero tries** (no failed mismatches) on that level: you get the perfect-clear **score** bonus and a top **rating** tier. The **Perfect Memory** achievement additionally requires you **never used disallowed powers in that run**—no **shuffle** (full-board or row/region), tile swap, peek, undo resolve, gambit, flash, or wild match (pins are still fine). Do not confuse “perfect floor score” with the achievement gate.')
    },
    {
        id: 'sys_recall_focus',
        title: tr.s('Recall Focus and forgotten tiles'),
        description:
            tr.s('**Recall Focus** is the floor-level memory readout. Clean remembered matches raise focus and can add memory score; mismatches, shuffles, swaps, peeks and other memory aids can lower focus and mark affected tile memories as unstable. If you later match a pair containing those tiles, the forgotten markers are removed, so the HUD distinguishes a lapse from a recovered memory.')
    },
    {
        id: 'sys_scholar_style_floor',
        title: tr.s('Scholar-style floor bonus (not only the contract)'),
        description:
            tr`The **scholar-style** objective is worth **+${SCHOLAR_STYLE_FLOOR_BONUS_SCORE}**. Outside scheduled endless chapters, it still behaves like a normal stackable floor objective: clear the floor **without moving the board on that floor** — no full-board shuffle, row shuffle or tile swap — and you get the bonus. In modern endless chapters, you earn it only on floors where **Scholar style** is the **featured objective**.`
    },
    {
        id: 'sys_flip_par_floor',
        title: tr.s('Flip par (within the floor par)'),
        description:
            tr`The **flip par** objective is worth **+${FLIP_PAR_BONUS_SCORE}**. Clear the floor within its stated **par** of turns (the same par the run bar shows) and you get the bonus. A turn is a pair of flips resolved, match or miss; the gambit's three flips are one turn. Outside scheduled endless chapters this can stack with other floor objectives; in modern endless chapters it pays out only when **Flip par** is the **featured objective** for that floor.`
    },
    {
        id: 'sys_cursed_last',
        title: tr.s('Cursed last objective'),
        description:
            tr`**Cursed last** is worth **+${CURSED_LAST_BONUS_SCORE}**: one pair is marked cursed, and you must match it **last** among real pairs. Outside scheduled endless chapters it behaves like a normal floor objective. In modern endless chapters it only appears when it is the floor's **featured objective**, and endless floors generate the cursed pair only on **Cursed last** chapters.`
    },
    {
        id: 'sys_boss_floor_multiplier',
        title: tr.s('Boss floors'),
        description:
            tr.s('Floors tagged **boss** apply a **score multiplier** (~1.15×) to the pre-boss subtotal for that clear (the floor-end bonus and stacked objective bonuses included before the multiply).')
    },
    {
        id: 'sys_shuffle_score_tax',
        title: tr.s('Shuffle score tax (optional)'),
        description:
            tr.s('When the **shuffle score tax** option is on in settings, each **full-board shuffle** multiplies your run’s **match-score multiplier** down by a modest factor—**additional shuffles compound** the penalty for that run. Every shuffle is taxed; there is no free first one. Distinct from floor objective bonuses.')
    },
    {
        id: 'sys_encore_pairs',
        title: tr.s('Encore pairs'),
        description:
            tr.s('Meta progression remembers which **pair keys** you cleared last run; matching one of those pairs again this run grants a small **flat encore bonus** on that match.')
    },
    {
        id: 'sys_presentation_mutator_penalties',
        title: tr.s('Presentation mutators (match score)'),
        description:
            tr.s('**Wide recall**, **Silhouette twist**, and **Distraction channel** apply a small **flat penalty to each successful match score** while active (rules stay consistent between logic and renderer).')
    }
]);

/**
 * Settings, optional assists, pacing systems, and dev-only notes — do not duplicate full numeric tables from `contracts.ts`.
 */
export const ENCYCLOPEDIA_SETTINGS_AND_ASSISTS_TOPICS: readonly EncyclopediaTopic[] = withBlockTopics('settings', [
    {
        id: 'assist_pair_proximity',
        title: tr.s('Pair proximity hints'),
        description:
            tr.s('Optional setting: shows **distance-class** hints between paired tiles (Manhattan steps on the grid). **Informational only**—does not change score, streak math, or perfect / achievement rules. ') +
            tr.s('The number is read off the live board on every flip and every break: a tile a chunk took is a gap, never a partner, and a card whose partner broke away shows no number at all.')
    },
    {
        id: 'assist_focus_dim',
        title: tr.s('Focus dim'),
        description:
            tr.s('Read-only **focus assist** may dim tiles outside the current attention set so the active tiles read more clearly. Does not change what you can flip or match.')
    },
    {
        id: 'opt_weaker_shuffle',
        title: tr.s('Weaker shuffle (full vs rows-only)'),
        description:
            tr.s('Settings can force **row-preserving** shuffles (only hidden tiles permute **within each row**) instead of a full hidden-tile Fisher–Yates. **Full-board shuffle** charges refer to the full-board tool; **row / region shuffle** stays a separate control.')
    },
    {
        id: 'opt_resolve_echo',
        title: tr.s('Resolve timing & echo'),
        description:
            tr.s('Adjust how long matches and mismatches **linger** before the board unlocks (`resolveDelayMultiplier`). **Echo** adds extra feedback time on a **two-flip mismatch** (accessibility). **Gambit** uses a **separate** resolving delay after the third flip and does **not** apply that same echo extension—so mismatch timing can feel different from a straight two-flip miss when echo is enabled. These change **feel**, not scoring formulas.')
    },
    {
        id: 'meta_memorize_pacing',
        title: tr.s('Memorize pacing'),
        description:
            tr.s('Study time starts from a **base**, adjusts in **steps** toward a **floor minimum**, and **relaxes** every few levels so memorize does not shrink every single floor. A floor resident can lend or take a little of the **next** floor\'s study time (capped).')
    },
    {
        id: 'meta_floor_cycle_boss',
        title: tr.s('Endless floor cycle & boss tags'),
        description:
            tr.s('In **Classic Run** with the modern floor schedule, each level draws a named **chapter**, **act**, **biome**, **active mutators**, a **featured objective**, and a **pacing tag** (normal, breather, or **boss**) from a **12-floor repeating cycle**. The cycle is grouped into Act I / Lantern Academy (floors 1–4), Act II / Shadow Archive (floors 5–8), and Act III / Spire Convergence (floors 9–12). **Boss**-tagged clears apply the boss **score multiplier**; some boss steps may add presentation mutators for variation.')
    },
    {
        id: 'dev_debug_peek',
        title: tr.s('Debug peek (development)'),
        description:
            tr.s('Development builds may expose an extra **face-reveal** window for debugging. It is not part of shipped balance; turn it off when validating fair play.')
    }
]);

/** Bonus pickups and special tile types. */
export const ENCYCLOPEDIA_PICKUP_AND_BOARD_TOPICS: readonly EncyclopediaTopic[] = withBlockTopics('pickup_and_board', [
    {
        id: 'chain_chunk_fever',
        title: tr.s('Chain, chunk and Fever'),
        description:
            tr.s('**On a realm floor - every floor of a run - a match takes its own pair and nothing else. What pops is the reaction** (see **Resonance and reactions**): match one element twice, then another, and the reaction bursts the nearest pairs of both, as many of each as its potency. The rungs below still multiply what a burst pays and still climb with every pair it takes; the contact rule that follows is the old pop, which a floor outside any realm still plays by. ') +
            tr.s('A match on its own just matches. Build a chain of three (Clean) and matches start to **pop**: a same-suit pair the two tiles you matched are touching breaks away with them. ') +
            tr.s('A pop only ever takes what it is touching - a pair goes when the wave holds **both** halves, and nothing is ever taken across a gap - and it is capped by the rung: up to one extra pair at Clean, two at Sharp, four at Fever, nearest first. These are extra pairs beyond the pair you matched, and the layout decides how many are in reach. A **breather** allows one extra pair at every rung, including before Clean. ') +
            tr.s('Sharp, a little over half the floor\'s pairs of momentum and four at least, runs the reaction one wave on from where the pop stopped. ') +
            tr.s('Fever, three quarters and seven at least, runs it three waves and lets it **bridge** into the one clump its cards were touching, whatever that suit is. Every pair a break takes adds to the chain\'s momentum. ') +
            tr.s('Treasure inside a break spills and pays as if you had matched it. Each popped pair starts at **60% of a base match\'s score**, then the break multiplies by its tier (Clean ×2, Sharp ×4, Fever ×8) and ripple (×1.75 for a second wave, up to ×6). **The combo pays:** the pair you matched is paid at the same multiplier, so the ×N beside the combo is what every match is worth - ×1 Lone, ×2 Clean, ×4 Sharp, ×8 Fever, and past Fever one more for every three links, without end. Each step the multiplier climbs drops a coin into the purse, so a long streak buys the store’s items. A miss drops it all back to ×1. Broken pairs give no recall credit - memory still pays best - but they ') +
            tr.s('clear the floor faster, and a longer ripple pays more. A miss ends the chain and puts the fire out. ') +
            tr.s('A suit that can no longer pop - no two of its pairs within reach of each other - loses its last pair on its own: that is the drop, and it happens at any chain, so the last pair of a suit is never a pair you have to grind out. ') +
            tr.s('A break with a shape gets a name on the run line: a ripple that ran on, a drop, a long clump, a bridge into the suit next door, a treasure spill, a clean sweep of a suit. ') +
            tr.s('Clear the floor with momentum still standing and the floor-end bonus multiplies with the tier: 1.5x at Clean, 2.5x at Sharp, 5x at Fever - Extreme Fever. Never the rating. ') +
            tr.s('Your **combo carries from floor to floor until you miss** - the chain, its tier, its cascade and early-start momentum, all of it. A floor cleared at Fever opens the next one at Fever, and the only thing that ends it is a miss. ') +
            tr.s('Past Fever the combo keeps heating: **Warm** from 3, **Hot** from 6, **Blazing** from 10, **Inferno** from 16, **Legendary** from 25. The heat changes nothing a rule reads - the rungs still decide what a break takes - but the whole game answers it: flames climb the chain rail, the combo number burns, embers rise off the cards, the torches and the ring go wild, lightning through every pop forks and thickens, and the edges of the screen glow in the stage\'s colour. ') +
            tr.s('Every run has a **temper**, rolled from its seed: most burn **Ember**; some run **Frost**, and the combo goes cold instead - Chill, Cold, Frozen, Glacial, Absolute Zero - with snow drifting down off the cards; some run **Storm**. One run in fifty is **Prismatic**, the rare one: every colour at once, and its stamps say so. The temper changes nothing a rule reads, and on a floor in a realm the heat burns in the realm\u2019s own element instead - frost, ember, storm, tide or grove. A combo of fifty, and of every hundred, gets a stamp of its own.')
    },
    {
        id: 'odd_cards',
        title: tr.s('Odd cards: the Hourglass'),
        description:
            tr.s('Some floors deal a pair that is not like the others, and the board names it. Face down an odd card looks like any card of its element - no mark gives its pair away - and its mark is on its **face**: turn one to find it. ') +
            tr.s('An **Hourglass** shows its **turns of sand** on its face. Every turn spends one. Match its pair, or burst it, while sand is left and it pays **3 gold and 60 score**. When the sand runs out the mark is gone and the pair is a plain pair: you lose the prize and nothing else. A bomb takes the pair without the prize. Floors from three on can have one.')
    },
    {
        id: 'colossus',
        title: tr.s('The Colossus'),
        description:
            tr.s('On a **boss floor** a great card stands at the head of the board, two cards wide and two tall: the **Colossus**. It shows **one element for the whole fight**, picked when the floor is dealt from the elements this floor holds enough pairs of to beat it. ') +
            tr.s('**Each turn that takes a pair of its element is a hit**, and the card cracks. A pair a reaction bursts counts too, but **a turn lands one blow** however many pairs it took - **two with your combo at Fever**, so the streak you built is a weapon here. Nothing else hurts it: a match of any other element, a miss, a tool. ') +
            tr.s('It takes two hits on a small floor, three on most, four on a large one, and gives you twice that many turns and two more. The card counts both down. ') +
            tr.s('**Out of turns, it breaks**: its four cells\' worth of cards, **two new pairs of its own element**, dealt **face down** into cells you have already cleared, or onto the end of the board. They are pairs like any other, to be found and matched. It breaks once and is gone. ') +
            tr.s('**Felled**, it pays 90 score and 2 gold for every hit it took. It never holds the floor: clear every pair and the floor ends whether it stands or not. ') +
            tr.s('A tool that takes no turn - a bomb, a peek, a shuffle - does not move its clock. (A run begun before this Colossus keeps the one it started with, which turned to a new element every turn.)')
    },
    {
        id: 'realms',
        title: tr.s('Realms and their weather'),
        description:
            tr.s('Every floor is in a **realm**. On a calm or wild floor the realm is the place - its look, its sound, which element reaches furthest - and everything that happens to the board comes from your matches (see **The elements**). On a **raging** floor the realm also plays the board with you: its weather comes on a clock you wind yourself - every few turns, match or miss - and the chip at the top says how many turns are left. ') +
            tr.s('**The Frozen Reach**: a miss freezes both cards it showed for two turns, and a frozen card cannot be turned; a **blizzard** slides one row of face-down cards with the wind and snows their backs over, so their suits cannot be read until you turn them. ') +
            tr.s('**The Cinder Deep**: **wildfire** lights a card on a three-turn fuse. Match it and its partner in time and the fire is **doused** for two gold; let the fuse run out and it burns a gold and spreads to a neighbour. ') +
            tr.s('**The Drowned Vault**: the **current** runs one column of face-down cards down a step, the bottom card to the top, and sweeps across the room. ') +
            tr.s('**The Thunder Spire**: **lightning** swaps two face-down cards and leaves both lit until your next flip - what it shows you is where they landed. ') +
            tr.s('**The Overgrown Crypt**: **vines** creep over a card and hold it so it cannot be turned; a match beside vines cuts them, a gold for every vine. ') +
            tr.s('Every third weather of a raging floor is the realm\u2019s **peak**: a **Whiteout** snows over every back on the board; a **Firestorm** lights a fire and spreads every fire at once; a **Spring Tide** runs two columns; a **Thunderclap** lights a whole row until your next flip and moves nothing; a **Bloom** flowers the vines, and a bloom you cut pays three gold. The chip at the top names the peak when it is next. ') +
            tr.s('A **Raging** realm strikes back at a miss, on the two cards you just saw: the Cinder Deep **scalds** them, both burning on a two-turn fuse; the Drowned Vault\u2019s **undertow** drags each a cell down its column; the Thunder Spire\u2019s **static** throws each across the board, unlit; the Overgrown Crypt **snares** both in vines. ') +
            tr.s('Matching beside frozen cards shatters their ice. However the weather falls, a floor always keeps a pair you can turn: if the ice and the vines would leave none, they give way.')
    },
    {
        id: 'element_alchemy',
        title: tr.s('Alchemy'),
        description:
            tr.s('Every card is made of its element, and you can see which: **Fire** is char split by molten veins, **Water** is deep blue under a web of light, **Frost** is faceted ice, **Grove** is moss and leaves. When an element reaches a face-down card - your casts, the realm\u2019s weather, a raging backlash, the frostbite of a miss - the card answers first. ') +
            tr.s('Its **own** element it drinks: nothing happens to it, and it gains a **charge** and glows, brighter the more it holds - there is no limit. Every cast also charges the cards of its own element right beside it. Match a charged card and its charge joins its element\u2019s **resonance**, with a gold for every four charges; miss it and the charge is lost. ') +
            tr.s('The element its own **puts out** is **neutralized** and does nothing: **water puts out fire**, **fire melts frost**, **frost kills growth**, and **roots hold against water**. The other two elements land as always. ') +
            tr.s('So a fire card never burns and never freezes, a water card is never carried off or set alight, and a frost or grove card shrugs off what its element beats. Casts skip immune cards to find a vulnerable target; even when none remain, the ground changes.')
    },
    {
        id: 'element_resonance',
        title: tr.s('Resonance and reactions'),
        description:
            tr.s('The elements **stack, and never stop**. Every pair you match of an element - the pairs its pop takes too - is a stack of its **resonance** for the whole run, and the strip beside the board counts all four. Each stack is score on that element\u2019s matches, and every **tier** (at 2, 6, 12, 20, 30 stacks and on) widens its cast by a step. A card you miss sheds a stack of its element. ') +
            tr.s('Match the **same element again** and you build a **streak**, floor to floor; a miss breaks it. At two in a row the streak is **primed**, and the next match of a **different** element spends it: the two elements **react**. The potency is the streak, plus half the spent element\u2019s tier, plus half your depth in the Thunder Spire. ') +
            tr.s('**Every amplified streak reaction bursts cards**: as many pairs of each of the two elements as its potency, the nearest to your match first, gone from the floor and paid as a pop at your combo\u2019s rung. A plain match pops nothing. On top of the burst, each reaction does its own thing. ') +
            tr.s('**Steam** (fire and water) shows that many of the nearest faces until your next flip. **Blaze** (fire and grove) burns every vine on the floor and pays a gold for every two of its potency. **Thaw** (fire and frost) frees every card of ice and snow and scores 25 times its potency squared. **Freeze-over** (water and frost) holds the floor still for its potency plus one turns: no weather, no backlash, no frostbite, no fuse burning down. **Flood** (water and grove) adds its potency to both elements\u2019 resonance. **Frostbloom** (frost and grove) charges that many of the nearest cards. ') +
            tr.s('So every turn asks: the same element again, and deeper - or a different one now, and the reaction.')
    },
    {
        id: 'element_groups',
        title: tr.s('The elements'),
        description:
            tr.s('Every elemental match casts, even a single pair: **Fire** clears ice and vines and ignites a vulnerable block on three-turn fuses; **Water** douses fires and carries unanchored cards; **Frost** freezes vulnerable blocks, preventing flips until thawed; **Grove** binds vulnerable blocks with vines, preventing flips and drift. Match nearby to break ice or cut vines for gold, or cast Fire to clear them. Vines carry seeds worth 1 gold when eventually matched; Water or strong casts grow 2-gold seeds. Fire burns seeds away. Calm pauses weather but never prevents player ignition; Steam or Thaw quenches it. ') +
            tr.s('Casts start at two steps of reach, three in their own realm (either half of a confluence). Every three combo and every resonance tier adds a step. Casts start with a two-card budget. Touching cards of the same element carry the cast through their whole block, beyond the initial reach and budget. Every six combo, two resonance tiers, extra popped pair and multiplier doubling adds to that budget, up to six before finishing the last block. Short material bursts show casts, muted sparks show counters, and gold motes show absorbed charges. Combo six or tier two grows blooming vines worth 3 gold when cut. Frost lasts 1 turn at base power, 2 at power 3, and 3 at power 6. All holds cover at least two complete pairs with a common treatment, leaving another pair free; cutting an incomplete cohort releases it. Every cast shows its outcome or a reason it was resisted or blocked. A persistent result beside the elements opens the full receipt. ') +
            tr.s('Every match leaves **ground** under its cells and their neighbours, surviving even after the cards leave. Ice anchors cards against elemental movement; a later match on planted roots harvests one gold. The first different material under the matched cards, in board order, reacts locally at power 1. Neighbour patches cannot choose the reaction. Steam douses fires and reveals a face; Thaw melts ice, snow and rime for 25 score; Blaze burns vines, seeds and blooms for one gold; Freeze-over douses fires, plants ice and calms the arena for two turns; Flood plants roots, ripens seeds and grants one Water and Grove resonance; Frostbloom charges a card. Bare cells use the arena material; Storm reveals an extra face. Amplified streak reactions use these same recipes at greater power across the board. Open **Casts** for the last match receipt, upcoming reactions, counters and current strength.')
    },
    {
        id: 'realm_sway',
        title: tr.s('The sway'),
        description:
            tr.s('Your matches lean the world. Every suit belongs to a realm - **ember** to the Cinder Deep, **tide** to the Drowned Vault, **moss** to the Overgrown Crypt, **bone** to the Frozen Reach - and every pair you match of a suit whose realm you are not in, pops included, leans the floor toward it. The lean comes with you down the stairs like your combo, and like your combo a miss wipes it. At **five pairs** of one suit the floor **tips** into that realm: a named reaction (frost meeting ember is a **Thaw**), at the same severity, once a floor. A tip clears nothing and pays nothing - what the old weather left stays. The realm chip counts the lean, and the backs of the leaning suit take on the realm that is coming. The Thunder Spire has no suit: you can lean your way out of a storm, never into one.')
    },
    {
        id: 'realm_travel',
        title: tr.s('Travel'),
        description:
            tr.s('The next arena is selected **randomly** when a floor clears. Floors continue on their own, except every third clear, which opens the stop. A shared seed repeats the same journey. A run opens somewhere calm. ') +
            tr.s('A **Calm** arena pays normal clear gold, **Wild** pays a quarter more and **Raging** pays half again. Only raging arenas have a regular weather clock; the others react to your matches and misses. ') +
            tr.s('From the fourth floor a wild arena can be a **confluence**: two realms at once. Both affect the floor and the clear pays **double**. Matching an omen settles the floor on its realm alone. ') +
            tr.s('What you leave behind follows you. Every fire that **burnt out** leaves **smoke**: the next floor\u2019s study is 12% shorter for each, up to three. A floor that froze four cards or more sends a **chill**: two cards on the next floor start frozen. Clear a realm floor **clean** by that realm\u2019s measure - nothing frozen in the frost, no fire burnt out in the ember, within par in the tide or the storm, two vines cut in the grove - and you go deeper twice as fast. Every clear in a realm takes you a level **deeper** into it, and every other realm fades by one; there is no limit. Each level is a quarter more gold on that realm\u2019s clears up to three and a twentieth after, one more pair of the floor made of the realm\u2019s element (up to half the floor), and more resonance from it. But a deep realm bites: it strikes back at a miss on a **wild** floor from depth three, and even a **calm** one from depth six, and its raging weather reaches further. The arena HUD shows your current realm.')
    },
    {
        id: 'tile_suits',
        title: tr.s('Suits'),
        description:
            tr.s('Every tile wears one of four suits on its back — Ember, Tide, Moss or Bone — and both halves of a pair share it. ') +
            tr.s('Suits are shuffled across the board, so nothing is laid out for you and no two floors look alike. ') +
            tr.s('A floor carries about one suit for every three pairs it deals, rounded up: the very first board shows two, and all four are out by around the fifth floor. ')
            + tr.s('What the floor decides is the palette, not the layout: a breather, a rush, a speed or a trap floor and a spotlight floor deal three suits, everything else four. No floor past the first deals two: one suit over half a board was a board where every match popped, and the pop is capped now, so the palette is a map to read rather than a lever. ') +
            tr.s('Focus or select a hidden tile and the board outlines the cards it is touching that share its suit, and says how many pairs a Sharp break there would take. ') +
            tr.s('The symbol on the front is still the thing to remember; the suit is the thing you can see.')
    },
    {
        id: 'pickup_findables',
        title: tr.s('Findables (bonus pickups)'),
        description:
            tr.s('Procedural floors spawn **real** pickup pairs by default: floors 1–3 have one pair, later floors have one or two, and **Dense pickups** guarantees two. There is one kind: the **score glint**, +25 score. Matching the carrier pair claims it, a chunk break that takes it spills it and pays it out, and Peek only reveals it.')
    },
    {
        id: 'board_wild_tile',
        title: tr.s('Wild / joker tile'),
        description:
            tr.s('Optional tile that can match a normal symbol per run rules. Typically one use per run; shown as Wild in copy.')
    },
    {
        id: 'board_cursed_pair',
        title: tr.s('Cursed pair objective'),
        description:
            tr.s('One **real** pair may be marked **cursed**. Match it **last** among normal pairs to earn the **cursed last** floor bonus; matching it while other real pairs remain forfeits that bonus.')
    },
    {
        id: 'board_tile_traits',
        title: tr.s('Tile traits'),
        description:
            tr.s('**Tile traits** are pair-level rules layered onto ordinary match pairs from floor 4 onward; the first three floors carry none. **Echo** grants a peek charge on clean match. **Heavy** grants +35 score on clean match and a miss on it costs one more from the bank. **Conduit** converts nearby traits into score. **Stasis** locks a nearby trait tile from being opened first next turn. Traits standing next to each other add to these effects — Conduit beside Echo also grants a peek charge, Conduit beside Stasis adds score and pulses the same lock.')
    },
    {
        id: 'board_shifting_spotlight',
        title: tr.s('Ward & bounty (shifting spotlight)'),
        description:
            tr.s('With **Shifting spotlight**, a Ward pair scores less if matched while highlighted; a Bounty pair grants extra score. Rotates on match, miss, or gambit.')
    }
]);

/** Challenge runs and contract flags (endless + flags, not separate `GameMode`). */
export const ENCYCLOPEDIA_CONTRACT_TOPICS: readonly EncyclopediaTopic[] = withBlockTopics('contract', [
    {
        id: 'contract_scholar',
        title: tr.s('Scholar contract'),
        description:
            tr.s('Menu / run flag: **no full-board shuffle** for the whole contract (row/region tools follow current rules). Separate from the **scholar-style per-floor bonus**, which any run can earn floor-by-floor by not moving the board on that floor.')
    },
    {
        id: 'contract_pin_vow',
        title: tr.s('Pin vow'),
        description: tr.s('Caps how many pins you may place over the **whole run**—track pins carefully.')
    },
    {
        id: 'contract_max_mismatches',
        title: tr.s('Max mismatches'),
        description:
            tr.s('Optional hard cap on mismatch resolutions; exceeding it ends the run immediately (can combine with presentation mutators).')
    }
]);

/** Featured menu entries that are not separate `GameMode` ids — still encyclopedia entries. */
export const ENCYCLOPEDIA_FEATURED_RUN_TOPICS: readonly EncyclopediaTopic[] = withBlockTopics('featured_run', [
    {
        id: 'featured_practice',
        title: tr.s('Practice'),
        description: tr.s('A descent that is not recorded: achievements are off, and you hold a **Flash pair** charge - a brief look at one hidden pair - to learn with.')
    },
    {
        id: 'featured_pass_and_play',
        title: tr.s('Pass and Play'),
        description:
            tr.s('Two to four players, one device, one board. Find a pair and you go again; miss and the device moves on. The floor’s turns are shared - they are the clock the table races. The table plays **three floors** and the highest total wins. Achievements are off at a shared table.')
    },
    {
        id: 'featured_wild',
        title: tr.s('Wild / joker run'),
        description:
            tr.s('A descent with a **joker** in hand: it pairs with any card, and one you do not spend comes down to the next floor with you. Every floor also carries the Wild set of **Sticky fingers**, **Short memorize** and **Dense pickups**, on top of that floor’s own schedule - its boss floors and **Colossus**, breathers, featured goals and mutators, the same as any classic descent.')
    }
]);
