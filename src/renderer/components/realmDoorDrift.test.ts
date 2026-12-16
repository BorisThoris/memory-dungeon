import { describe, expect, it } from 'vitest';
import type { RealmId } from '../../shared/contracts';
import { realmDoorDrift, realmDoorMoteCount } from './realmDoorDrift';

const REALMS: readonly RealmId[] = ['frost', 'ember', 'tide', 'storm', 'grove'];

describe('realmDoorDrift: what drifts through a painted travel door', () => {
    for (const realm of REALMS) {
        it(`${realm}: present, more with depth, halved on lean, none when still`, () => {
            const at = (depth: number, lean = false, still = false) => realmDoorDrift({ realm, severity: 'calm', depth, lean, still });
            expect(at(0).length).toBeGreaterThan(0);
            expect(at(2).length).toBeGreaterThan(at(0).length);
            expect(at(2, true).length).toBe(Math.ceil(at(2).length / 2));
            expect(at(2, false, true)).toHaveLength(0);
            for (const mote of at(3)) {
                expect(mote.x).toBeGreaterThanOrEqual(0.1);
                expect(mote.x).toBeLessThanOrEqual(0.9);
                expect(mote.duration).toBeGreaterThan(0);
                expect(mote.delay).toBeLessThanOrEqual(0);
            }
        });
    }

    it('wilder weather brings more, and a door never fills with noise', () => {
        const count = (severity: 'calm' | 'wild' | 'raging', depth = 0) => realmDoorMoteCount({ severity, depth, lean: false, still: false });
        expect(count('wild')).toBeGreaterThan(count('calm'));
        expect(count('raging')).toBeGreaterThan(count('wild'));
        expect(count('raging', 40)).toBeLessThanOrEqual(18);
    });

    it('is the same door every time it opens', () => {
        const input = { realm: 'tide' as const, severity: 'wild' as const, depth: 1, lean: false, still: false };
        expect(realmDoorDrift(input)).toEqual(realmDoorDrift(input));
    });
});
