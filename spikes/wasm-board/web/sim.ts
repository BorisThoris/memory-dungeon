/**
 * The spike's board simulation, in TypeScript. `rust/src/sim.rs` is the same code line for line; the
 * harness checks that both reach the same integer checksum after the same frames, which is the
 * determinism property the real rules need (share keys, dailies, leaderboards).
 *
 * 1024 pairs on a 64 x 32 grid, suits dealt in 8 x 8 clumps like the game's clumped deal. Fixed step:
 * one call to `step()` is one 60 Hz tick whatever the real frame rate, so every implementation does
 * the same work per frame.
 */
export const COLS = 64, ROWS = 32, N = COLS * ROWS, PAIRS = N / 2, BACK_FACE = PAIRS;
export const CARD_FLOATS = 8, PARTICLE_FLOATS = 4, MAX_PARTICLES = 16384;
const TURN_EVERY = 12, FLIP_FRAMES = 10, SHOW_FRAMES = 12, POP_FRAMES = 36;
const HIDDEN = 0, UP = 1, POPPING = 2, GONE = 3;

export const mulberry32 = (seed: number) => {
    let t = seed >>> 0;
    return (): number => {
        t = (t + 0x6d2b79f5) >>> 0;
        let x = t;
        x = Math.imul(x ^ (x >>> 15), x | 1);
        x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
};

export class BoardSim {
    readonly face = new Int32Array(N);
    readonly suit = new Int32Array(N);
    readonly partner = new Int32Array(N);
    readonly state = new Int32Array(N);
    readonly flip = new Float32Array(N); // 0 face down .. 1 face up
    readonly target = new Int32Array(N);
    readonly popT = new Int32Array(N);
    readonly cards = new Float32Array(N * CARD_FLOATS);
    readonly particles = new Float32Array(MAX_PARTICLES * PARTICLE_FLOATS);
    readonly vel = new Float32Array(MAX_PARTICLES * 2);
    particleCount = 0;
    phase = 0; // 0 idle, 1 flips (misses), 2 cascades (matches, combo, Fever)
    frame = 0; combo = 0; pops = 0; turns = 0;
    private open: number[] = []; private openAt = -1;
    private rng: () => number;
    private queue = new Int32Array(N);
    private seen = new Uint8Array(N);

    constructor(seed: number, readonly cellW: number, readonly cellH: number) {
        this.rng = mulberry32(seed);
        const bySuit: number[][] = [[], [], [], []];
        for (let i = 0; i < N; i += 1) {
            const s = ((Math.floor((i % COLS) / 8) + Math.floor(Math.floor(i / COLS) / 8)) % 4);
            this.suit[i] = s; bySuit[s]!.push(i);
        }
        let nextFace = 0;
        for (const cells of bySuit) {
            for (let i = cells.length - 1; i > 0; i -= 1) {
                const j = Math.floor(this.rng() * (i + 1));
                const tmp = cells[i]!; cells[i] = cells[j]!; cells[j] = tmp;
            }
            for (let k = 0; k + 1 < cells.length; k += 2) {
                const a = cells[k]!, b = cells[k + 1]!;
                this.face[a] = nextFace; this.face[b] = nextFace; nextFace += 1;
                this.partner[a] = b; this.partner[b] = a;
            }
        }
    }

    private randomHidden(): number {
        let i = Math.floor(this.rng() * N);
        for (let n = 0; n < N; n += 1, i = (i + 1) % N) if (this.state[i] === HIDDEN && this.target[i] === 0) return i;
        return -1;
    }

    private pop(i: number): void {
        if (this.state[i] === POPPING || this.state[i] === GONE) return;
        this.state[i] = POPPING; this.popT[i] = 0; this.target[i] = 1; this.pops += 1;
        const fever = this.combo >= 3;
        const burst = fever ? 36 : 12;
        const cx = (i % COLS + .5) * this.cellW, cy = (Math.floor(i / COLS) + .5) * this.cellH;
        for (let p = 0; p < burst && this.particleCount < MAX_PARTICLES; p += 1) {
            const k = this.particleCount++;
            this.particles[k * 4] = cx; this.particles[k * 4 + 1] = cy;
            this.particles[k * 4 + 2] = fever ? 5 : 3; this.particles[k * 4 + 3] = 1;
            this.vel[k * 2] = (this.rng() - .5) * 6; this.vel[k * 2 + 1] = -this.rng() * 6;
        }
    }

    /** A match pops its pair, then the same-suit face-down cards touching it, and their partners. */
    private cascade(a: number, b: number): void {
        const limit = this.combo >= 3 ? 16 : 6;
        this.seen.fill(0);
        let head = 0, tail = 0, popped = 0;
        this.queue[tail++] = a; this.queue[tail++] = b; this.seen[a] = 1; this.seen[b] = 1;
        this.pop(a); this.pop(b);
        while (head < tail && popped < limit) {
            const c = this.queue[head++]!;
            const col = c % COLS, row = Math.floor(c / COLS);
            const near = [col > 0 ? c - 1 : -1, col < COLS - 1 ? c + 1 : -1, row > 0 ? c - COLS : -1, row < ROWS - 1 ? c + COLS : -1];
            for (const n of near) {
                if (n < 0 || this.seen[n] || this.state[n] !== HIDDEN || this.suit[n] !== this.suit[a] || popped >= limit) continue;
                this.seen[n] = 1; this.queue[tail++] = n; popped += 1;
                this.pop(n); this.pop(this.partner[n]!);
            }
        }
    }

    step(): void {
        this.frame += 1;
        if (this.phase > 0 && this.open.length === 0 && this.frame % TURN_EVERY === 0) {
            const a = this.randomHidden();
            if (a >= 0) {
                let b = this.phase === 2 ? this.partner[a]! : this.randomHidden();
                if (b === this.partner[a] && this.phase === 1) b = this.randomHidden();
                if (b >= 0 && b !== a) { this.open = [a, b]; this.openAt = this.frame; this.target[a] = 1; this.target[b] = 1; this.turns += 1; }
            }
        }
        if (this.open.length === 2 && this.frame - this.openAt >= FLIP_FRAMES + SHOW_FRAMES) {
            const [a, b] = this.open as [number, number];
            if (this.partner[a] === b) { this.combo += 1; this.cascade(a, b); }
            else { this.combo = 0; this.target[a] = 0; this.target[b] = 0; }
            this.open = [];
        }
        const fever = this.combo >= 3;
        let gone = 0;
        for (let i = 0; i < N; i += 1) {
            const goal = this.target[i]!;
            let f = this.flip[i]!;
            if (goal === 1 && f < 1) f = Math.min(1, f + 1 / FLIP_FRAMES);
            if (goal === 0 && f > 0) f = Math.max(0, f - 1 / FLIP_FRAMES);
            this.flip[i] = f;
            if (this.state[i] === HIDDEN && f >= 1) this.state[i] = UP;
            if (this.state[i] === UP && f <= 0) this.state[i] = HIDDEN;
            let scale = 1, alpha = 1;
            if (this.state[i] === POPPING) {
                const pt = this.popT[i]! + 1;
                this.popT[i] = pt;
                const t = pt / POP_FRAMES;
                scale = 1 + t * .6; alpha = 1 - t;
                if (t >= 1) this.state[i] = GONE;
            }
            if (this.state[i] === GONE) { alpha = 0; gone += 1; }
            const o = i * CARD_FLOATS;
            this.cards[o] = (i % COLS + .5) * this.cellW;
            this.cards[o + 1] = (Math.floor(i / COLS) + .5) * this.cellH;
            this.cards[o + 2] = f * Math.PI;
            this.cards[o + 3] = scale;
            this.cards[o + 4] = this.face[i]!;
            this.cards[o + 5] = fever && this.state[i] !== GONE ? .5 + .5 * Math.sin(this.frame * .2 + i * .05) : 0;
            this.cards[o + 6] = alpha;
            this.cards[o + 7] = this.suit[i]!;
        }
        let live = 0;
        for (let k = 0; k < this.particleCount; k += 1) {
            const life = this.particles[k * 4 + 3]! - 1 / 45;
            if (life <= 0) continue;
            const vx = this.vel[k * 2]!, vy = this.vel[k * 2 + 1]! + .25;
            this.particles[live * 4] = this.particles[k * 4]! + vx;
            this.particles[live * 4 + 1] = this.particles[k * 4 + 1]! + vy;
            this.particles[live * 4 + 2] = this.particles[k * 4 + 2]!;
            this.particles[live * 4 + 3] = life;
            this.vel[live * 2] = vx; this.vel[live * 2 + 1] = vy;
            live += 1;
        }
        this.particleCount = live;
        // A cleared board is dealt again (same faces), so a long measurement never runs out of cards.
        if (gone === N) { this.state.fill(HIDDEN); this.flip.fill(0); this.target.fill(0); this.popT.fill(0); this.combo = 0; }
    }

    /** Integer state only: equal across TS and Rust iff the rules ran the same. */
    checksum(): number {
        let h = 2166136261;
        for (let i = 0; i < N; i += 1) {
            h = Math.imul(h ^ this.state[i]!, 16777619) >>> 0;
            h = Math.imul(h ^ this.face[i]!, 16777619) >>> 0;
        }
        h = Math.imul(h ^ this.pops, 16777619) >>> 0;
        h = Math.imul(h ^ this.turns, 16777619) >>> 0;
        return Math.imul(h ^ this.combo, 16777619) >>> 0;
    }
}
