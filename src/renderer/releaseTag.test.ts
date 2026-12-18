import { describe, expect, it } from 'vitest';
import { getReleaseTag } from './releaseTag';

describe('getReleaseTag', () => {
    it('is off unless the build asks for beta', () => {
        expect(getReleaseTag(undefined)).toBeNull();
        expect(getReleaseTag('')).toBeNull();
        expect(getReleaseTag('demo')).toBeNull();
    });

    it('reads beta in any case, with stray spaces', () => {
        expect(getReleaseTag('beta')).toBe('beta');
        expect(getReleaseTag(' BETA ')).toBe('beta');
    });
});
