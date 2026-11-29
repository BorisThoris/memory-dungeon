/**
 * The stop's economy, from soak runs (ST-1 of `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`). Printed by
 * `yarn soak` for every player and by `yarn soak --ablate-store` for the store-on arm:
 *
 * - per act and per stop index, the gold held as the stop opened against the median price of the relics on its
 *   shelf (ST-2's bar: 1.0-2.0 in every act), and the shelf's relic prices;
 * - the stop at which the run came to hold four relics;
 * - where the gold came from (`SoakGoldSource`), and the combo's share (ST-2's bar: 40-60% of a careful run);
 * - the gold a run never spent, in stops' worth of its own income (ST-2's bar: about two at most).
 */
import { stopRerollPrice } from '../src/shared/stop-choice-rules';
import { SOAK_GOLD_SOURCES, type SoakGoldSource, type SoakRunReport, type SoakStopChoiceTally } from '../src/shared/run-soak';

/**
 * Every stop a real choice (rules 113, `stop-choice-rules.ts`): the share of stops where the player rerolled, sold or set
 * a relic aside, and what each cost or paid.
 */
export const formatStopChoices = (player: string, tallies: readonly SoakStopChoiceTally[], stopRecords: readonly SoakEconomyRun['stops'][number][] = []): string => {
    // What a first reroll costs against the purse the stop opened with: the price is a real but affordable choice when most
    // stops can pay it and it is a small part of the purse.
    const firstReroll = stopRecords.map((stop) => ({ gold: stop.gold, price: stopRerollPrice(0, stop.act) }));
    const purse = firstReroll.length > 0
        ? ` A first reroll is affordable at ${pct(firstReroll.filter((stop) => stop.gold >= stop.price).length, firstReroll.length)} of stops and costs a median ${fixed(100 * median(firstReroll.filter((stop) => stop.gold > 0).map((stop) => stop.price / stop.gold)), 0)}% of the purse held (the median relic: ${fixed(median(stopRecords.filter((stop) => stop.gold > 0 && stop.medianRelicPrice > 0).map((stop) => (100 * stop.medianRelicPrice) / stop.gold)), 0)}%).`
        : '';
    const sum = (key: keyof SoakStopChoiceTally): number => tallies.reduce((total, tally) => total + tally[key], 0);
    const stops = sum('stops');
    const share = (part: number): string => (stops > 0 ? `${((100 * part) / stops).toFixed(1)}%` : '-');
    return `  ${player} stop choices (rules 113): ${stops} stops, ${sum('stopsWithChoice')} with a reroll, sale or set-aside (${share(sum('stopsWithChoice'))}: rerolled ${share(sum('stopsRerolled'))}, sold ${share(sum('stopsSold'))}, set aside ${share(sum('stopsSetAside'))}); ` +
        `${sum('rerolls')} rerolls (${(sum('rerolls') / Math.max(1, stops)).toFixed(2)} a stop, ${sum('rerollGold')} gold), ` +
        `${sum('sells')} sales (${sum('sellGold')} gold back), ${sum('setAsides')} set aside (${sum('returned')} came back, ${sum('returnedBought')} bought); ` +
        `a relic that works with the build on ${sum('stopsHolding') > 0 ? ((100 * sum('worksWithOffered')) / sum('stopsHolding')).toFixed(1) : '-'}% of the shelves of stops holding a relic, ${sum('worksWithBought')} such bought.${purse}`;
};

export type SoakEconomyRun = Pick<SoakRunReport, 'floorsCleared' | 'stops' | 'fourthRelicStop' | 'goldEarned' | 'goldBySource' | 'goldAtEnd'>;

const ACT_ORDER = ['gate', 'living_dungeon', 'deep', 'abyss', 'endless'] as const;

const quantile = (values: readonly number[], q: number): number => {
    if (values.length === 0) return Number.NaN;
    const sorted = [...values].sort((a, b) => a - b);
    const at = (sorted.length - 1) * q;
    const low = Math.floor(at);
    return sorted[low]! + (sorted[Math.min(sorted.length - 1, low + 1)]! - sorted[low]!) * (at - low);
};
const median = (values: readonly number[]): number => quantile(values, 0.5);
const fixed = (value: number, digits = 1): string => (Number.isFinite(value) ? value.toFixed(digits) : '-');
const pct = (part: number, whole: number): string => (whole > 0 ? `${((100 * part) / whole).toFixed(0)}%` : '-');
const table = (header: readonly string[], rows: ReadonlyArray<readonly string[]>): string => {
    const widths = header.map((cell, column) => Math.max(cell.length, ...rows.map((row) => (row[column] ?? '').length)));
    const line = (row: readonly string[]) => row.map((cell, column) => (column === 0 ? cell.padEnd(widths[column]!) : cell.padStart(widths[column]!))).join('  ');
    return [line(header), widths.map((width) => '-'.repeat(width)).join('  '), ...rows.map(line)].join('\n');
};

type Stop = SoakEconomyRun['stops'][number];
const ratioOf = (stop: Stop): number | null => (stop.medianRelicPrice > 0 ? stop.gold / stop.medianRelicPrice : null);

const stopRow = (label: string, stops: readonly Stop[]): string[] => {
    const ratios = stops.map(ratioOf).filter((ratio): ratio is number => ratio != null);
    const prices = stops.flatMap((stop) => stop.relicPrices ?? []);
    return [
        label,
        String(stops.length),
        fixed(median(stops.map((stop) => stop.gold)), 0),
        prices.length > 0 ? `${Math.min(...prices)}-${Math.max(...prices)}` : '-',
        fixed(median(stops.map((stop) => stop.medianRelicPrice)), 0),
        fixed(quantile(ratios, 0.25), 2),
        fixed(median(ratios), 2),
        fixed(quantile(ratios, 0.75), 2),
        pct(ratios.filter((ratio) => ratio >= 1 && ratio <= 2).length, ratios.length),
        pct(ratios.filter((ratio) => ratio < 1).length, ratios.length)
    ];
};
const STOP_HEADER = ['', 'stops', 'gold', 'shelf prices', 'relic price', 'g/p p25', 'g/p med', 'g/p p75', 'in 1-2', 'under 1'];

/** The economy section for one player's runs. */
export const formatSoakEconomy = (player: string, runs: readonly SoakEconomyRun[]): string[] => {
    const out: string[] = [];
    const stops = runs.flatMap((run) => run.stops);
    out.push(`\n### ${player}: the stop's economy (ST-1), ${runs.length} runs`);
    out.push('Gold held as each stop opened against the median price of the relics on its shelf (g/p); ST-2 asks 1.0-2.0 in every act.');
    out.push(table(['act', ...STOP_HEADER.slice(1)], ACT_ORDER.map((act) => stopRow(act, stops.filter((stop) => stop.act === act))).filter((row) => row[1] !== '0')));
    const maxStops = Math.min(14, Math.max(0, ...runs.map((run) => run.stops.length)));
    out.push(
        table(
            ['stop', 'floor', ...STOP_HEADER.slice(1)],
            Array.from({ length: maxStops }, (_unused, index) => {
                const at = runs.map((run) => run.stops[index]).filter((stop): stop is Stop => stop != null);
                const [label, ...rest] = stopRow(String(index), at);
                return [label!, fixed(median(at.map((stop) => stop.floor)), 0), ...rest];
            })
        )
    );
    const fourth = runs.map((run) => run.fourthRelicStop).filter((stop): stop is number => stop != null);
    out.push(`Fourth relic held from stop index: median ${fixed(median(fourth), 0)}, p25 ${fixed(quantile(fourth, 0.25), 0)}, p75 ${fixed(quantile(fourth, 0.75), 0)} (${fourth.length}/${runs.length} runs got there).`);

    const total = runs.reduce((sum, run) => sum + run.goldEarned, 0);
    const bySource = (source: SoakGoldSource) => runs.reduce((sum, run) => sum + (run.goldBySource?.[source] ?? 0), 0);
    const combo = bySource('combo') + bySource('comboClear');
    const perRunShare = runs.filter((run) => run.goldEarned > 0).map((run) => ((run.goldBySource?.combo ?? 0) + (run.goldBySource?.comboClear ?? 0)) / run.goldEarned);
    const floors = runs.reduce((sum, run) => sum + run.floorsCleared, 0);
    out.push(
        `Gold earned: ${total} over ${floors} floors (${fixed(total / Math.max(1, floors))} a floor); ` +
            SOAK_GOLD_SOURCES.map((source) => `${source} ${bySource(source)} (${pct(bySource(source), total)})`).join(', ') +
            `. The combo's share: ${pct(combo, total)} pooled, median run ${fixed(100 * median(perRunShare), 0)}%.`
    );
    // Stops' worth: the gold left at the end over the run's own income per three floors.
    const worth = runs.filter((run) => run.floorsCleared >= 3 && run.goldEarned > 0).map((run) => run.goldAtEnd / (run.goldEarned / (run.floorsCleared / 3)));
    out.push(
        `Unspent at the end: median ${fixed(median(runs.map((run) => run.goldAtEnd)), 0)} gold, ${fixed(median(worth), 2)} stops' worth of the run's income ` +
            `(p90 ${fixed(quantile(worth, 0.9), 2)}, max ${fixed(Math.max(0, ...worth), 2)}; ${pct(worth.filter((value) => value > 2).length, worth.length)} over 2).`
    );
    return out;
};
