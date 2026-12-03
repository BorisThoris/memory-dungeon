import type { ReactNode } from 'react';

/** The encyclopedia writes emphasis as `**bold**`; where only plain text fits (a title, a summary), drop the marks. */
export const plainText = (text: string): string => text.replace(/\*\*/gu, '');

/** Renders `**bold**` runs as emphasis so the text reads as written. */
export const renderEmphasis = (text: string): ReactNode[] =>
    text.split(/(\*\*[^*]+\*\*)/gu).map((part, index) =>
        part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <strong key={`bold-${index}`}>{part.slice(2, -2)}</strong> : part
    );
