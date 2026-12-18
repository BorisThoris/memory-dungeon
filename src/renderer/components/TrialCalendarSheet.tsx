import { useMemo, useState, type KeyboardEvent } from 'react';
import type { SaveData } from '../../shared/contracts';
import { buildDailyCalendar, buildWeeklyCalendar, type TrialCalendarDay } from '../../shared/trial-calendar';
import { calendarMonthLabel, calendarWeekdays, TRIAL_CALENDAR_COPY as COPY } from '../copy/trialCalendarCopy';
import OverlayModal from './OverlayModal';
import styles from './TrialCalendarSheet.module.css';

/**
 * The trials' calendar (`trial-calendar.ts`; `docs/product/COMPETITOR_REFRESH_2026-12-18.md`, gap 4), opened from the
 * Profile's daily line. Days: the daily's last sixty UTC days as Monday-first month grids, each day marked played, left
 * unfinished or felled the Warden, with its floor; the day in focus is spelled out under the grid (score, floor,
 * modifier, the place and whether it is still provisional). Weeks: the weekly trial's weeks as a list.
 *
 * The grids keep one tab stop (the day in focus) and move by the arrow keys: a day either side, a week up or down,
 * Home and End to the window's ends, across the months as one run of days. A pad sends the same arrow keys
 * (`gamepadNavigation.ts` gives a `role="grid"` first refusal, as it does a toolbar), and the edge of the window hands
 * the stick back to the sheet. An ink-and-paper sheet: no backdrop art.
 */

export type TrialCalendarTab = 'days' | 'weeks';

const STEP: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

const dayState = (day: TrialCalendarDay): 'warden' | 'played' | 'unfinished' | 'open' =>
    !day.entry ? 'open' : !day.entry.ended ? 'unfinished' : day.entry.wardenFelled ? 'warden' : 'played';

export const TrialCalendarSheet = ({
    initialTab = 'days',
    nowMs,
    onClose,
    saveData
}: {
    initialTab?: TrialCalendarTab;
    nowMs: number;
    onClose: () => void;
    saveData: Pick<SaveData, 'playerStats'>;
}) => {
    const daily = useMemo(() => buildDailyCalendar(saveData, nowMs), [saveData, nowMs]);
    const weekly = useMemo(() => buildWeeklyCalendar(saveData, nowMs), [saveData, nowMs]);
    const weekdays = useMemo(() => calendarWeekdays(), []);
    const [tab, setTab] = useState<TrialCalendarTab>(initialTab);
    const [selectedKey, setSelectedKey] = useState(daily.todayKey);
    const selectedIndex = Math.max(0, daily.days.findIndex((day) => day.dateKey === selectedKey));
    const selected = daily.days[selectedIndex] ?? daily.days.at(-1)!;
    const [gridRoot, setGridRoot] = useState<HTMLDivElement | null>(null);

    const focusDay = (index: number): void => {
        const day = daily.days[index];
        if (!day) return;
        setSelectedKey(day.dateKey);
        gridRoot?.querySelector<HTMLElement>(`[data-date="${day.dateKey}"]`)?.focus();
    };

    const onGridKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
        // From the day the key came from, not the last render's pick: two quick presses (a pad's) land before React draws.
        const fromKey = event.target instanceof HTMLElement ? event.target.dataset.date : undefined;
        const from = fromKey ? daily.days.findIndex((day) => day.dateKey === fromKey) : -1;
        if (from < 0) return;
        const step = STEP[event.key];
        const target = event.key === 'Home' ? 0 : event.key === 'End' ? daily.days.length - 1 : step === undefined ? null : from + step;
        // Off either end of the window the key is not the grid's: the pad's push walks on out of it.
        if (target === null || target < 0 || target >= daily.days.length || target === from) return;
        event.preventDefault();
        focusDay(target);
    };

    const place = COPY.place(selected.entry, selected.standing, selected.dateKey);

    return (
        <OverlayModal
            actions={[{ label: COPY.close(), onClick: onClose, variant: 'secondary' }]}
            onEscape={onClose}
            subtitle={COPY.subtitle()}
            testId="trial-calendar-sheet"
            title={COPY.title()}
            wide
        >
            <div aria-label={COPY.tabsLabel()} className={styles.tabs} role="tablist">
                {(['days', 'weeks'] as const).map((id) => (
                    <button
                        aria-selected={tab === id}
                        className={styles.tab}
                        data-selected={tab === id}
                        data-testid={`trial-calendar-tab-${id}`}
                        key={id}
                        onClick={() => setTab(id)}
                        role="tab"
                        type="button"
                    >
                        {id === 'days' ? COPY.tabDays() : COPY.tabWeeks()}
                    </button>
                ))}
            </div>

            {tab === 'days' ? (
                <div className={styles.days} data-testid="trial-calendar-days" role="tabpanel">
                    <p className={styles.line} data-testid="trial-calendar-streak">{COPY.streakLine(daily.summary, daily.playedInWindow)}</p>
                    <ul aria-hidden="true" className={styles.legend}>
                        <li><span className={styles.swatch} data-state="played" />{COPY.legendPlayed()}</li>
                        <li><span className={styles.swatch} data-state="unfinished" />{COPY.legendUnfinished()}</li>
                        <li><span className={styles.swatch} data-state="warden" />{COPY.legendWarden()}</li>
                        <li><span className={styles.swatch} data-today="true" />{COPY.legendToday()}</li>
                    </ul>
                    <div aria-label={COPY.gridLabel()} className={styles.months} onKeyDown={onGridKeyDown} ref={setGridRoot} role="group">
                        {daily.months.map((month) => (
                            <div aria-label={calendarMonthLabel(month.year, month.month)} className={styles.month} data-month={month.monthKey} key={month.monthKey} role="grid">
                                <div className={styles.monthTitle} role="presentation">{calendarMonthLabel(month.year, month.month)}</div>
                                <div className={styles.week} role="row">
                                    {weekdays.map((weekday) => (
                                        <span aria-label={weekday.long} className={styles.weekday} key={weekday.long} role="columnheader">{weekday.short}</span>
                                    ))}
                                </div>
                                {month.weeks.map((week, row) => (
                                    <div className={styles.week} key={row} role="row">
                                        {week.map((cell, column) => {
                                            if (!cell) return <span className={styles.pad} key={`pad-${column}`} role="gridcell" />;
                                            const day = cell.day;
                                            if (!day) {
                                                return (
                                                    <span aria-disabled="true" className={styles.outside} key={cell.dateKey} role="gridcell">
                                                        {cell.dayOfMonth}
                                                    </span>
                                                );
                                            }
                                            const isSelected = day.dateKey === selected.dateKey;
                                            return (
                                                <span
                                                    aria-label={COPY.dayAria(day)}
                                                    aria-selected={isSelected}
                                                    className={styles.day}
                                                    data-date={day.dateKey}
                                                    // The sheet opens on the day in focus (today), so the arrows and the d-pad work at once.
                                                    data-modal-initial-focus={isSelected ? 'true' : undefined}
                                                    data-modifier={day.modifiers.length > 0 ? 'true' : undefined}
                                                    data-state={dayState(day)}
                                                    data-testid={`trial-calendar-day-${day.dateKey}`}
                                                    data-today={day.isToday ? 'true' : undefined}
                                                    key={day.dateKey}
                                                    onClick={() => focusDay(daily.days.indexOf(day))}
                                                    role="gridcell"
                                                    tabIndex={isSelected ? 0 : -1}
                                                >
                                                    <span aria-hidden="true" className={styles.date}>{day.dayOfMonth}</span>
                                                    <span aria-hidden="true" className={styles.floor}>{day.entry?.ended ? day.entry.floor : ''}</span>
                                                </span>
                                            );
                                        })}
                                    </div>
                                ))}
                            </div>
                        ))}
                    </div>
                    <div className={styles.detail} data-state={dayState(selected)} data-testid="trial-calendar-detail">
                        <strong className={styles.detailHeading}>{COPY.dayHeading(selected)}</strong>
                        <span data-testid="trial-calendar-detail-result">{COPY.dayResult(selected)}</span>
                        <span data-testid="trial-calendar-detail-modifier">{COPY.dayModifier(selected)}</span>
                        {place ? <span data-standing={selected.standing} data-testid="trial-calendar-detail-place">{place}</span> : null}
                    </div>
                </div>
            ) : (
                <div className={styles.weeks} data-testid="trial-calendar-weeks" role="tabpanel">
                    <p className={styles.line} data-testid="trial-calendar-weeks-line">{COPY.weeksLine(weekly.summary)}</p>
                    <ol aria-label={COPY.weeksLabel()} className={styles.weekList}>
                        {weekly.weeks.map((week) => {
                            const weekPlace = COPY.place(week.entry, week.standing, week.weekKey);
                            return (
                                <li
                                    className={styles.weekRow}
                                    data-state={!week.entry ? 'open' : !week.entry.ended ? 'unfinished' : week.entry.wardenFelled ? 'warden' : 'played'}
                                    data-testid={`trial-calendar-week-${week.weekKey}`}
                                    key={week.weekKey}
                                >
                                    <span aria-hidden="true" className={styles.swatch} data-state={!week.entry ? 'open' : !week.entry.ended ? 'unfinished' : week.entry.wardenFelled ? 'warden' : 'played'} />
                                    <span className={styles.weekText}>
                                        <strong>{COPY.weekHeading(week)}</strong>
                                        <span>{COPY.weekResult(week)}</span>
                                        <em>{COPY.weekModifiers(week)}</em>
                                        {weekPlace ? <span data-standing={week.standing}>{weekPlace}</span> : null}
                                    </span>
                                </li>
                            );
                        })}
                    </ol>
                </div>
            )}
        </OverlayModal>
    );
};

export default TrialCalendarSheet;
