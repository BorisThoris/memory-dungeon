//! Where the cards sit: a port of the TS board layout (`tileShatter.ts` constants, `responsiveBoardColumns` and
//! `boardGridWorldSize` in `tileBoardResponsiveLayout.ts`, the grid, row stagger and per-card jitter of
//! `getTileTransform` in `tileBoardTransform.ts`), projected flat into a pixel frame.

pub const TILE_SPACING: f32 = 1.24;
pub const ROW_STAGGER_X: f32 = 0.10;
pub const VIEWPORT_PADDING: f32 = 0.16;
pub const CARD_PLANE_WIDTH: f32 = 0.74;
pub const CARD_PLANE_HEIGHT: f32 = 1.08;
pub const LAYOUT_JITTER_XY: f32 = 0.028;

pub fn column_spacing(compact: bool) -> f32 {
    if compact { 0.92 } else { 0.98 }
}

/// `boardGridWorldSize`.
pub fn board_world_size(columns: u32, rows: u32, compact: bool) -> (f32, f32) {
    let stagger = if rows > 1 { ROW_STAGGER_X * if compact { 0.85 } else { 1.0 } } else { 0.0 };
    (
        (columns as f32 - 1.0) * column_spacing(compact) + CARD_PLANE_WIDTH + 2.0 * VIEWPORT_PADDING + stagger,
        (rows as f32 - 1.0) * TILE_SPACING + CARD_PLANE_HEIGHT + 2.0 * VIEWPORT_PADDING,
    )
}

/// `responsiveBoardColumns`, `above` rows being kept free over the grid: the column count with the largest uniform card scale, then the fewest empty slots.
pub fn responsive_columns(count: usize, above: u32, width: f32, height: f32, compact: bool) -> u32 {
    if count < 1 || !(width > 0.0) || !(height > 0.0) {
        return 1;
    }
    let (mut best, mut best_scale, mut best_empty) = (1u32, 0f32, count);
    for columns in 1..=count as u32 {
        let rows = count.div_ceil(columns as usize) as u32;
        let (w, h) = board_world_size(columns, rows + above, compact);
        let scale = (width / w).min(height / h);
        let empty = (columns * rows) as usize - count;
        if scale > best_scale + 1e-6 || ((scale - best_scale).abs() <= 1e-6 && empty < best_empty) {
            best = columns;
            best_scale = scale;
            best_empty = empty;
        }
    }
    best
}

/// `hashTileLayoutSeed`.
pub fn tile_layout_seed(id: &str) -> u32 {
    let mut hash: i32 = 0;
    for unit in id.encode_utf16() {
        hash = hash.wrapping_mul(31).wrapping_add(unit as i32);
    }
    let mut h = hash as u32;
    h ^= h >> 16;
    h = h.wrapping_mul(0x85eb_ca6b);
    h ^= h >> 13;
    h = h.wrapping_mul(0xc2b2_ae35);
    h ^= h >> 16;
    h >> 1
}

fn layout_norm(seed: u32, shift: u32) -> f32 {
    ((seed >> shift) % 1001) as f32 / 500.0 - 1.0
}

/// A pixel rectangle.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Rect {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

impl Rect {
    pub fn contains(&self, px: f32, py: f32) -> bool {
        px >= self.x && px <= self.x + self.w && py >= self.y && py <= self.y + self.h
    }
}

/// One card's place on screen: its centre, size and a small tilt, in pixels.
#[derive(Clone, Copy, Debug, Default)]
pub struct CardPlace {
    pub cx: f32,
    pub cy: f32,
    pub w: f32,
    pub h: f32,
    pub tilt: f32,
}

impl CardPlace {
    pub fn rect(&self) -> Rect {
        Rect { x: self.cx - self.w / 2.0, y: self.cy - self.h / 2.0, w: self.w, h: self.h }
    }
}

/// The board's grid on screen.
#[derive(Clone, Copy, Debug, Default)]
pub struct Grid {
    pub columns: u32,
    pub rows: u32,
    /// Pixels to a card unit (a card is 0.74 wide).
    pub scale: f32,
    /// The grid's middle.
    middle: (f32, f32),
    compact: bool,
}

impl Grid {
    pub fn new(count: usize, columns: u32, above: u32, frame: Rect) -> Grid {
        let compact = is_compact(frame);
        let columns = columns.max(1);
        let rows = count.div_ceil(columns as usize).max(1) as u32;
        let (ww, wh) = board_world_size(columns, rows + above, compact);
        let scale = (frame.w / ww).min(frame.h / wh);
        let middle = (frame.x + frame.w / 2.0, frame.y + frame.h / 2.0 + above as f32 * TILE_SPACING / 2.0 * scale);
        Grid { columns, rows, scale, middle, compact }
    }

    fn compact_mul(&self) -> f32 {
        if self.compact { 0.85 } else { 1.0 }
    }

    /// The middle of a cell. Fractions are allowed: column 1.5 is between the second and the third.
    pub fn at(&self, column: f32, row: f32) -> (f32, f32) {
        let mut x = (column - (self.columns as f32 - 1.0) / 2.0) * column_spacing(self.compact);
        if self.rows > 1 {
            x += if row.round() as i32 % 2 == 1 { 0.5 } else { -0.5 } * ROW_STAGGER_X * self.compact_mul();
        }
        let y = (row - (self.rows as f32 - 1.0) / 2.0) * TILE_SPACING;
        (self.middle.0 + x * self.scale, self.middle.1 + y * self.scale)
    }

    pub fn cell(&self, index: usize) -> (f32, f32) {
        self.at((index as u32 % self.columns) as f32, (index as u32 / self.columns) as f32)
    }

    pub fn column_spacing(&self) -> f32 {
        column_spacing(self.compact)
    }

    /// Where a card lies in its cell, a little off true as a hand would lay it.
    pub fn place(&self, index: usize, id: &str) -> CardPlace {
        let seed = tile_layout_seed(id);
        let (cx, cy) = self.cell(index);
        let jitter = |shift| layout_norm(seed, shift) * LAYOUT_JITTER_XY * self.compact_mul() * self.scale;
        let base_scale = 0.968 + (seed % 7) as f32 * 0.0018;
        CardPlace {
            cx: cx + jitter(11),
            cy: cy + jitter(17),
            w: CARD_PLANE_WIDTH * base_scale * self.scale,
            h: CARD_PLANE_HEIGHT * base_scale * self.scale,
            tilt: ((((seed >> 7) % 11) as f32) - 5.0) * 0.0026,
        }
    }
}

/// A frame this narrow lays its cards closer.
pub fn is_compact(frame: Rect) -> bool {
    frame.w < 560.0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sixteen_cards_on_a_landscape_frame_take_more_columns_than_rows() {
        let columns = responsive_columns(16, 0, 1280.0, 600.0, false);
        assert!(columns >= 6, "{columns}");
    }

    #[test]
    fn layout_seed_matches_the_ts_hash() {
        // `hashTileLayoutSeed('1-0-A')` in Node.
        assert_eq!(tile_layout_seed("1-0-A"), 828_179_936);
    }
}
