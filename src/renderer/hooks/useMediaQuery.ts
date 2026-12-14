import { useEffect, useState } from 'react';

const readMatch = (query: string): boolean => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return false;
    }
    try {
        return window.matchMedia(query).matches;
    } catch {
        return false;
    }
};

/** Whether a CSS media query matches now, kept in step as the window changes. */
export const useMediaQuery = (query: string): boolean => {
    const [matches, setMatches] = useState(() => readMatch(query));
    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
            return;
        }
        const list = window.matchMedia(query);
        const update = (): void => setMatches(list.matches);
        update();
        list.addEventListener('change', update);
        return () => list.removeEventListener('change', update);
    }, [query]);
    return matches;
};
