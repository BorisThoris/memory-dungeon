/** What the live parity tools share: reading arguments, and comparing what the two cores answer. */
import type { Json } from './soak-actions';

export const arg = (name: string, fallback: string): string =>
    process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

/** `3-7` as the numbers 3 to 7. */
export const range = (spec: string): number[] => {
    const [from, to] = spec.split('-').map(Number);
    return Array.from({ length: (to ?? from!) - from! + 1 }, (_, index) => from! + index);
};

/** The first path where two JSON values differ, or null (objects by key, regardless of order). */
export const firstDifference = (a: Json | undefined, b: Json | undefined, path: string): string | null => {
    if (a === b) return null;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) {
        return `${path}: rust ${JSON.stringify(a)?.slice(0, 80)} ts ${JSON.stringify(b)?.slice(0, 80)}`;
    }
    if (Array.isArray(a) && Array.isArray(b)) {
        if (a.length !== b.length) return `${path}: length rust ${a.length} ts ${b.length}`;
        for (let i = 0; i < a.length; i++) {
            const found = firstDifference(a[i], b[i], `${path}[${i}]`);
            if (found) return found;
        }
        return null;
    }
    const x = a as Record<string, Json>;
    const y = b as Record<string, Json>;
    for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
        if (!(key in x)) return `${path}.${key}: only in ts`;
        if (!(key in y)) return `${path}.${key}: only in rust`;
        const found = firstDifference(x[key], y[key], `${path}.${key}`);
        if (found) return found;
    }
    return null;
};

/** A difference's path without its indexes, to count differences of one kind together. */
export const field = (path: string): string => path.split(':')[0]!.replace(/\[\d+\]/g, '[]');
