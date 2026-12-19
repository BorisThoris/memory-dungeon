//! `descent-length-rules.ts`: the shorter Descent (rules 93), where a run's floor deals as one of the sixty.

pub const DESCENT_STRIDE_FROM: f64 = 93.0;
pub const STRIDE_CONTENT_FLOORS: [f64; 40] = [
    1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 9.0, 13.0, 14.0, 16.0, 17.0, 19.0, 21.0, 23.0, 24.0, 25.0, 26.0, 28.0, 29.0, 31.0,
    33.0, 35.0, 37.0, 39.0, 40.0, 41.0, 42.0, 44.0, 45.0, 46.0, 48.0, 50.0, 51.0, 52.0, 54.0, 56.0, 57.0, 59.0, 60.0,
];
pub const CLASSIC_DESCENT_LENGTH: f64 = 60.0;
pub const STRIDE_DESCENT_LENGTH: f64 = 40.0;

fn strides(rules_version: f64) -> bool {
    rules_version >= DESCENT_STRIDE_FROM
}

pub fn descent_length_for(rules_version: f64) -> f64 {
    if strides(rules_version) { STRIDE_DESCENT_LENGTH } else { CLASSIC_DESCENT_LENGTH }
}

/// `descentFloorFor`.
pub fn descent_floor_for(level: f64, rules_version: f64) -> f64 {
    let floor = if level.is_finite() { level } else { 1.0 }.floor().max(1.0);
    if !strides(rules_version) {
        return floor;
    }
    if floor <= STRIDE_DESCENT_LENGTH {
        STRIDE_CONTENT_FLOORS[floor as usize - 1]
    } else {
        floor + (CLASSIC_DESCENT_LENGTH - STRIDE_DESCENT_LENGTH)
    }
}

/// `levelForDescentFloor`.
pub fn level_for_descent_floor(descent_floor: f64, rules_version: f64) -> f64 {
    if !strides(rules_version) {
        return descent_floor;
    }
    if descent_floor > CLASSIC_DESCENT_LENGTH {
        return descent_floor - (CLASSIC_DESCENT_LENGTH - STRIDE_DESCENT_LENGTH);
    }
    match STRIDE_CONTENT_FLOORS.iter().position(|&floor| floor >= descent_floor) {
        Some(index) => index as f64 + 1.0,
        None => STRIDE_DESCENT_LENGTH,
    }
}

/// `lastLevelForDescentFloor`.
pub fn last_level_for_descent_floor(descent_floor: f64, rules_version: f64) -> f64 {
    if !strides(rules_version) {
        return descent_floor;
    }
    if descent_floor > CLASSIC_DESCENT_LENGTH {
        return descent_floor - (CLASSIC_DESCENT_LENGTH - STRIDE_DESCENT_LENGTH);
    }
    let mut last = 1.0;
    for (index, &floor) in STRIDE_CONTENT_FLOORS.iter().enumerate() {
        if floor <= descent_floor {
            last = index as f64 + 1.0;
        }
    }
    last
}

/// `contentFloor(board)`: `board.descentFloor ?? board.level`.
pub fn content_floor(board: &crate::state::Board) -> f64 {
    board.rest.get("descentFloor").and_then(serde_json::Value::as_f64).unwrap_or(board.level)
}
