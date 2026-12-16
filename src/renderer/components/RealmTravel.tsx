import { COMPONENT_PROSE } from '../copy/componentProse';
import { plural, tr } from '../../shared/i18n';
import { useEffect, useId, useRef, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import type { RealmDoor, RealmId } from '../../shared/contracts';
import { ARENA_ACTION } from '../copy/elementClarity';
import { REALMS } from '../../shared/realm-rules';
import { acquireToolbarRovingPause } from '../a11y/toolbarRoving';
import { REALM_TRAVEL_COPY } from '../copy/realmCopy';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { realmDoorArt, type RealmDoorArt } from '../assets/ui/doors/doorArt';
import { realmDoorDrift } from './realmDoorDrift';
import styles from './RealmTravel.module.css';

interface RealmTravelProps {
    doors: readonly RealmDoor[];
    summary?: ReactNode;
    reduceMotion?: boolean;
    /** The realm the floor ended in: its door is the way you came (the sway may have tipped it). */
    endedIn: RealmId | null;
    /** Floors this run has cleared in each realm, to say where the player has been. */
    floorsIn: Partial<Record<RealmId, number>>;
    /** Attunement each realm has earned with clean clears (`realm-carryover-rules.ts`). */
    attunement: Partial<Record<RealmId, number>>;
    onChoose: (index: number) => void;
    /** Before an act boss (`boss-reward-rules.ts`): what the boss gives behind each door, and the heading that says so. */
    bossReward?: (door: RealmDoor) => string;
    heading?: { title: string; subtitle: string };
    /** Low graphics quality: half the motes drifting through a painted door (`realmDoorDrift.ts`). */
    lean?: boolean;
    /** A painted emblem beside the heading (before an act boss: the boss's, `emblemArt.ts`). */
    emblem?: string | null;
}

const SIGILS: Readonly<Record<RealmId, string>> = {
    frost: '❄',
    ember: '▲',
    tide: '≈',
    storm: 'ϟ',
    grove: '♣'
};

/** How bright a painted door's light rests: an attuned realm's door burns warmer (hover lifts any door to full). */
const doorGlowRest = (attunement: number): number => Math.min(0.9, 0.55 + 0.1 * Math.max(0, attunement));

/**
 * One realm's painted doorway (`doorArt.ts`): the dark base, its light as an additive glow that breathes, and the realm's
 * material drifting through the opening (`realmDoorDrift.ts`). A confluence door shows two, split down the middle.
 */
const PaintedDoorPane = ({ art, depth, lean, realm, severity, still }: { art: RealmDoorArt; depth: number; lean: boolean; realm: RealmId; severity: RealmDoor['severity']; still: boolean }): ReactElement => (
    <span className={styles.pane} data-realm={realm} data-testid="realm-door-painting" style={{ '--door-base': `url("${art.base}")`, '--door-glow': `url("${art.glow}")` } as CSSProperties}>
        <span className={styles.glow} />
        <span className={styles.drift}>
            {realmDoorDrift({ realm, severity, depth, lean, still }).map((mote, index) => (
                <i key={index} style={{ '--x': mote.x, '--delay': `${mote.delay.toFixed(2)}s`, '--pass': `${mote.duration.toFixed(2)}s`, '--size': `${mote.size.toFixed(1)}px`, '--sway': mote.sway.toFixed(2) } as CSSProperties} />
            ))}
        </span>
    </span>
);

/**
 * The travel doors (`realm-rules.ts`), after every floor clear and the store stop when there is
 * one: three ways down, each a realm and how hard its weather blows. Shape of Dreams hands out its
 * paths this way, and it is the owner's brief: where you go next is a choice, and the place you
 * choose changes how the next floor plays.
 *
 * A dialog for everyone who is not looking: labelled, focus-trapped, the first door focused. No
 * Escape: a floor has to be somewhere, and Escape picking a door for the player would be a door
 * they did not choose.
 */
const RealmTravel = ({ attunement, doors, endedIn, floorsIn, onChoose, summary, reduceMotion = false, bossReward, heading, lean = false, emblem = null }: RealmTravelProps): ReactElement => {
    const rootRef = useRef<HTMLDivElement | null>(null);
    const firstRef = useRef<HTMLButtonElement | null>(null);
    const titleId = useId();
    const subtitleId = useId();
    useModalFocusTrap({ containerRef: rootRef, onActivate: acquireToolbarRovingPause });
    useEffect(() => {
        firstRef.current?.focus();
    }, []);
    return (
        <div
            aria-describedby={subtitleId}
            aria-labelledby={titleId}
            aria-modal="true"
            className={styles.travel}
            data-testid="realm-travel"
            data-reduce-motion={reduceMotion}
            ref={rootRef}
            role="dialog"
        >
            {summary}
            <div className={styles.head}>
                {emblem ? <img alt="" aria-hidden="true" className={styles.emblem} data-testid="realm-travel-emblem" decoding="async" draggable={false} src={emblem} /> : null}
                <h2 className={styles.title} id={titleId}>
                    {heading?.title ?? REALM_TRAVEL_COPY.title}
                </h2>
                <p className={styles.subtitle} id={subtitleId}>
                    {heading?.subtitle ?? REALM_TRAVEL_COPY.subtitle}
                </p>
            </div>
            <div className={styles.doors}>
                {doors.map((door, index) => {
                    const realm = REALMS[door.realmId];
                    const been = floorsIn[door.realmId] ?? 0;
                    const panes = (door.confluence ? [door.realmId, door.confluence] : [door.realmId]).map((paneRealm) => ({ realm: paneRealm, art: realmDoorArt(paneRealm) }));
                    const painted = panes.every((pane) => pane.art !== null);
                    return (
                        <button
                            aria-label={REALM_TRAVEL_COPY.choose(door)}
                            aria-describedby={`realm-choice-${index}`}
                            className={styles.door}
                            data-modal-initial-focus={index === 0 ? true : undefined}
                            data-realm={door.realmId}
                            data-confluence={door.confluence ? 'true' : undefined}
                            data-severity={door.severity}
                            data-testid={`realm-door-${index}`}
                            key={`${door.realmId}:${door.severity}`}
                            onClick={() => onChoose(index)}
                            ref={index === 0 ? firstRef : undefined}
                            style={{ '--realm-color': realm.color, '--door-index': index, '--second-color': REALMS[door.confluence ?? door.realmId].color } as CSSProperties}
                            type="button"
                        >
                            {painted ? (
                                <span aria-hidden="true" className={styles.arch} data-art="painted" data-confluence={door.confluence ? 'true' : undefined}
                                    style={{ '--glow-rest': doorGlowRest(attunement[door.realmId] ?? 0) } as CSSProperties}>
                                    {panes.map(({ realm: paneRealm, art }) => art ? (
                                        <PaintedDoorPane art={art} depth={attunement[paneRealm] ?? 0} key={paneRealm} lean={lean}
                                            realm={paneRealm} severity={door.severity} still={reduceMotion} />
                                    ) : null)}
                                </span>
                            ) : (
                                <span aria-hidden="true" className={styles.arch} data-confluence={door.confluence ? 'true' : undefined}>
                                    <span className={styles.sigil}>{SIGILS[door.realmId]}</span>
                                    {door.confluence ? (
                                        <span className={styles.sigil} style={{ '--realm-color': REALMS[door.confluence].color } as CSSProperties}>
                                            {SIGILS[door.confluence]}
                                        </span>
                                    ) : null}
                                </span>
                            )}
                            <span className={styles.kicker}>{REALM_TRAVEL_COPY.doorKicker(door, endedIn)}</span>
                            <span className={styles.place}>{REALM_TRAVEL_COPY.placeLine(door)}</span>
                            {REALM_TRAVEL_COPY.attunedLine(attunement[door.realmId] ?? 0) ? (
                                <span className={styles.attuned} data-testid={`realm-door-${index}-attuned`}>
                                    {REALM_TRAVEL_COPY.attunedLine(attunement[door.realmId] ?? 0)}
                                </span>
                            ) : null}
                            {REALM_TRAVEL_COPY.depthWarning(door, attunement[door.realmId] ?? 0) ? (
                                <span className={styles.attuned} data-testid={`realm-door-${index}-depth-warning`}>
                                    {REALM_TRAVEL_COPY.depthWarning(door, attunement[door.realmId] ?? 0)}
                                </span>
                            ) : null}
                            <span className={styles.sectionLabel}>{tr.s("Clear reward")}</span>
                            <span className={styles.severity} data-severity={door.severity}>
                                {REALM_TRAVEL_COPY.severityLine(door)}
                            </span>
                            {bossReward ? (
                                <>
                                    <span className={styles.sectionLabel}>{tr.s("Boss reward")}</span>
                                    <span className={styles.severity} data-severity={door.severity} data-testid={`realm-door-${index}-boss-reward`}>
                                        {bossReward(door)}
                                    </span>
                                </>
                            ) : null}
                            <span className={styles.sectionLabel}>{tr.s("Weather")}</span>
                            <span className={styles.weather}>{REALM_TRAVEL_COPY.weatherLine(door)}</span>
                            <span className={styles.rules} id={`realm-choice-${index}`}>
                                <span className={styles.sectionLabel}>{COMPONENT_PROSE.realmTravelYourMatchesChangeThe}</span>
                                <span className={styles.rule}>{ARENA_ACTION[door.realmId]}</span>
                                {door.confluence ? <span className={styles.rule}>{ARENA_ACTION[door.confluence]}</span> : null}
                                {REALM_TRAVEL_COPY.risk(door, attunement[door.realmId] ?? 0) ? <span className={styles.rule}>{REALM_TRAVEL_COPY.risk(door, attunement[door.realmId] ?? 0)}</span> : null}
                            </span>
                            <span className={styles.enter}>{tr.s("Enter")} {realm.title} <span aria-hidden="true">→</span></span>
                            {/* Always a line, so every door's Enter sits at the same height (the playtest's travel shot, 2026-11-13). */}
                            <span className={styles.been}>{been > 0 ? tr`${plural(been, { one: '{0} floor', other: '{0} floors' })} here this run` : tr.s('Not visited yet this run')}</span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
};

export default RealmTravel;
