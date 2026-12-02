import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room } from '../../shared/test-hall-kit';
import { canBreakStormGlass } from '../../shared/storm-glass-rules';

/** Storm Glass Charge Inventory's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'storm-glass-dark',
        title: 'The storm glass with no realm',
        mechanic: 'Off a realm floor there is no weather to call: the storm glass stays dark, and so it does with a card face up.',
        graphMechanicIds: ['inventory.storm_glass_charge'],
        tryThis: 'No realm here: the Storm Glass will not break. Neither will it on a tide floor while a card is face up.',
        build: () => room(['a:e b:t', 'b:t a:e'], { run: { stormGlassCharges: 1 } }),
        script: [
            { step: { do: 'flip', tileId: 'a-1' }, says: 'no realm, a card up: the glass is dark', expect: (r) => (canBreakStormGlass(r) || canBreakStormGlass({ ...r, board: { ...r.board!, flippedTileIds: [] } }) ? 'the glass would break off a realm' : null) }
        ]
    }
];
