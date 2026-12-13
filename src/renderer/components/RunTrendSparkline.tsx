import styles from './ProfileScreen.module.css';

/**
 * One metric across the player's recorded runs, oldest at the left: an ink line on the paper, a dot
 * for each run, the newest run's dot filled in gold. A run that did not record the metric breaks the
 * line rather than dropping it to zero. Text-equivalent: the card's `aria-label` lists the values.
 */

const WIDTH = 200;
const HEIGHT = 36;
const PAD = 3;

export interface RunTrendSparklineProps {
    readonly points: readonly (number | null)[];
    readonly ariaLabel: string;
    readonly testId?: string;
}

/** Each point's x and y in the chart's box, or null for a gap; a flat series draws at mid-height. */
export const sparklineCoordinates = (points: readonly (number | null)[]): ({ x: number; y: number } | null)[] => {
    const known = points.filter((value): value is number => value !== null);
    const low = known.length > 0 ? Math.min(...known) : 0;
    const high = known.length > 0 ? Math.max(...known) : 0;
    const span = high - low;
    const step = points.length > 1 ? (WIDTH - PAD * 2) / (points.length - 1) : 0;
    return points.map((value, index) => {
        if (value === null) {
            return null;
        }
        const x = points.length > 1 ? PAD + index * step : WIDTH / 2;
        const y = span === 0 ? HEIGHT / 2 : PAD + (1 - (value - low) / span) * (HEIGHT - PAD * 2);
        return { x, y };
    });
};

const RunTrendSparkline = ({ ariaLabel, points, testId }: RunTrendSparklineProps) => {
    const coordinates = sparklineCoordinates(points);
    // Runs of consecutive known points, each its own polyline, so a gap stays a gap.
    const segments: { x: number; y: number }[][] = [];
    let current: { x: number; y: number }[] = [];
    for (const point of coordinates) {
        if (point === null) {
            if (current.length > 0) segments.push(current);
            current = [];
            continue;
        }
        current.push(point);
    }
    if (current.length > 0) segments.push(current);
    const lastIndex = coordinates.reduce((found, point, index) => (point === null ? found : index), -1);

    return (
        <svg
            aria-label={ariaLabel}
            className={styles.trendChart}
            data-testid={testId}
            preserveAspectRatio="none"
            role="img"
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        >
            <line className={styles.trendBaseline} x1={0} x2={WIDTH} y1={HEIGHT - 0.5} y2={HEIGHT - 0.5} />
            {segments.map((segment, index) =>
                segment.length > 1 ? (
                    <polyline
                        className={styles.trendLine}
                        key={index}
                        points={segment.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')}
                    />
                ) : null
            )}
            {coordinates.map((point, index) =>
                point === null ? null : (
                    <circle
                        className={index === lastIndex ? styles.trendLatest : styles.trendDot}
                        cx={point.x}
                        cy={point.y}
                        key={index}
                        r={index === lastIndex ? 2.6 : 1.4}
                    />
                )
            )}
        </svg>
    );
};

export default RunTrendSparkline;
