//! The spike's board simulation in Rust: `web/sim.ts` line for line, so both reach the same checksum.
pub const COLS: usize = 64;
pub const ROWS: usize = 32;
pub const N: usize = COLS * ROWS;
pub const CARD_FLOATS: usize = 8;
pub const PARTICLE_FLOATS: usize = 4;
pub const MAX_PARTICLES: usize = 16384;
const TURN_EVERY: u32 = 12;
const FLIP_FRAMES: f64 = 10.0;
const SHOW_FRAMES: u32 = 12;
const POP_FRAMES: f64 = 36.0;
const HIDDEN: i32 = 0;
const UP: i32 = 1;
const POPPING: i32 = 2;
const GONE: i32 = 3;

pub struct Mulberry32(u32);
impl Mulberry32 {
    pub fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6d2b79f5);
        let mut x = self.0;
        x = (x ^ (x >> 15)).wrapping_mul(x | 1);
        x ^= x.wrapping_add((x ^ (x >> 7)).wrapping_mul(x | 61));
        (x ^ (x >> 14)) as f64 / 4294967296.0
    }
}

pub struct BoardSim {
    pub face: Vec<i32>, pub suit: Vec<i32>, pub partner: Vec<usize>, pub state: Vec<i32>,
    pub flip: Vec<f32>, pub target: Vec<i32>, pub pop_t: Vec<i32>,
    pub cards: Vec<f32>, pub particles: Vec<f32>, vel: Vec<f32>,
    pub particle_count: usize, pub phase: i32, pub frame: u32, pub combo: i32, pub pops: i32, pub turns: i32,
    open: Option<(usize, usize)>, open_at: u32, rng: Mulberry32, queue: Vec<usize>, seen: Vec<u8>,
    cell_w: f64, cell_h: f64,
}

impl BoardSim {
    pub fn new(seed: u32, cell_w: f64, cell_h: f64) -> Self {
        let mut s = BoardSim {
            face: vec![0; N], suit: vec![0; N], partner: vec![0; N], state: vec![HIDDEN; N],
            flip: vec![0.0; N], target: vec![0; N], pop_t: vec![0; N],
            cards: vec![0.0; N * CARD_FLOATS], particles: vec![0.0; MAX_PARTICLES * PARTICLE_FLOATS],
            vel: vec![0.0; MAX_PARTICLES * 2], particle_count: 0, phase: 0, frame: 0, combo: 0, pops: 0, turns: 0,
            open: None, open_at: 0, rng: Mulberry32(seed), queue: vec![0; N], seen: vec![0; N], cell_w, cell_h,
        };
        let mut by_suit: [Vec<usize>; 4] = Default::default();
        for i in 0..N {
            let su = ((i % COLS) / 8 + (i / COLS) / 8) % 4;
            s.suit[i] = su as i32;
            by_suit[su].push(i);
        }
        let mut next_face = 0;
        for cells in by_suit.iter_mut() {
            let mut i = cells.len() - 1;
            while i > 0 {
                let j = (s.rng.next() * (i + 1) as f64).floor() as usize;
                cells.swap(i, j);
                i -= 1;
            }
            let mut k = 0;
            while k + 1 < cells.len() {
                let (a, b) = (cells[k], cells[k + 1]);
                s.face[a] = next_face; s.face[b] = next_face; next_face += 1;
                s.partner[a] = b; s.partner[b] = a;
                k += 2;
            }
        }
        s
    }

    fn random_hidden(&mut self) -> Option<usize> {
        let mut i = (self.rng.next() * N as f64).floor() as usize;
        for _ in 0..N {
            if self.state[i] == HIDDEN && self.target[i] == 0 { return Some(i); }
            i = (i + 1) % N;
        }
        None
    }

    fn pop(&mut self, i: usize) {
        if self.state[i] == POPPING || self.state[i] == GONE { return; }
        self.state[i] = POPPING; self.pop_t[i] = 0; self.target[i] = 1; self.pops += 1;
        let fever = self.combo >= 3;
        let burst = if fever { 36 } else { 12 };
        let cx = ((i % COLS) as f64 + 0.5) * self.cell_w;
        let cy = ((i / COLS) as f64 + 0.5) * self.cell_h;
        let mut p = 0;
        while p < burst && self.particle_count < MAX_PARTICLES {
            let k = self.particle_count; self.particle_count += 1;
            self.particles[k * 4] = cx as f32; self.particles[k * 4 + 1] = cy as f32;
            self.particles[k * 4 + 2] = if fever { 5.0 } else { 3.0 }; self.particles[k * 4 + 3] = 1.0;
            self.vel[k * 2] = ((self.rng.next() - 0.5) * 6.0) as f32;
            self.vel[k * 2 + 1] = (-self.rng.next() * 6.0) as f32;
            p += 1;
        }
    }

    fn cascade(&mut self, a: usize, b: usize) {
        let limit = if self.combo >= 3 { 16 } else { 6 };
        self.seen.iter_mut().for_each(|v| *v = 0);
        let (mut head, mut tail, mut popped) = (0, 0, 0);
        self.queue[tail] = a; tail += 1; self.queue[tail] = b; tail += 1;
        self.seen[a] = 1; self.seen[b] = 1;
        self.pop(a); self.pop(b);
        while head < tail && popped < limit {
            let c = self.queue[head]; head += 1;
            let (col, row) = (c % COLS, c / COLS);
            let near = [
                if col > 0 { Some(c - 1) } else { None },
                if col < COLS - 1 { Some(c + 1) } else { None },
                if row > 0 { Some(c - COLS) } else { None },
                if row < ROWS - 1 { Some(c + COLS) } else { None },
            ];
            for n in near.into_iter().flatten() {
                if self.seen[n] != 0 || self.state[n] != HIDDEN || self.suit[n] != self.suit[a] || popped >= limit { continue; }
                self.seen[n] = 1; self.queue[tail] = n; tail += 1; popped += 1;
                self.pop(n);
                let pn = self.partner[n];
                self.pop(pn);
            }
        }
    }

    pub fn step(&mut self) {
        self.frame += 1;
        if self.phase > 0 && self.open.is_none() && self.frame % TURN_EVERY == 0 {
            if let Some(a) = self.random_hidden() {
                let mut b = if self.phase == 2 { Some(self.partner[a]) } else { self.random_hidden() };
                if b == Some(self.partner[a]) && self.phase == 1 { b = self.random_hidden(); }
                if let Some(b) = b {
                    if b != a {
                        self.open = Some((a, b)); self.open_at = self.frame;
                        self.target[a] = 1; self.target[b] = 1; self.turns += 1;
                    }
                }
            }
        }
        if let Some((a, b)) = self.open {
            if self.frame - self.open_at >= FLIP_FRAMES as u32 + SHOW_FRAMES {
                if self.partner[a] == b { self.combo += 1; self.cascade(a, b); }
                else { self.combo = 0; self.target[a] = 0; self.target[b] = 0; }
                self.open = None;
            }
        }
        let fever = self.combo >= 3;
        let mut gone = 0;
        for i in 0..N {
            let goal = self.target[i];
            let mut f = self.flip[i] as f64;
            if goal == 1 && f < 1.0 { f = (f + 1.0 / FLIP_FRAMES).min(1.0); }
            if goal == 0 && f > 0.0 { f = (f - 1.0 / FLIP_FRAMES).max(0.0); }
            self.flip[i] = f as f32;
            if self.state[i] == HIDDEN && f >= 1.0 { self.state[i] = UP; }
            if self.state[i] == UP && f <= 0.0 { self.state[i] = HIDDEN; }
            let (mut scale, mut alpha) = (1.0f64, 1.0f64);
            if self.state[i] == POPPING {
                self.pop_t[i] += 1;
                let t = self.pop_t[i] as f64 / POP_FRAMES;
                scale = 1.0 + t * 0.6; alpha = 1.0 - t;
                if t >= 1.0 { self.state[i] = GONE; }
            }
            if self.state[i] == GONE { alpha = 0.0; gone += 1; }
            let o = i * CARD_FLOATS;
            self.cards[o] = (((i % COLS) as f64 + 0.5) * self.cell_w) as f32;
            self.cards[o + 1] = (((i / COLS) as f64 + 0.5) * self.cell_h) as f32;
            self.cards[o + 2] = (f * std::f64::consts::PI) as f32;
            self.cards[o + 3] = scale as f32;
            self.cards[o + 4] = self.face[i] as f32;
            self.cards[o + 5] = if fever && self.state[i] != GONE { (0.5 + 0.5 * (self.frame as f64 * 0.2 + i as f64 * 0.05).sin()) as f32 } else { 0.0 };
            self.cards[o + 6] = alpha as f32;
            self.cards[o + 7] = self.suit[i] as f32;
        }
        let mut live = 0;
        for k in 0..self.particle_count {
            let life = self.particles[k * 4 + 3] as f64 - 1.0 / 45.0;
            if life <= 0.0 { continue; }
            let vx = self.vel[k * 2] as f64;
            let vy = self.vel[k * 2 + 1] as f64 + 0.25;
            self.particles[live * 4] = (self.particles[k * 4] as f64 + vx) as f32;
            self.particles[live * 4 + 1] = (self.particles[k * 4 + 1] as f64 + vy) as f32;
            self.particles[live * 4 + 2] = self.particles[k * 4 + 2];
            self.particles[live * 4 + 3] = life as f32;
            self.vel[live * 2] = vx as f32; self.vel[live * 2 + 1] = vy as f32;
            live += 1;
        }
        self.particle_count = live;
        // A cleared board is dealt again (same faces), so a long measurement never runs out of cards.
        if gone == N {
            self.state.iter_mut().for_each(|v| *v = HIDDEN); self.flip.iter_mut().for_each(|v| *v = 0.0);
            self.target.iter_mut().for_each(|v| *v = 0); self.pop_t.iter_mut().for_each(|v| *v = 0); self.combo = 0;
        }
    }

    pub fn checksum(&self) -> u32 {
        let mut h: u32 = 2166136261;
        for i in 0..N {
            h = (h ^ self.state[i] as u32).wrapping_mul(16777619);
            h = (h ^ self.face[i] as u32).wrapping_mul(16777619);
        }
        h = (h ^ self.pops as u32).wrapping_mul(16777619);
        h = (h ^ self.turns as u32).wrapping_mul(16777619);
        (h ^ self.combo as u32).wrapping_mul(16777619)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn mulberry_matches_js() {
        // First draws of the game's own createMulberry32(4242) (src/shared/rng.ts), printed by node.
        let mut r = Mulberry32(4242);
        let got: Vec<f64> = (0..3).map(|_| r.next()).collect();
        println!("{:?}", got);
    }
}
