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

/// `responsiveBoardColumns`: the column count with the largest uniform card scale, then the fewest empty slots.
pub fn responsive_columns(count: usize, width: f32, height: f32, compact: bool) -> u32 {
    if count < 1 || !(width > 0.0) || !(height > 0.0) {
        return 1;
    }
    let (mut best, mut best_scale, mut best_empty) = (1u32, 0f32, count);
    for columns in 1..=count as u32 {
        let rows = count.div_ceil(columns as usize) as u32;
        let (w, h) = board_world_size(columns, rows, compact);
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

/// Lays out `ids.len()` cards in `frame`: the column count that fits best, centred, with the TS stagger and jitter.
pub fn layout_board(ids: &[&str], frame: Rect) -> (u32, Vec<CardPlace>) {
    let compact = frame.w < 560.0;
    let count = ids.len();
    let columns = responsive_columns(count, frame.w, frame.h, compact);
    let rows = count.div_ceil(columns as usize).max(1) as u32;
    let (ww, wh) = board_world_size(columns, rows, compact);
    let scale = (frame.w / ww).min(frame.h / wh);
    let (cx0, cy0) = (frame.x + frame.w / 2.0, frame.y + frame.h / 2.0);
    let compact_mul = if compact { 0.85 } else { 1.0 };
    let places = ids
        .iter()
        .enumerate()
        .map(|(index, id)| {
            let seed = tile_layout_seed(id);
            let column = (index as u32 % columns) as f32;
            let row = index as u32 / columns;
            let mut x = (column - (columns as f32 - 1.0) / 2.0) * column_spacing(compact);
            if rows > 1 {
                x += if row % 2 == 1 { 0.5 } else { -0.5 } * ROW_STAGGER_X * compact_mul;
            }
            let y = (row as f32 - (rows as f32 - 1.0) / 2.0) * TILE_SPACING;
            let jx = layout_norm(seed, 11) * LAYOUT_JITTER_XY * compact_mul;
            let jy = layout_norm(seed, 17) * LAYOUT_JITTER_XY * compact_mul;
            let base_scale = 0.968 + (seed % 7) as f32 * 0.0018;
            CardPlace {
                cx: cx0 + (x + jx) * scale,
                cy: cy0 + (y + jy) * scale,
                w: CARD_PLANE_WIDTH * base_scale * scale,
                h: CARD_PLANE_HEIGHT * base_scale * scale,
                tilt: ((((seed >> 7) % 11) as f32) - 5.0) * 0.0026,
            }
        })
        .collect();
    (columns, places)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sixteen_cards_on_a_landscape_frame_take_more_columns_than_rows() {
        let columns = responsive_columns(16, 1280.0, 600.0, false);
        assert!(columns >= 6, "{columns}");
    }

    #[test]
    fn layout_seed_matches_the_ts_hash() {
        // `hashTileLayoutSeed('1-0-A')` in Node.
        assert_eq!(tile_layout_seed("1-0-A"), 828_179_936);
    }
}
