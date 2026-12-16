import { COMPONENT_PROSE } from '../copy/componentProse';
import { tr } from '../../shared/i18n';
import type { CSSProperties } from 'react';
import type { RunState } from '../../shared/contracts';
import { essenceOf } from '../../shared/elemental-loot-rules';
import { TILE_SUITS, getTileSuit } from '../../shared/tile-suit-rules';
import { ELEMENT_NAMES } from '../../shared/element-alchemy-rules';
import { REALMS, REALM_SEVERITIES, realmIntervalFor } from '../../shared/realm-rules';
import { ARENA_ACTION } from '../copy/elementClarity';
import { FLOOR_JOURNEY_REWARDS_LABEL, realmCarryoverLines } from '../copy/realmCopy';
import styles from './FloorJourney.module.css';
import { ElementRune } from '../ui/inkGlyphs';

/** Keep the earned rewards and next destination readable for the whole intermission. */
export function FloorJourney({ run, phase }: { run: RunState; phase: 'camp' | 'forge' | 'route' }) {
    const result = run.lastLevelResult;
    if (!result) return null;
    const carry = realmCarryoverLines(result, run.realmAttunement);
    return <aside className={styles.journey} aria-label={tr.s("Between floors")} data-testid="floor-journey" data-phase={phase}>
        <div className={styles.path}>
            <span>{tr.s("Floor")} {result.level} cleared</span><span aria-hidden="true">/</span>
            <strong>{phase === 'camp' ? tr.s('Rest & upgrade') : phase === 'forge' ? tr.s('Prepare your next cast') : tr.s('Next arena')}</strong>
            <span className={styles.next}>{tr.s("Floor")} {result.level + 1} ahead <span aria-hidden="true">↘</span></span>
        </div>
        <div className={styles.rewards} aria-label={FLOOR_JOURNEY_REWARDS_LABEL}>
            <strong>+{result.goldEarned ?? 0} {tr.s("gold earned")}</strong>
            {phase === 'camp' ? <span className={styles.next}>{tr.s("Floor")} {result.level + 1} ahead</span> : null}
            {TILE_SUITS.filter(suit => essenceOf(result.elementalDrops, suit) > 0).map(suit =>
                <span key={suit} style={{ '--reward-color': getTileSuit(suit).hue } as CSSProperties}>
                    <ElementRune suit={suit} /> +{essenceOf(result.elementalDrops, suit)} {ELEMENT_NAMES[suit]} essence
                </span>)}
        </div>
        {run.nextRealm ? <details className={styles.destination} data-testid="camp-next-arena">
            <summary>{tr.s("Next:")} <strong>{REALMS[run.nextRealm.realmId].title} · {REALM_SEVERITIES[run.nextRealm.severity].title}</strong></summary>
            <p>{ARENA_ACTION[run.nextRealm.realmId]}.{run.nextRealm.confluence ? tr` Also ${REALMS[run.nextRealm.confluence].title}: ${ARENA_ACTION[run.nextRealm.confluence]}.` : ''} {COMPONENT_PROSE.floorJourneyRandomlySelectedForThis}{run.nextRealm.severity === 'raging' ? tr` Weather strikes every ${realmIntervalFor(run.nextRealm.realmId, 'raging')} turns.` : ''}</p>
            {carry.length ? <ul>{carry.map(line => <li key={line}>{line}</li>)}</ul> : null}
        </details> : null}
        {carry.length && !run.nextRealm ? <details className={styles.carry}><summary>{result.realmSmoke || result.realmChill ? tr`Carried downstairs: ${[result.realmSmoke ? 'smoke' : null, result.realmChill ? 'chill' : null].filter(Boolean).join(' and ')}` : tr.s('What follows you downstairs')}</summary>
            <ul>{carry.map(line => <li key={line}>{line}</li>)}</ul>
        </details> : null}
    </aside>;
}
