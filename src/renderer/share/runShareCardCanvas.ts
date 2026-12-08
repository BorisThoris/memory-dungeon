import { RUN_SHARE_CARD_HEIGHT, RUN_SHARE_CARD_WIDTH, runShareCardLabels, type RunShareCard } from './runShareCardModel';

/**
 * Draws a run card (`runShareCardModel.ts`) at exactly 1200x630, the size link previews use, in the
 * results screen's ink and paper: the Margin's ink ground, paper type, hairline rules, the realm's
 * colour as the one accent.
 *
 * Only faces `global.css` already declares, which the run's loading screen loaded at boot
 * (`preloadRunAssets.ts`, `loadDocumentFonts`): Cormorant Garamond 600 and 500 for display and Lora
 * 400, 500 and 400 italic for the rest. `document.fonts.load` for a face that is loaded resolves at
 * once and fetches nothing; it is awaited so a canvas never draws in a fallback serif.
 */

const INK = '#131111';
const INK_SOFT = '#1c1918';
const PAPER = '#f8f4f4';
const PAPER_SOFT = '#d7d3d3';
const PAPER_DIM = '#bab6b6';
const HAIRLINE = 'rgba(248, 244, 244, 0.18)';
const DEFAULT_ACCENT = '#c9a46a';

const DISPLAY = "'Cormorant Garamond', 'Palatino Linotype', Georgia, serif";
const BODY = "'Lora', 'Palatino Linotype', Georgia, serif";

export const RUN_SHARE_CARD_FONTS: readonly string[] = [
    `600 96px ${DISPLAY}`,
    `500 40px ${DISPLAY}`,
    `400 24px ${BODY}`,
    `500 24px ${BODY}`,
    `italic 400 24px ${BODY}`
];

const loadCardFonts = async (): Promise<void> => {
    if (typeof document === 'undefined' || !document.fonts) return;
    await Promise.all(RUN_SHARE_CARD_FONTS.map((spec) => document.fonts.load(spec).catch(() => [])));
};

/** Shrinks a line's size until it fits `maxWidth`, down to `minSize`, then cuts it with an ellipsis. */
const fitText = (ctx: CanvasRenderingContext2D, text: string, font: (size: number) => string, size: number, minSize: number, maxWidth: number): string => {
    let current = size;
    ctx.font = font(current);
    while (current > minSize && ctx.measureText(text).width > maxWidth) {
        current -= 2;
        ctx.font = font(current);
    }
    if (ctx.measureText(text).width <= maxWidth) return text;
    let cut = text;
    while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
    return `${cut.trimEnd()}…`;
};

const hairline = (ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, colour = HAIRLINE): void => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x1 + 0.5, y1 + 0.5);
    ctx.lineTo(x2 + 0.5, y2 + 0.5);
    ctx.stroke();
};

/** One column of the ledger: a small-caps kicker and its value beneath. */
const ledgerCell = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, label: string, value: string, accent: string, dim = false): void => {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = accent;
    ctx.font = `500 18px ${BODY}`;
    ctx.fillText(label.toUpperCase(), x, y);
    ctx.fillStyle = dim ? PAPER_DIM : PAPER;
    const shown = fitText(ctx, value, (size) => `${dim ? 'italic 400' : '500'} ${size}px ${dim ? BODY : DISPLAY}`, 40, 24, width);
    ctx.fillText(shown, x, y + 46);
};

/** Paints the card onto a 1200x630 context. Synchronous: fonts are the caller's to load first. */
export const drawRunShareCard = (ctx: CanvasRenderingContext2D, card: RunShareCard): void => {
    const W = RUN_SHARE_CARD_WIDTH;
    const H = RUN_SHARE_CARD_HEIGHT;
    const accent = card.accent ?? DEFAULT_ACCENT;
    const margin = 64;

    // Ground: the Margin's ink, lifted a little toward the middle like the results scrim.
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.5, H * 0.42, 40, W * 0.5, H * 0.42, W * 0.7);
    glow.addColorStop(0, INK_SOFT);
    glow.addColorStop(1, INK);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // A paper frame: an outer hairline and an inner one, the accent along the top.
    ctx.strokeStyle = HAIRLINE;
    ctx.lineWidth = 1;
    ctx.strokeRect(24.5, 24.5, W - 49, H - 49);
    ctx.strokeRect(32.5, 32.5, W - 65, H - 65);
    ctx.fillStyle = accent;
    ctx.fillRect(margin, 32, 120, 3);

    // Kicker: the game and the run's mode; the tags on the right.
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = PAPER_SOFT;
    ctx.font = `500 22px ${BODY}`;
    ctx.fillText(`${card.title.toUpperCase()}  ·  ${card.modeLabel}`, margin, 86);

    let tagRight = W - margin;
    ctx.font = `500 18px ${BODY}`;
    for (const tag of [...card.tags].reverse()) {
        const width = ctx.measureText(tag).width + 28;
        const x = tagRight - width;
        ctx.strokeStyle = card.testPace && tag === card.tags[0] ? accent : PAPER_SOFT;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + 0.5, 62.5, width, 32);
        ctx.fillStyle = PAPER;
        ctx.textAlign = 'center';
        ctx.fillText(tag, x + width / 2, 85);
        ctx.textAlign = 'left';
        tagRight = x - 12;
    }

    // The headline: how far, and whether the Warden fell.
    ctx.fillStyle = PAPER;
    const floorLine = fitText(ctx, card.floorLine, (size) => `600 ${size}px ${DISPLAY}`, 84, 48, W - margin * 2);
    ctx.fillText(floorLine, margin, 186);

    // The score beneath it, large in the accent.
    ctx.fillStyle = accent;
    ctx.font = `500 26px ${BODY}`;
    ctx.fillText(runShareCardLabels.score.toUpperCase(), margin, 246);
    ctx.fillStyle = PAPER;
    ctx.font = `600 72px ${DISPLAY}`;
    ctx.fillText(card.score, margin, 316);

    hairline(ctx, margin, 352, W - margin, 352);

    // The ledger: Depth, best combo, realm, relics.
    const top = 396;
    const col = (W - margin * 2) / 4;
    ledgerCell(ctx, margin, top, col - 24, runShareCardLabels.depth, String(card.depth), accent);
    ledgerCell(
        ctx,
        margin + col,
        top,
        col - 24,
        runShareCardLabels.bestCombo,
        card.comboTier ? `${card.comboTier} ×${card.bestChain}` : runShareCardLabels.noCombo,
        accent,
        card.comboTier === null
    );
    ledgerCell(ctx, margin + col * 2, top, col * 2 - 24, runShareCardLabels.realm, card.realm ?? runShareCardLabels.noRealm, accent, card.realm === null);

    // Relics on their own line across the width: names, as many as fit.
    ctx.fillStyle = accent;
    ctx.font = `500 18px ${BODY}`;
    ctx.fillText(runShareCardLabels.relics.toUpperCase(), margin, top + 92);
    ctx.fillStyle = card.relics.length > 0 ? PAPER_SOFT : PAPER_DIM;
    const relicText = card.relics.length > 0 ? card.relics.join('  ·  ') : runShareCardLabels.noRelics;
    const relicFont = (size: number): string => `${card.relics.length > 0 ? '400' : 'italic 400'} ${size}px ${BODY}`;
    ctx.fillText(fitText(ctx, relicText, relicFont, 26, 18, W - margin * 2 - 110), margin + 110, top + 92);

    hairline(ctx, margin, H - 96, W - margin, H - 96);

    // The foot: the seed key and the invitation, in the voice of the run line.
    ctx.fillStyle = card.seedKey ? PAPER : PAPER_DIM;
    ctx.fillText(fitText(ctx, card.seedLine, (size) => `italic 400 ${size}px ${BODY}`, 26, 16, W - margin * 2), margin, H - 56);
};

/** The card as a PNG blob, drawn on a fresh 1200x630 canvas (no device-pixel scaling). */
export const renderRunShareCardPng = async (card: RunShareCard): Promise<Blob> => {
    await loadCardFonts();
    const canvas = document.createElement('canvas');
    canvas.width = RUN_SHARE_CARD_WIDTH;
    canvas.height = RUN_SHARE_CARD_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is unavailable.');
    drawRunShareCard(ctx, card);
    return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The card could not be encoded.'))), 'image/png');
    });
};
