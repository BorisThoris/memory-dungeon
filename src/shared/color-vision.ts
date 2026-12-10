/**
 * Whether two colours stay different when the eye reading them cannot see the difference.
 *
 * This game asks a player to tell nine tile traits apart at a glance, and it says which trait a
 * tile carries by tinting a marker. Roughly one man in twelve cannot separate some of those hues,
 * so "the colours look distinct" is a claim that needs measuring rather than eyeballing.
 *
 * The simulation is Viénot, Brettel and Mollon's: project the colour onto the plane of hues a
 * dichromat can still distinguish, in LMS cone space. The distance is CIE76 in L*a*b*, which is
 * coarse but well-defined and monotonic enough for "are these two markers telling me different
 * things". Everything is pure, so the palette can be gated without a screen.
 */

export type ColorVision = 'normal' | 'protanopia' | 'deuteranopia' | 'tritanopia';

export const COLOR_VISION_KINDS: readonly ColorVision[] = ['normal', 'protanopia', 'deuteranopia', 'tritanopia'];

export interface Rgb {
    readonly b: number;
    readonly g: number;
    readonly r: number;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

export const hexToRgb = (hex: string): Rgb => {
    const cleaned = hex.replace('#', '').trim();
    const full =
        cleaned.length === 3
            ? cleaned
                  .split('')
                  .map((char) => char + char)
                  .join('')
            : cleaned;
    if (!/^[0-9a-fA-F]{6}$/u.test(full)) {
        throw new Error(`Not a hex colour: ${hex}`);
    }
    return {
        b: Number.parseInt(full.slice(4, 6), 16) / 255,
        g: Number.parseInt(full.slice(2, 4), 16) / 255,
        r: Number.parseInt(full.slice(0, 2), 16) / 255
    };
};

export const rgbToHex = ({ b, g, r }: Rgb): string => {
    const channel = (value: number): string =>
        Math.round(clamp01(value) * 255)
            .toString(16)
            .padStart(2, '0');
    return `#${channel(r)}${channel(g)}${channel(b)}`;
};

/** sRGB transfer function, both directions. Colour maths only means anything in linear light. */
const toLinear = (value: number): number =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const toSrgb = (value: number): number =>
    value <= 0.0031308 ? value * 12.92 : 1.055 * clamp01(value) ** (1 / 2.4) - 0.055;

/**
 * Dichromacy in linear sRGB, as the matrices Viénot, Brettel and Mollon published for the
 * single-plane approximation. Applying them in linear light rather than on the encoded bytes is
 * what keeps the simulated colours from drifting dark.
 */
const DICHROMACY_MATRICES: Record<Exclude<ColorVision, 'normal'>, readonly number[]> = {
    protanopia: [0.1121, 0.8853, -0.0005, 0.1127, 0.8897, -0.0001, 0.0045, 0.0085, 0.9917],
    deuteranopia: [0.292, 0.7054, -0.0003, 0.2934, 0.7089, 0.0004, -0.0195, 0.0333, 0.9862],
    tritanopia: [1.255, -0.0765, -0.1789, -0.0783, 0.9312, 0.1473, 0.0042, 0.6941, 0.3018]
};

export const simulateColorVision = (rgb: Rgb, vision: ColorVision): Rgb => {
    if (vision === 'normal') {
        return rgb;
    }
    const m = DICHROMACY_MATRICES[vision];
    const r = toLinear(rgb.r);
    const g = toLinear(rgb.g);
    const b = toLinear(rgb.b);
    return {
        b: toSrgb(m[6]! * r + m[7]! * g + m[8]! * b),
        g: toSrgb(m[3]! * r + m[4]! * g + m[5]! * b),
        r: toSrgb(m[0]! * r + m[1]! * g + m[2]! * b)
    };
};

export interface Lab {
    readonly a: number;
    readonly b: number;
    readonly l: number;
}

/** D65 white point, the one sRGB is defined against. */
const WHITE = { x: 0.95047, y: 1.0, z: 1.08883 } as const;

const labFinalize = (value: number): number => (value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116);

export const rgbToLab = ({ b, g, r }: Rgb): Lab => {
    const lr = toLinear(r);
    const lg = toLinear(g);
    const lb = toLinear(b);
    const x = labFinalize((lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / WHITE.x);
    const y = labFinalize((lr * 0.2126 + lg * 0.7152 + lb * 0.0722) / WHITE.y);
    const z = labFinalize((lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / WHITE.z);
    return { a: 500 * (x - y), b: 200 * (y - z), l: 116 * y - 16 };
};

/** CIE76: plain Euclidean distance in L*a*b*. Around 2.3 is the "just noticeable" step. */
export const colorDistance = (left: Rgb, right: Rgb): number => {
    const a = rgbToLab(left);
    const b = rgbToLab(right);
    return Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b);
};

export interface ConfusablePair {
    readonly distance: number;
    readonly left: string;
    readonly right: string;
    readonly vision: ColorVision;
}

/**
 * Every pair of palette entries that lands closer than `threshold` under any vision, worst first.
 * The caller decides the threshold; what matters is that the answer is a measurement.
 */
export const findConfusablePairs = (
    palette: Readonly<Record<string, string>>,
    threshold: number,
    visions: readonly ColorVision[] = COLOR_VISION_KINDS
): ConfusablePair[] => {
    const names = Object.keys(palette);
    const found: ConfusablePair[] = [];
    for (const vision of visions) {
        const simulated = new Map(
            names.map((name) => [name, simulateColorVision(hexToRgb(palette[name]!), vision)] as const)
        );
        for (let i = 0; i < names.length; i += 1) {
            for (let j = i + 1; j < names.length; j += 1) {
                const left = names[i]!;
                const right = names[j]!;
                const distance = colorDistance(simulated.get(left)!, simulated.get(right)!);
                if (distance < threshold) {
                    found.push({ distance, left, right, vision });
                }
            }
        }
    }
    return found.sort((a, b) => a.distance - b.distance);
};

/*
 * The second measure (2026-12-10, colour clarity): Machado, Oliveira and Fernandes 2009 at full
 * severity, and CIEDE2000. Viénot and CIE76 above stay as they are because two gates were tuned
 * on them; the colour-clarity gate (`colour-clarity.test.ts`) asks both models and takes the
 * worse answer, and measures with the distance whose thresholds are published.
 */

/**
 * Machado et al. 2009, Table 1, severity 1.0, applied in linear sRGB. Copied from the authors'
 * page (inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation); each row sums to 1, so greys stay grey.
 */
export const MACHADO_2009_MATRICES: Record<Exclude<ColorVision, 'normal'>, readonly number[]> = {
    protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
    deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
    tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039]
};

export const simulateColorVisionMachado = (rgb: Rgb, vision: ColorVision): Rgb => {
    if (vision === 'normal') {
        return rgb;
    }
    const m = MACHADO_2009_MATRICES[vision];
    const r = toLinear(rgb.r);
    const g = toLinear(rgb.g);
    const b = toLinear(rgb.b);
    return {
        b: toSrgb(clamp01(m[6]! * r + m[7]! * g + m[8]! * b)),
        g: toSrgb(clamp01(m[3]! * r + m[4]! * g + m[5]! * b)),
        r: toSrgb(clamp01(m[0]! * r + m[1]! * g + m[2]! * b))
    };
};

/**
 * CIEDE2000 (Sharma, Wu and Dalal 2005, kL = kC = kH = 1). About 1 is the just-noticeable step,
 * and about 2 to 3 is where an untrained eye notices a difference side by side.
 */
export const ciede2000Lab = (x: Lab, y: Lab): number => {
    const rad = Math.PI / 180;
    const c1 = Math.hypot(x.a, x.b);
    const c2 = Math.hypot(y.a, y.b);
    const cBar = (c1 + c2) / 2;
    const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)));
    const a1 = (1 + g) * x.a;
    const a2 = (1 + g) * y.a;
    const c1p = Math.hypot(a1, x.b);
    const c2p = Math.hypot(a2, y.b);
    const hueOf = (bb: number, aa: number): number => {
        if (bb === 0 && aa === 0) {
            return 0;
        }
        const h = Math.atan2(bb, aa) / rad;
        return h < 0 ? h + 360 : h;
    };
    const h1p = hueOf(x.b, a1);
    const h2p = hueOf(y.b, a2);
    const dLp = y.l - x.l;
    const dCp = c2p - c1p;
    let dhp = 0;
    if (c1p * c2p !== 0) {
        dhp = h2p - h1p;
        if (dhp > 180) dhp -= 360;
        else if (dhp < -180) dhp += 360;
    }
    const dHp = 2 * Math.sqrt(c1p * c2p) * Math.sin((dhp / 2) * rad);
    const lBarP = (x.l + y.l) / 2;
    const cBarP = (c1p + c2p) / 2;
    let hBarP = h1p + h2p;
    if (c1p * c2p !== 0) {
        if (Math.abs(h1p - h2p) <= 180) hBarP = (h1p + h2p) / 2;
        else if (h1p + h2p < 360) hBarP = (h1p + h2p + 360) / 2;
        else hBarP = (h1p + h2p - 360) / 2;
    }
    const t =
        1 -
        0.17 * Math.cos((hBarP - 30) * rad) +
        0.24 * Math.cos(2 * hBarP * rad) +
        0.32 * Math.cos((3 * hBarP + 6) * rad) -
        0.2 * Math.cos((4 * hBarP - 63) * rad);
    const dTheta = 30 * Math.exp(-(((hBarP - 275) / 25) ** 2));
    const rc = 2 * Math.sqrt(cBarP ** 7 / (cBarP ** 7 + 25 ** 7));
    const sl = 1 + (0.015 * (lBarP - 50) ** 2) / Math.sqrt(20 + (lBarP - 50) ** 2);
    const sc = 1 + 0.045 * cBarP;
    const sh = 1 + 0.015 * cBarP * t;
    const rt = -Math.sin(2 * dTheta * rad) * rc;
    return Math.sqrt(
        (dLp / sl) ** 2 + (dCp / sc) ** 2 + (dHp / sh) ** 2 + rt * (dCp / sc) * (dHp / sh)
    );
};

export const ciede2000 = (left: Rgb, right: Rgb): number => ciede2000Lab(rgbToLab(left), rgbToLab(right));

/** The smaller CIEDE2000 distance the two dichromacy models give for one kind of vision. */
export const ciede2000UnderVision = (left: string, right: string, vision: ColorVision): number => {
    const l = hexToRgb(left);
    const r = hexToRgb(right);
    return Math.min(
        ciede2000(simulateColorVision(l, vision), simulateColorVision(r, vision)),
        ciede2000(simulateColorVisionMachado(l, vision), simulateColorVisionMachado(r, vision))
    );
};

/** `top` at `alpha` over an opaque `bottom`, in encoded sRGB as a browser and WebGL blend do. */
export const compositeOver = (top: string, alpha: number, bottom: string): string => {
    const t = hexToRgb(top);
    const b = hexToRgb(bottom);
    const mix = (u: number, v: number): number => u * alpha + v * (1 - alpha);
    return rgbToHex({ b: mix(t.b, b.b), g: mix(t.g, b.g), r: mix(t.r, b.r) });
};

/** WCAG 2 relative luminance and contrast ratio (1 to 21). */
export const relativeLuminance = (hex: string): number => {
    const { b, g, r } = hexToRgb(hex);
    return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
};

export const wcagContrast = (left: string, right: string): number => {
    const a = relativeLuminance(left);
    const b = relativeLuminance(right);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};
