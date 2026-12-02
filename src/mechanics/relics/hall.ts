import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room } from '../../shared/test-hall-kit';
import { AWAKENING_FROM, HEART_AWAKENS_AT, isAwake, relicScoreMultiplier } from '../../shared/snowball-relic-rules';

/** Relics's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'relic-awakens',
        title: 'A relic that grows awakens',
        mechanic: 'From rules 103 a relic that grows awakens on the clear where its own count reaches its mark: the Cinder Heart becomes the Inferno Heart at 24 Ember matches, and every Ember match counts double toward it from then on.',
        graphMechanicIds: ['inventory.relics'],
        tryThis: 'You hold the Cinder Heart and 23 Ember matches. Match the Ember pair, clear the floor, and read the clear: Awakened, the Inferno Heart.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 2, run: { relics: ['cinder_heart'], elementMatchesThisRun: { ember: HEART_AWAKENS_AT - 1 }, runRulesVersion: AWAKENING_FROM } }),
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'the Ember match reaches the mark, and the Heart waits for the clear to awaken',
                expect: (r) => (r.elementMatchesThisRun?.ember === HEART_AWAKENS_AT && !isAwake(r, 'cinder_heart') ? null : `ember ${r.elementMatchesThisRun?.ember}, awake ${isAwake(r, 'cinder_heart')}`)
            },
            {
                step: { do: 'clear' },
                says: 'the clear awakens the Inferno Heart, says so, and every Ember match now counts double: x1.72 becomes x2.44',
                expect: (r, b) =>
                    r.status === 'levelComplete' && isAwake(r, 'cinder_heart') && (r.lastLevelResult?.awakened ?? []).includes('cinder_heart') && relicScoreMultiplier(r) > relicScoreMultiplier(b) * 1.35
                        ? null
                        : `status ${r.status}, awake ${isAwake(r, 'cinder_heart')}, said ${(r.lastLevelResult?.awakened ?? []).join('/')}, build x${relicScoreMultiplier(b).toFixed(2)} -> x${relicScoreMultiplier(r).toFixed(2)}`
            }
        ]
    }
];
