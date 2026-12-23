//! Drawing and hit areas, rebuilt every frame: a screen draws in design units (CSS px), and what can be pressed is
//! listed as it is drawn, last drawn on top.

use crate::art;
use crate::text::{Face, Fonts};
use md_render::renderer::{GLYPH_SHEET, UI_ART, UI_GLYPH, UI_ROUND, UI_SOLID, UI_STROKE};
use md_render::{srgb, UiInstance};

pub type Color = [u8; 4];
/// The palette (`theme.ts`, `global.css`), as the shaders blend it.
pub fn ink() -> Color { srgb(244, 239, 230, 255) }
pub fn muted() -> Color { srgb(178, 170, 156, 255) }
pub fn faint() -> Color { srgb(128, 122, 112, 255) }
pub fn gold() -> Color { srgb(217, 166, 83, 255) }
pub fn danger() -> Color { srgb(214, 84, 70, 255) }
pub fn line() -> Color { srgb(217, 166, 83, 90) }
pub fn page() -> Color { srgb(14, 14, 16, 255) }

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Rect {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

impl Rect {
    pub fn new(x: f32, y: f32, w: f32, h: f32) -> Self {
        Rect { x, y, w, h }
    }
    pub fn right(&self) -> f32 { self.x + self.w }
    pub fn bottom(&self) -> f32 { self.y + self.h }
    pub fn cx(&self) -> f32 { self.x + self.w / 2.0 }
    pub fn cy(&self) -> f32 { self.y + self.h / 2.0 }
    pub fn inset(&self, by: f32) -> Rect {
        Rect::new(self.x + by, self.y + by, (self.w - 2.0 * by).max(0.0), (self.h - 2.0 * by).max(0.0))
    }
    pub fn contains(&self, x: f32, y: f32) -> bool {
        x >= self.x && x < self.right() && y >= self.y && y < self.bottom()
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Align { Left, Center, Right }

/// How a line of text is set.
#[derive(Clone, Copy, Debug)]
pub struct Style {
    pub face: Face,
    pub size: f32,
    pub color: Color,
    /// Extra space after each letter, in ems.
    pub spacing: f32,
}

pub fn style(face: Face, size: f32, color: Color) -> Style {
    Style { face, size, color, spacing: 0.0 }
}
impl Style {
    pub fn spaced(self, spacing: f32) -> Style { Style { spacing, ..self } }
}

/// Something that can be pressed.
#[derive(Clone, Debug)]
pub struct Hit<P> {
    pub rect: Rect,
    pub press: P,
}

/// A line of text and where it was drawn, for a screen reader.
#[derive(Clone, Debug)]
pub struct Said {
    pub text: String,
    pub rect: Rect,
}

pub struct Ui<'a, P> {
    pub out: &'a mut Vec<UiInstance>,
    pub fonts: &'a mut Fonts,
    /// The window in design units.
    pub w: f32,
    pub h: f32,
    /// Device pixels per design unit.
    pub scale: f32,
    pub hits: Vec<Hit<P>>,
    /// The pressable the keyboard or pad is on, by its place in `hits`; the pointer's place otherwise.
    pub focus: Option<usize>,
    pub pointer: Option<(f32, f32)>,
    /// Set to keep what is written in `said`.
    pub listen: bool,
    pub said: Vec<Said>,
}

impl<'a, P: Clone> Ui<'a, P> {
    pub fn new(out: &'a mut Vec<UiInstance>, fonts: &'a mut Fonts, width: f32, height: f32, scale: f32) -> Self {
        out.clear();
        fonts.begin_frame();
        Ui { out, fonts, w: width / scale, h: height / scale, scale, hits: Vec::new(), focus: None, pointer: None, listen: false, said: Vec::new() }
    }

    /// A phone held upright, or any window as narrow.
    pub fn narrow(&self) -> bool {
        self.w < 640.0
    }
    /// A phone on its side: little height for sheets and rows.
    pub fn short(&self) -> bool {
        self.h < 480.0
    }

    fn device(&self, r: Rect) -> [f32; 4] {
        [r.x * self.scale, r.y * self.scale, r.w * self.scale, r.h * self.scale]
    }

    pub fn fill(&mut self, r: Rect, color: Color) {
        self.out.push(UiInstance { rect: self.device(r), uv: [0.0; 4], color, kind: UI_SOLID });
    }

    /// A rule of one device pixel or more.
    pub fn rule(&mut self, x: f32, y: f32, w: f32, color: Color) {
        let px = self.scale.round().max(1.0);
        self.out.push(UiInstance { rect: [x * self.scale, (y * self.scale).round(), w * self.scale, px], uv: [0.0; 4], color, kind: UI_SOLID });
    }

    pub fn round(&mut self, r: Rect, radius: f32, color: Color) {
        self.out.push(UiInstance { rect: self.device(r), uv: [radius * self.scale, 0.0, r.w * self.scale, r.h * self.scale], color, kind: UI_ROUND });
    }

    pub fn stroke(&mut self, r: Rect, radius: f32, width: f32, color: Color) {
        let width = (width * self.scale).max(1.0);
        self.out.push(UiInstance { rect: self.device(r), uv: [radius * self.scale, width, r.w * self.scale, r.h * self.scale], color, kind: UI_STROKE });
    }

    pub fn icon(&mut self, r: Rect, kind: &str, id: &str, color: Color) {
        if let Some(rect) = art::icon_rect(kind, id) {
            self.out.push(UiInstance { rect: self.device(r), uv: art::uv(rect), color, kind: UI_ART });
        }
    }

    /// The menu's backdrop, covering the window, cropped as CSS `cover` does.
    pub fn backdrop(&mut self, color: Color) {
        let [x, y, w, h] = art::BACKDROP.map(|v| v as f32);
        let fit = (self.w / w).max(self.h / h);
        let (cw, ch) = (self.w / fit, self.h / fit);
        let uv = [x + (w - cw) / 2.0, y + (h - ch) / 2.0, cw, ch].map(|v| v / art::SHEET as f32);
        self.out.push(UiInstance { rect: self.device(Rect::new(0.0, 0.0, self.w, self.h)), uv, color, kind: UI_ART });
    }

    fn px(&self, size: f32) -> u32 {
        (size * self.scale).round().max(6.0) as u32
    }

    pub fn text_width(&mut self, s: Style, text: &str) -> f32 {
        let px = self.px(s.size);
        self.fonts.width(s.face, px, s.spacing * px as f32, text) / self.scale
    }

    /// One line whose baseline sits at `y`; returns its width.
    pub fn text(&mut self, x: f32, y: f32, s: Style, align: Align, text: &str) -> f32 {
        let px = self.px(s.size);
        let spacing = s.spacing * px as f32;
        let width = self.fonts.width(s.face, px, spacing, text);
        let mut pen = x * self.scale - match align { Align::Left => 0.0, Align::Center => width / 2.0, Align::Right => width };
        let base = (y * self.scale).round();
        for c in text.chars() {
            let glyph = self.fonts.glyph(s.face, c, px);
            let [gx, gy, gw, gh] = glyph.rect.map(|v| v as f32);
            if gw > 0.0 {
                self.out.push(UiInstance {
                    rect: [(pen + glyph.offset[0]).round(), base + glyph.offset[1], gw, gh],
                    uv: [gx, gy, gw, gh].map(|v| v / GLYPH_SHEET as f32),
                    color: s.color,
                    kind: UI_GLYPH,
                });
            }
            pen += glyph.advance + spacing;
        }
        let width = width / self.scale;
        let left = x - match align { Align::Left => 0.0, Align::Center => width / 2.0, Align::Right => width };
        self.say(text, Rect::new(left, y - s.size, width, s.size * 1.3));
        width
    }

    fn say(&mut self, text: &str, rect: Rect) {
        if self.listen && !text.trim().is_empty() {
            self.said.push(Said { text: text.into(), rect });
        }
    }

    /// A line set in the middle of a box, made smaller when it would not fit.
    pub fn label(&mut self, r: Rect, s: Style, text: &str) {
        let width = self.text_width(s, text);
        let s = if width > r.w { Style { size: s.size * r.w / width, ..s } } else { s };
        self.text(r.cx(), r.cy() + s.size * 0.33, s, Align::Center, text);
    }

    /// Wrapped lines from a first baseline at `y`; returns the baseline the next line would have.
    pub fn paragraph(&mut self, x: f32, y: f32, w: f32, s: Style, align: Align, text: &str) -> f32 {
        let px = self.px(s.size);
        let lines = self.fonts.wrap(s.face, px, w * self.scale, text);
        let at = match align { Align::Left => x, Align::Center => x + w / 2.0, Align::Right => x + w };
        // Heard as one text, not line by line.
        self.say(text, Rect::new(x, y - s.size, w, lines.len() as f32 * s.size * 1.5));
        let listen = std::mem::replace(&mut self.listen, false);
        let mut y = y;
        for line in &lines {
            self.text(at, y, s, align, line);
            y += s.size * 1.5;
        }
        self.listen = listen;
        y
    }

    /// Lists an area as pressable; true when it is under the pointer or the focus.
    pub fn press(&mut self, rect: Rect, press: P) -> bool {
        let lit = self.focus == Some(self.hits.len()) || self.pointer.is_some_and(|(x, y)| rect.contains(x, y));
        self.hits.push(Hit { rect, press });
        if self.focus == Some(self.hits.len() - 1) {
            self.stroke(rect.inset(-3.0), 6.0, 2.0, gold());
        }
        lit
    }

    /// The store's and the sheets' button. A disabled one is drawn and cannot be pressed.
    pub fn button(&mut self, r: Rect, text: &str, press: Option<P>) {
        let on = press.is_some();
        let lit = press.is_some_and(|p| self.press(r, p));
        let fill = if !on { srgb(28, 32, 40, 220) } else if lit { srgb(98, 74, 38, 255) } else { srgb(66, 51, 30, 255) };
        self.round(r, 4.0, fill);
        self.stroke(r, 4.0, 1.0, if on { gold() } else { srgb(110, 116, 128, 120) });
        self.label(r.inset(8.0), style(Face::Body, 15.0, if on { ink() } else { faint() }), text);
    }

    /// What is pressed at a point: the last drawn there.
    pub fn at(hits: &[Hit<P>], x: f32, y: f32) -> Option<P> {
        hits.iter().rev().find(|h| h.rect.contains(x, y)).map(|h| h.press.clone())
    }
}

/// The pressable an arrow key moves to: the nearest one on that side, with sideways distance counted double.
pub fn step_focus<P>(hits: &[Hit<P>], from: Option<usize>, dx: f32, dy: f32) -> Option<usize> {
    let Some(here) = from.and_then(|i| hits.get(i)).map(|h| h.rect) else { return (!hits.is_empty()).then_some(0) };
    let cost = |r: &Rect| {
        let (x, y) = (r.cx() - here.cx(), r.cy() - here.cy());
        let along = x * dx + y * dy;
        (along > 1.0).then(|| along + 2.0 * (x * dy).abs().max((y * dx).abs()))
    };
    let next = hits.iter().enumerate().filter_map(|(i, h)| Some((i, cost(&h.rect)?))).min_by(|a, b| a.1.total_cmp(&b.1));
    next.map(|(i, _)| i).or(from)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arrows_move_to_the_nearest_on_that_side_and_stay_at_the_edge() {
        let hit = |x, y| Hit { rect: Rect::new(x, y, 10.0, 10.0), press: () };
        let hits = [hit(0.0, 0.0), hit(100.0, 0.0), hit(0.0, 50.0), hit(100.0, 50.0)];
        assert_eq!(step_focus(&hits, None, 0.0, 1.0), Some(0));
        assert_eq!(step_focus(&hits, Some(0), 1.0, 0.0), Some(1));
        assert_eq!(step_focus(&hits, Some(1), 0.0, 1.0), Some(3));
        assert_eq!(step_focus(&hits, Some(3), 1.0, 0.0), Some(3));
    }

    #[test]
    fn the_last_drawn_area_takes_the_press() {
        let hits = [Hit { rect: Rect::new(0.0, 0.0, 10.0, 10.0), press: 1 }, Hit { rect: Rect::new(5.0, 5.0, 10.0, 10.0), press: 2 }];
        assert_eq!(Ui::at(&hits, 7.0, 7.0), Some(2));
        assert_eq!(Ui::at(&hits, 2.0, 2.0), Some(1));
        assert_eq!(Ui::<i32>::at(&hits, 40.0, 2.0), None);
    }
}
