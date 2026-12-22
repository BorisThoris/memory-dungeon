/**
 * What the parity tools share about the soak (`src/shared/run-soak.ts`, imported read-only): a soak step's label read as
 * an md-core action, a run stripped of what the harness ignores, and the options `soakRun` creates a player's run with.
 * Used by `record.ts` (traces on disk) and `soak-dual.ts` (md-core played live beside the TS soak).
 */
import { type RunState } from '../../src/shared/contracts';
import { chooseRealmDoor } from '../../src/shared/realm-rules';
import { SOAK_PLAYERS, soakRelicBans, soakStartingKit } from '../../src/shared/run-soak';

/**
 * A study with Flurry grabs, as its presses. An odd last press is held, then either a wrong tap ended the study (the held
 * card goes back down) or the sim's next press was refused (a card frozen in the grab) and the card stays up into play:
 * `held` says which, read off the run after.
 */
const studyFlurryAction = (before: RunState, after: RunState): Record<string, Json> => {
    const presses = after.flipHistory.slice(before.flipHistory.length);
    const last = presses[presses.length - 1];
    const held = presses.length % 2 === 1 && last !== undefined && (after.board?.flippedTileIds ?? []).includes(last);
    return held ? { do: 'studyFlurry', presses, held: true } : { do: 'studyFlurry', presses };
};

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type State = Record<string, Json>;
export type Action = Record<string, Json>;

export const IGNORED_KEYS = new Set(['gameplayEventJournal', 'gameplayCommandJournal']);

export const strip = (run: RunState): State => {
    const out: State = {};
    for (const [key, value] of Object.entries(JSON.parse(JSON.stringify(run)) as State)) {
        if (!IGNORED_KEYS.has(key)) out[key] = value;
    }
    return out;
};

const flipped = (run: RunState): string[] => run.board?.flippedTileIds ?? [];

/** The soak's action strings carry no target: read it off the states before and after. */
export const soakAction = (label: string, before: RunState, after: RunState): Action => {
    const [head, ...rest] = label.split(':');
    switch (head) {
        case 'study':
            // The soak's study may grab pairs in the Flurry first (`studyWithFlurry`): only a plain study is a plain action.
            return JSON.stringify(before.board) === JSON.stringify(after.board) && before.flipHistory.length === after.flipHistory.length ? { do: 'study' } : studyFlurryAction(before, after);
        case 'resolve':
        case 'descend':
        case 'shuffle':
            return { do: head };
        case 'flip': {
            const added = flipped(after).filter((id) => !flipped(before).includes(id));
            // A flip that resolves at once (a three's third, a match turned at once) leaves no card face up: the history names it.
            const turned = after.flipHistory.length === before.flipHistory.length + 1 ? after.flipHistory[before.flipHistory.length] : undefined;
            if (added.length === 1) return { do: 'flip', tileId: added[0]! };
            if (turned) return { do: 'flip', tileId: turned };
            // A flip the rules refused (the soak names no card) left the run as it was: md-core is asked to flip no
            // card, and must leave the run as it was too.
            return JSON.stringify(after) === JSON.stringify(before) ? { do: 'flip', tileId: '' } : { do: 'raw', label };
        }
        case 'bomb':
            return flipped(before).length === 1 ? { do: 'bomb', tileId: flipped(before)[0]! } : { do: 'raw', label };
        case 'peek': {
            const added = after.peekRevealedTileIds.filter((id) => !before.peekRevealedTileIds.includes(id));
            return added.length > 0 ? { do: 'peek', tileId: added[0]! } : { do: 'raw', label };
        }
        case 'travel': {
            // The soak names no door: the one walked through is the first that leads where the run now heads.
            const next = (after as { nextRealm?: { realmId: string; severity: string } }).nextRealm;
            const doors = ((before as { realmDoors?: { realmId: string; severity: string }[] }).realmDoors ?? []);
            const door = next ? doors.findIndex((_, index) => JSON.stringify(chooseRealmDoor(before, index).nextRealm) === JSON.stringify(next)) : -1;
            return door >= 0 ? { do: 'travel', door } : { do: 'raw', label };
        }
        case 'buy':
            return { do: 'buy', id: rest.join(':') };
        case 'zone-flip': {
            // The Zone's flip names no card: it is the first card the flip history gained (the last one resolves the Zone,
            // whose replay turns the cards again after it).
            const tileId = after.flipHistory[before.flipHistory.length];
            if (tileId) return { do: 'zoneFlip', tileId };
            // A zone flip the rules refused (the soak's pick, no card named) left the run as it was, as one of no card must.
            return JSON.stringify(after) === JSON.stringify(before) ? { do: 'zoneFlip', tileId: '' } : { do: 'raw', label };
        }
        case 'carve': {
            // The soak's carve names no direction: it is the one the run carries after it (none when the carve was refused).
            const direction = (after as { carveDirection?: string }).carveDirection;
            if (direction && JSON.stringify(after) !== JSON.stringify(before)) return { do: 'carve', direction };
            return JSON.stringify(after) === JSON.stringify(before) ? { do: 'carve', direction: '' } : { do: 'raw', label };
        }
        case 'zone-resolve':
            return { do: 'zoneResolve' };
        default:
            return { do: 'raw', label };
    }
};

/**
 * The createNewRun options `soakRun` passes this player (`run-soak.ts`), so md-core can create the run itself: the Wild
 * player starts a Wild run; the banning player its own legal ban list; the kitted player a kit of its seed.
 * `comboCashIn` is no creation option: the soak sets it over the created run for a player who cashes in.
 */
export const soakCreateOptions = (player: keyof typeof SOAK_PLAYERS, seed: number): Record<string, Json> => {
    const self = SOAK_PLAYERS[player];
    const bans = self.bans ? soakRelicBans(seed, self.bans) : [];
    const kit = self.kit === 'random' ? soakStartingKit(seed) : self.kit ?? null;
    return {
        runSeed: seed,
        waitOnMiss: self.waitOnMiss === true,
        runsFinished: seed % 12,
        depth: 0,
        ...(self.wild ? { wild: true } : {}),
        ...(bans.length > 0 ? { relicBans: bans } : {}),
        ...(kit ? { startingKit: kit } : {}),
        ...(self.cashInPot != null ? { comboCashIn: true } : {})
    };
};
