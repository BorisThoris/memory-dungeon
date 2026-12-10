import { GAME_RULES_VERSION, type RelicId, type RunState } from '../../shared/contracts';
import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room } from '../../shared/test-hall-kit';
import { legalRelicBans, relicBanCap } from '../../shared/relic-ban-rules';
import { isStoreStopFloor, stopShelfRelics } from '../../shared/run-store-rules';
import { STOP_SHELF_RELICS } from '../../shared/stop-choice-rules';

/** Nine of the commons the shelf draws most, banned: the most the rules allow at rules 120 (a third of 27). */
const BANS: readonly RelicId[] = legalRelicBans(
    ['compass_needle', 'masons_square', 'lodestone', 'bellows', 'jewelers_loupe', 'gravediggers_spade', 'mend_thread', 'cartographers_pin', 'lead_apron', 'conduit_coil'],
    GAME_RULES_VERSION
);

/** A stop's shelf after a clear or a reroll: full, nothing on it banned, and the run's list the full nine. */
const shelfClean = (r: RunState): string | null => {
    const shelf = stopShelfRelics(r);
    const banned = shelf.filter((id) => (r.relicBans ?? []).includes(id));
    return r.status === 'levelComplete' && isStoreStopFloor(r.board?.level) && shelf.length === STOP_SHELF_RELICS && banned.length === 0 && (r.relicBans ?? []).length === relicBanCap(r.runRulesVersion)
        ? null
        : `status ${r.status}, floor ${r.board?.level}, shelf ${shelf.join('/')}, banned on it ${banned.join('/')}, list ${(r.relicBans ?? []).join('/')}`;
};

/** A stop on `level` with the nine banned: the clear opens it, then four rerolls draw it again. */
const banRoom = (level: number, act: string): Omit<TestHallRoom, 'id'> => ({
    title: `Banned relics never reach the shelf (${act}, floor ${level})`,
    mechanic: 'A run started with a ban list (set in the Collection) never sees a banned relic on a stop’s shelf: not as a stop opens, not on a reroll, not as the relic that works with one held. The list may ban a third of the relics the shelf can offer, ten at most, and each rarity keeps enough to fill the shelf.',
    graphMechanicIds: ['inventory.relic_bans', 'progression.store_stop'],
    tryThis: `Nine common relics are banned (the most the rules allow). Clear floor ${level}: the stop’s three relics are none of them. Reroll four times: a banned relic never shows.`,
    build: () => room(['a:e b:t', 'b:t a:e'], { level, run: { gold: 900, relicBans: [...BANS], runRulesVersion: GAME_RULES_VERSION } }),
    script: [
        { step: { do: 'clear' }, says: `the stop on floor ${level} opens with three relics, none banned`, expect: shelfClean },
        { step: { do: 'reroll' }, says: 'a reroll draws three more, none banned', expect: shelfClean },
        { step: { do: 'reroll' }, says: 'again', expect: shelfClean },
        { step: { do: 'reroll' }, says: 'again', expect: shelfClean },
        { step: { do: 'reroll' }, says: 'and again: the list is the run’s to the end', expect: shelfClean }
    ]
});

/**
 * Relic bans' rooms in the test hall (`relic-ban-rules.ts`): three stops, at the Gate, in the deep and past the Warden,
 * where the shelf's rarity odds differ (`RARITY_WEIGHTS_BY_ACT`), each walked at its own seed and at the hall's reseeds.
 */
export const rooms: readonly TestHallRoom[] = [
    { id: 'relic-bans', ...banRoom(3, 'the Gate') },
    { id: 'relic-bans-deep', ...banRoom(21, 'the deep') },
    { id: 'relic-bans-endless', ...banRoom(45, 'Endless') }
];
