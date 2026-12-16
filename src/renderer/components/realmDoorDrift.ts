import type { RealmId, RealmSeverity } from '../../shared/contracts';
import { sceneHash } from './sceneClock';

/**
 * What drifts through a painted travel door (`RealmTravel`, AGENTS rule 3: a painted room is never still): the realm's
 * own material crossing its opening, as its room carries it (`realmRoomLife.ts`). Frost's snow falls, the ember's
 * sparks rise, the tide's bubbles rise, the storm's rain drives down, the grove's spores drift down. The CSS animates
 * each mote along its realm's path; this module only decides how many there are and where each starts.
 *
 * More drifts through a door the deeper the realm's hold (its attunement) and the wilder its weather; a lean device
 * (low graphics quality) gets half; nothing drifts under reduced motion (`still`).
 */
export interface DoorMote {
    /** Across the opening, 0..1 of its width. */
    readonly x: number;
    /** Seconds before this mote starts its first pass (negative: already on its way when the door opens). */
    readonly delay: number;
    /** Seconds for one pass across the opening. */
    readonly duration: number;
    /** Diameter in px. */
    readonly size: number;
    /** Sideways wander over a pass, -1..1 of the motion's sway. */
    readonly sway: number;
}

export interface RealmDoorDriftInput {
    realm: RealmId;
    severity: RealmSeverity;
    /** The realm's attunement (`realm-carryover-rules.ts`): how deep the run's hold on it is. */
    depth: number;
    /** Low graphics quality: half the motes. */
    lean: boolean;
    /** Reduced motion: none. */
    still: boolean;
}

const BASE_MOTES = 5;
const SEVERITY_MOTES: Readonly<Record<RealmSeverity, number>> = { calm: 0, wild: 2, raging: 4 };
/** A door is a few centimetres of screen: past this the opening reads as noise, not weather. */
const MAX_MOTES = 18;
/** One pass, s: snow and spores drift, sparks and bubbles rise briskly, rain drives. */
const PASS_SECONDS: Readonly<Record<RealmId, number>> = { frost: 5.5, ember: 3.6, tide: 4.4, storm: 1.4, grove: 7 };
const REALM_SEED: Readonly<Record<RealmId, number>> = { frost: 1, ember: 2, tide: 3, storm: 4, grove: 5 };

export const realmDoorMoteCount = ({ severity, depth, lean, still }: Omit<RealmDoorDriftInput, 'realm'>): number => {
    if (still) return 0;
    const full = Math.min(MAX_MOTES, BASE_MOTES + SEVERITY_MOTES[severity] + 2 * Math.max(0, Math.floor(depth)));
    return lean ? Math.ceil(full / 2) : full;
};

export const realmDoorDrift = (input: RealmDoorDriftInput): DoorMote[] => {
    const count = realmDoorMoteCount(input);
    const seed = REALM_SEED[input.realm];
    const pass = PASS_SECONDS[input.realm];
    return Array.from({ length: count }, (_, index) => {
        const a = sceneHash(seed * 17 + index, 1);
        const b = sceneHash(seed * 17 + index, 2);
        const c = sceneHash(seed * 17 + index, 3);
        return {
            x: 0.12 + 0.76 * a,
            delay: -pass * b,
            duration: pass * (0.8 + 0.4 * c),
            size: input.realm === 'storm' ? 1.5 : 2 + 2.5 * c,
            sway: 2 * sceneHash(seed * 17 + index, 4) - 1
        };
    });
};
