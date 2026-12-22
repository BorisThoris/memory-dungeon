//! `scenePaint.ts`'s draw list: what a room's frame is made of, in paint order. Positions are fractions of the plate
//! (the painting, 1376 x 768 in shape), so a frame does not know the screen. `gpu.rs` paints it.

use super::ambient::Cell;
use super::RoomId;
use std::rc::Rc;

/// Every room's painting is this shape.
pub const PLATE_ASPECT: f64 = 1376.0 / 768.0;
/// Below this alpha a draw changes nothing a player can see, so it is not made.
pub const ALPHA_FLOOR: f64 = 0.004;

/// How a draw meets what is under it: paint covers (`source-over`), light adds (`lighter`) or screens.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Blend {
    Over,
    Lighter,
    Screen,
}

/// Which picture an image draw shows.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Source {
    /// A room's painting with its lights taken out.
    Base(RoomId),
    /// One family of a room's light.
    Glow(RoomId, &'static str),
    /// The same light blurred by 4 plate pixels (the overdrive).
    GlowBlurred(RoomId, &'static str),
    /// A moving part of a room: a flipbook.
    Part(RoomId, &'static str),
    /// A cell of the ambient atlas.
    Ambient(Cell),
    /// The baked coin's turn.
    Coin,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RectF {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl RectF {
    pub const FULL: RectF = RectF { x: 0.0, y: 0.0, w: 1.0, h: 1.0 };
    pub fn center(&self) -> (f64, f64) {
        (self.x + self.w / 2.0, self.y + self.h / 2.0)
    }
}

#[derive(Clone, Debug)]
pub struct ImageDraw {
    pub id: String,
    pub src: Source,
    pub alpha: f64,
    pub blend: Blend,
    pub rect: RectF,
    /// The part of the picture shown, as fractions of it.
    pub crop: RectF,
    /// Which flipbook frame, of how many.
    pub frame: (u32, u32),
    /// Radians about the box's centre.
    pub rotate: f64,
    pub scale_x: f64,
    pub scale_y: f64,
    /// Multiplies the picture's colour (its own alpha is the ceiling, as CSS `brightness` clamps).
    pub brightness: f64,
    /// How much this turns with the pointer beyond the plate: 0 for the walls, 1 for things in the room.
    pub depth: f64,
}

impl ImageDraw {
    /// A whole-plate layer.
    pub fn plate(id: impl Into<String>, src: Source, alpha: f64, blend: Blend) -> Self {
        ImageDraw {
            id: id.into(),
            src,
            alpha,
            blend,
            rect: RectF::FULL,
            crop: RectF::FULL,
            frame: (0, 1),
            rotate: 0.0,
            scale_x: 1.0,
            scale_y: 1.0,
            brightness: 1.0,
            depth: 0.0,
        }
    }
}

/// A soft ellipse of one colour whose alpha runs through three stops from the centre (0) to the rim (1); past the rim
/// the last stop holds.
#[derive(Clone, Debug)]
pub struct GlowDraw {
    pub id: String,
    pub alpha: f64,
    pub blend: Blend,
    pub cx: f64,
    pub cy: f64,
    pub rx: f64,
    pub ry: f64,
    pub color: [u8; 3],
    /// Alpha at the centre, at `mid`, and at the rim.
    pub stops: [f64; 3],
    pub mid: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct FogBank {
    pub offset_x: f64,
    pub offset_y: f64,
    pub tile_w: f64,
    pub tile_h: f64,
    pub alpha: f64,
}

/// Two banks of the fog tile sliding past each other in a band that fades at its top and bottom. Always added.
#[derive(Clone, Debug)]
pub struct FogDraw {
    pub id: String,
    pub alpha: f64,
    pub banks: [FogBank; 2],
    /// Where the band starts, is solid from and to, and ends (heights on the plate).
    pub band: [f64; 4],
}

pub type Point = [f64; 2];

#[derive(Clone, Debug)]
pub enum Strokes {
    /// One stroke through points; it covers itself once however sharply it turns.
    Path(Rc<[Point]>),
    /// Many separate strokes of one colour and width (a band of rain).
    Segments(Vec<[Point; 2]>),
}

#[derive(Clone, Debug)]
pub struct LineDraw {
    pub id: String,
    pub alpha: f64,
    pub blend: Blend,
    pub strokes: Strokes,
    pub color: [u8; 3],
    /// Fraction of the plate's height.
    pub width: f64,
}

#[derive(Clone, Debug)]
pub enum Draw {
    Image(ImageDraw),
    Glow(GlowDraw),
    Fog(FogDraw),
    Line(LineDraw),
}

impl Draw {
    pub fn id(&self) -> &str {
        match self {
            Draw::Image(d) => &d.id,
            Draw::Glow(d) => &d.id,
            Draw::Fog(d) => &d.id,
            Draw::Line(d) => &d.id,
        }
    }
    pub fn alpha(&self) -> f64 {
        match self {
            Draw::Image(d) => d.alpha,
            Draw::Glow(d) => d.alpha,
            Draw::Fog(d) => d.alpha,
            Draw::Line(d) => d.alpha,
        }
    }
    pub fn id_mut(&mut self) -> &mut String {
        match self {
            Draw::Image(d) => &mut d.id,
            Draw::Glow(d) => &mut d.id,
            Draw::Fog(d) => &mut d.id,
            Draw::Line(d) => &mut d.id,
        }
    }
    pub fn as_image(&self) -> Option<&ImageDraw> {
        if let Draw::Image(d) = self { Some(d) } else { None }
    }
}
