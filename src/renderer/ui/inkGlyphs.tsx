import type { ReactElement, SVGProps } from 'react';
import type { MutatorId, RealmId, TileSuit } from '../../shared/contracts';
import type { ClassicRunVowId } from '../../shared/classic-run-setup';
import type { DepthRungId } from '../../shared/depth-rules';
import {
    CODEX_GLYPH_PATHS,
    DEPTH_MARK_PATHS,
    ELEMENT_RUNE_PATHS,
    INK_GLYPH_STROKE,
    METEOR_GLYPH_PATHS,
    MUTATOR_GLYPH_PATHS,
    REALM_SIGIL_PATHS,
    VOW_GLYPH_PATHS,
    type CodexSectionId,
    type InkGlyphData
} from './inkGlyphPaths';
import styles from './inkGlyphs.module.css';

/**
 * The ink-and-paper glyphs (batch H, `inkGlyphPaths.ts`) as inline SVG in the reader's own ink
 * (`currentColor`), with the stroke set on the element so a glyph looks the same wherever it lands:
 * a chip, a tab, a painted door. Always `aria-hidden`: the words beside it carry the meaning, and no
 * `<title>` leaks into the text.
 *
 * `live` is for a glyph in a living context (an active mutator, a vow taken, the Depth in play): its
 * ink draws in once, then it breathes. Reduced motion (the media query, or a `data-reduce-motion`
 * ancestor) leaves it drawn and still.
 */
export interface InkGlyphProps {
    className?: string;
    live?: boolean;
    /** A test hook and a styling handle: `data-ink-glyph="<family>:<id>"`. */
    tag?: string;
}

type InkGlyphSvgProps = InkGlyphProps & Omit<SVGProps<SVGSVGElement>, 'children' | 'className' | 'viewBox'>;

export const InkGlyph = ({ className, data, live = false, tag, ...rest }: InkGlyphSvgProps & { data: InkGlyphData }): ReactElement => (
    <svg
        {...rest}
        aria-hidden="true"
        className={[styles.glyph, live ? styles.live : null, className].filter(Boolean).join(' ')}
        data-ink-glyph={tag}
        fill="none"
        focusable="false"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={INK_GLYPH_STROKE}
        viewBox="0 0 24 24"
    >
        {data.map((stroke, index) =>
            typeof stroke === 'string' ? (
                <path d={stroke} key={index} pathLength={1} />
            ) : (
                <path className={styles.solid} d={stroke.d} fill="currentColor" key={index} stroke="none" />
            )
        )}
    </svg>
);

export const MutatorGlyph = ({ id, ...rest }: InkGlyphSvgProps & { id: MutatorId }): ReactElement | null => {
    const data = MUTATOR_GLYPH_PATHS[id];
    return data ? <InkGlyph data={data} tag={`mutator:${id}`} {...rest} /> : null;
};

export const CodexGlyph = ({ id, ...rest }: InkGlyphSvgProps & { id: string }): ReactElement | null => {
    const data = CODEX_GLYPH_PATHS[id as CodexSectionId];
    return data ? <InkGlyph data={data} tag={`codex:${id}`} {...rest} /> : null;
};

/** The element's rune; the same paths `ElementCardBack` carves on the card (`strokeInkGlyph`). */
export const ElementRune = ({ suit, ...rest }: InkGlyphSvgProps & { suit: TileSuit }): ReactElement => (
    <InkGlyph data={ELEMENT_RUNE_PATHS[suit]} tag={`rune:${suit}`} {...rest} />
);

/** A realm's sigil in its seal ring: reusable on the travel doors and the painted doors. */
export const RealmSigil = ({ realm, ...rest }: InkGlyphSvgProps & { realm: RealmId }): ReactElement => (
    <InkGlyph data={REALM_SIGIL_PATHS[realm]} tag={`sigil:${realm}`} {...rest} />
);

export const DepthMark = ({ id, ...rest }: InkGlyphSvgProps & { id: DepthRungId }): ReactElement => (
    <InkGlyph data={DEPTH_MARK_PATHS[id]} tag={`depth:${id}`} {...rest} />
);

export const VowGlyph = ({ vow, ...rest }: InkGlyphSvgProps & { vow: ClassicRunVowId }): ReactElement => (
    <InkGlyph data={VOW_GLYPH_PATHS[vow]} tag={`vow:${vow}`} {...rest} />
);

export const MeteorGlyph = (props: InkGlyphSvgProps): ReactElement => <InkGlyph data={METEOR_GLYPH_PATHS} tag="meteor" {...props} />;
