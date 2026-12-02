import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { finishable, room } from '../../shared/test-hall-kit';
import { dealMatchRule, dealOpposites } from '../../shared/match-rule-rules';
import { playerVisibleTile } from '../../shared/player-visible-board';

/** Match rules's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'match-rule-opposites',
        title: 'Opposites: one picture, two elements',
        mechanic: 'From rules 94 one plain floor of every act changes what makes a pair. On Opposites every pair is one picture in two opposite elements: one card of each pair shows ember for tide, moss for bone, back and face; each is still its true element to every rule.',
        graphMechanicIds: ['board.match_rule'],
        tryThis: 'Every pair here has one card in its opposite colour: match a pair, and its two cards show two elements.',
        build: () => {
            const base = room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], { level: 4, misses: 4 });
            return { ...base, board: dealOpposites(base.board!, base.runSeed) };
        },
        script: [
            {
                step: { do: 'match', pairKey: 'a' },
                says: 'a pair of one picture in two elements matches, and every pair shows one card in its opposite',
                expect: (r) => {
                    const shown = r.board!.tiles.filter((t) => t.shownSuit != null);
                    const pairs = new Set(r.board!.tiles.map((t) => t.pairKey)).size;
                    const a = r.board!.tiles.filter((t) => t.pairKey === 'a').map((t) => playerVisibleTile(t).suit);
                    return r.board!.matchRule === 'opposites' && shown.length === pairs && a[0] !== a[1] && r.board!.tiles.filter((t) => t.pairKey === 'a').every((t) => t.state !== 'hidden') && finishable(r) === null
                        ? null
                        : `rule ${String(r.board!.matchRule)}, shown ${shown.length} of ${pairs}, a shows ${a.join('/')}`;
                }
            }
        ]
    },
    {
        id: 'match-rule-element-pairs',
        title: 'Element pairs: any two of one colour',
        mechanic: 'From rules 95 a floor’s match rule may be Element pairs: any two plain cards of one element are a pair, whatever the picture, and the backs keep their element hidden. The two cards left behind become one pair, so every pair stays whole.',
        graphMechanicIds: ['board.match_rule'],
        tryThis: 'Turn the ember cards of pairs a and e together: two pictures, one element, one pair. Their partners are a pair now too.',
        build: () => {
            const base = room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], { level: 9, misses: 4 });
            return { ...base, board: dealMatchRule(base.board!, 'element_pairs', base.runSeed) };
        },
        script: [
            {
                step: { do: 'turn', a: 'a-1', b: 'e-1' },
                says: 'two pictures of one element are a pair: no miss, and the cards left behind pair with each other',
                expect: (r, b) => {
                    const turned = r.board!.tiles.filter((t) => t.id === 'a-1' || t.id === 'e-1');
                    const left = r.board!.tiles.filter((t) => t.id === 'a-2' || t.id === 'e-2');
                    return r.stats.mismatches === b.stats.mismatches && turned.every((t) => t.state !== 'hidden') && left.length === 2 && left[0]!.pairKey === left[1]!.pairKey && finishable(r) === null
                        ? null
                        : `misses ${b.stats.mismatches} -> ${r.stats.mismatches}, turned ${turned.map((t) => t.state).join('/')}, left ${left.map((t) => t.pairKey).join('/')}`;
                }
            }
        ]
    },
    {
        id: 'match-rule-triples',
        title: 'Triples: the third claims the three',
        mechanic: 'From rules 96 a floor’s match rule may be Triples: three plain pairs are dealt as two threes, each card of a three wearing three pips on its back. Two of a three wait face up and the turn goes on: the third claims all three as one match; any other card is a miss and all three turn back.',
        graphMechanicIds: ['board.match_rule'],
        tryThis: 'Find the cards with three pips. Turn two of one picture: they stay up. Turn a wrong card and all three go down, a miss; turn the third and the three is claimed.',
        build: () => {
            const base = room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], { level: 9, misses: 4 });
            return { ...base, board: dealMatchRule(base.board!, 'triples', base.runSeed) };
        },
        script: [
            {
                step: { do: 'three', miss: true },
                says: 'two of a three wait for the third; a wrong third is one miss, and all three turn back',
                expect: (r, b) => {
                    const key = r.board!.tripleKeys?.[0];
                    const three = r.board!.tiles.filter((t) => t.pairKey === key);
                    return r.board!.matchRule === 'triples' && r.stats.mismatches === b.stats.mismatches + 1 && three.length === 3 && three.every((t) => t.state === 'hidden' && t.three) && finishable(r) === null
                        ? null
                        : `rule ${String(r.board!.matchRule)}, misses ${b.stats.mismatches} -> ${r.stats.mismatches}, three ${three.map((t) => t.state).join('/')}`;
                }
            },
            {
                step: { do: 'three' },
                says: 'the third card claims all three as one match, with no miss',
                expect: (r, b) => {
                    const key = r.board!.tripleKeys?.[0];
                    const three = r.board!.tiles.filter((t) => t.pairKey === key);
                    return r.stats.mismatches === b.stats.mismatches && three.every((t) => t.state !== 'hidden') && r.board!.matchedPairs >= b.board!.matchedPairs + 1 && (r.triplesClaimedThisFloor ?? 0) === 1 && finishable(r) === null
                        ? null
                        : `misses ${b.stats.mismatches} -> ${r.stats.mismatches}, three ${three.map((t) => t.state).join('/')}, sets ${b.board!.matchedPairs} -> ${r.board!.matchedPairs}`;
                }
            }
        ]
    },
    {
        id: 'match-rule-sequences',
        title: 'Sequences: one, two, three in order',
        mechanic: 'From rules 97 a floor past the Gate may take Sequences: Triples whose cards wear one, two or three pips on their backs, their place in the three. Only a one then a two wait face up for the three; two of a three turned out of order are a miss at once, and the three claims all three.',
        graphMechanicIds: ['board.match_rule'],
        tryThis: 'Find the cards with pips. Turn a two before its one: both go down, a miss. Turn the one, then the two, then the three of one picture: the three is claimed.',
        build: () => {
            const base = room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b'], { level: 14, misses: 4 });
            return { ...base, board: dealMatchRule(base.board!, 'sequences', base.runSeed) };
        },
        script: [
            {
                step: { do: 'three-out-of-order' },
                says: 'a two turned before its one waits for nothing: a miss at once, and both go back down',
                expect: (r, b) => {
                    const key = r.board!.tripleKeys?.[0];
                    const three = r.board!.tiles.filter((t) => t.pairKey === key);
                    const places = three.map((t) => t.seq).sort().join('');
                    return r.board!.matchRule === 'sequences' && places === '123' && r.stats.mismatches === b.stats.mismatches + 1 && three.every((t) => t.state === 'hidden') && finishable(r) === null
                        ? null
                        : `rule ${String(r.board!.matchRule)}, places ${places}, misses ${b.stats.mismatches} -> ${r.stats.mismatches}, three ${three.map((t) => t.state).join('/')}`;
                }
            },
            {
                step: { do: 'three' },
                says: 'one, two, three of one picture claim all three as one match, with no miss',
                expect: (r, b) => {
                    const key = r.board!.tripleKeys?.[0];
                    const three = r.board!.tiles.filter((t) => t.pairKey === key);
                    return r.stats.mismatches === b.stats.mismatches && three.every((t) => t.state !== 'hidden') && r.board!.matchedPairs === b.board!.matchedPairs + 1 && (r.triplesClaimedThisFloor ?? 0) === 1 && finishable(r) === null
                        ? null
                        : `misses ${b.stats.mismatches} -> ${r.stats.mismatches}, three ${three.map((t) => t.state).join('/')}, sets ${b.board!.matchedPairs} -> ${r.board!.matchedPairs}`;
                }
            }
        ]
    }
];
