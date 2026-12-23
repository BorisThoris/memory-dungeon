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
    /// The top and bottom of the page it scrolls in. What has scrolled past them is still listed, so the arrow keys can
    /// reach it, but cannot be clicked.
    pub view: Option<(f32, f32)>,
    /// A sheet's own ground: it stops presses, and the arrow keys pass it by.
    pub ground: bool,
}

impl<P> Hit<P> {
    pub fn new(rect: Rect, press: P) -> Self {
        Hit { rect, press, view: None, ground: false }
    }
    pub fn on(&self, x: f32, y: f32) -> bool {
        self.rect.contains(x, y) && self.view.map_or(true, |(top, bottom)| y >= top && y < bottom)
    }
    fn shown(&self) -> bool {
        self.view.map_or(true, |(top, bottom)| self.rect.bottom() > top && self.rect.y < bottom)
    }
    /// How far its page must scroll for all of it to be seen, with a little air.
    pub fn scroll_to_show(&self) -> f32 {
        const AIR: f32 = 14.0;
        let Some((top, bottom)) = self.view else { return 0.0 };
        if self.rect.y < top + AIR || self.rect.h > bottom - top { self.rect.y - top - AIR } else { (self.rect.bottom() - bottom + AIR).max(0.0) }
    }
}

/// A line of text and where it was drawn, for a screen reader.
#[derive(Clone, Debug)]
pub struct Said {
    pub text: String,
    pub rect: Rect,
    /// As its `Hit`'s: the page it scrolls in.
    pub view: Option<(f32, f32)>,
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
    /// The top and bottom of the page being drawn, while it scrolls (`scrolled`).
    view: Option<(f32, f32)>,
    /// High Contrast: quiet text at full strength, heavier rules.
    pub high_contrast: bool,
    /// Larger text: notes and long reading one step larger.
    pub larger_text: bool,
}

impl<'a, P: Clone> Ui<'a, P> {
    pub fn new(out: &'a mut Vec<UiInstance>, fonts: &'a mut Fonts, width: f32, height: f32, scale: f32) -> Self {
        out.clear();
        fonts.begin_frame();
        Ui { out, fonts, w: width / scale, h: height / scale, scale, hits: Vec::new(), focus: None, pointer: None, view: None, high_contrast: false, larger_text: false, listen: false, said: Vec::new() }
    }

    /// A phone held upright, or any window as narrow.
    pub fn narrow(&self) -> bool {
        self.w < 640.0
    }
    /// A phone on its side: little height for sheets and rows.
    pub fn short(&self) -> bool {
        self.h < 480.0
    }

    /// What was listed and said so far is behind what is drawn next.
    pub fn clear(&mut self) {
        self.hits.clear();
        self.said.clear();
    }

    /// What is drawn until `end_scrolled` scrolls between `top` and `bottom`: draw the page's head and foot after it, over
    /// what sticks out.
    pub fn scrolled(&mut self, top: f32, bottom: f32) {
        self.view = Some((top, bottom));
    }
    pub fn end_scrolled(&mut self) {
        self.view = None;
    }
    /// Puts what was drawn from `body` on under what was drawn between `chrome` and `body`: a page's head and foot are
    /// drawn first, so their buttons come first for the arrow keys, and still cover what scrolls.
    pub fn under(&mut self, chrome: usize, body: usize) {
        self.out[chrome..].rotate_left(body - chrome);
    }
    fn unseen(&self, top: f32, bottom: f32) -> bool {
        self.view.is_some_and(|(from, to)| bottom < from || top > to)
    }

    /// The size of notes and long reading (Larger text).
    pub fn reading(&self, size: f32) -> f32 {
        if self.larger_text { size * 1.2 } else { size }
    }

    fn tone(&self, color: Color) -> Color {
        let quiet = |c: Color| color[..3] == c[..3];
        if !self.high_contrast {
            color
        } else if quiet(muted()) || quiet(faint()) {
            let [r, g, b, _] = ink();
            [r, g, b, color[3]]
        } else if color == line() {
            gold()
        } else {
            color
        }
    }

    fn device(&self, r: Rect) -> [f32; 4] {
        [r.x * self.scale, r.y * self.scale, r.w * self.scale, r.h * self.scale]
    }

    pub fn fill(&mut self, r: Rect, color: Color) {
        if self.unseen(r.y, r.bottom()) {
            return;
        }
        self.out.push(UiInstance { rect: self.device(r), uv: [0.0; 4], color, kind: UI_SOLID });
    }

    /// A rule of one device pixel or more.
    pub fn rule(&mut self, x: f32, y: f32, w: f32, color: Color) {
        if self.unseen(y, y + 2.0) {
            return;
        }
        let px = self.scale.round().max(1.0) * if self.high_contrast { 2.0 } else { 1.0 };
        let color = self.tone(color);
        self.out.push(UiInstance { rect: [x * self.scale, (y * self.scale).round(), w * self.scale, px], uv: [0.0; 4], color, kind: UI_SOLID });
    }

    pub fn round(&mut self, r: Rect, radius: f32, color: Color) {
        if self.unseen(r.y, r.bottom()) {
            return;
        }
        self.out.push(UiInstance { rect: self.device(r), uv: [radius * self.scale, 0.0, r.w * self.scale, r.h * self.scale], color, kind: UI_ROUND });
    }

    pub fn stroke(&mut self, r: Rect, radius: f32, width: f32, color: Color) {
        if self.unseen(r.y, r.bottom()) {
            return;
        }
        let color = self.tone(color);
        let width = (width * self.scale).max(1.0) * if self.high_contrast { 1.5 } else { 1.0 };
        self.out.push(UiInstance { rect: self.device(r), uv: [radius * self.scale, width, r.w * self.scale, r.h * self.scale], color, kind: UI_STROKE });
    }

    pub fn icon(&mut self, r: Rect, kind: &str, id: &str, color: Color) {
        if self.unseen(r.y, r.bottom()) {
            return;
        }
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
        // Said even when it has scrolled out of sight, as its button is still listed.
        let left = x - match align { Align::Left => 0.0, Align::Center => width / 2.0, Align::Right => width } / self.scale;
        self.say(text, Rect::new(left, y - s.size, width / self.scale, s.size * 1.3));
        if self.unseen(y - s.size, y + s.size * 0.4) {
            return width / self.scale;
        }
        let color = self.tone(s.color);
        let mut pen = x * self.scale - match align { Align::Left => 0.0, Align::Center => width / 2.0, Align::Right => width };
        let base = (y * self.scale).round();
        for c in text.chars() {
            let glyph = self.fonts.glyph(s.face, c, px);
            let [gx, gy, gw, gh] = glyph.rect.map(|v| v as f32);
            if gw > 0.0 {
                self.out.push(UiInstance {
                    rect: [(pen + glyph.offset[0]).round(), base + glyph.offset[1], gw, gh],
                    uv: [gx, gy, gw, gh].map(|v| v / GLYPH_SHEET as f32),
                    color,
                    kind: UI_GLYPH,
                });
            }
            pen += glyph.advance + spacing;
        }
        width / self.scale
    }

    fn say(&mut self, text: &str, rect: Rect) {
        if self.listen && !text.trim().is_empty() {
            self.said.push(Said { text: text.into(), rect, view: self.view });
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
        for line in lines.iter() {
            self.text(at, y, s, align, line);
            y += s.size * 1.5;
        }
        self.listen = listen;
        y
    }

    /// The lines a text wraps to in this width.
    pub fn lines(&mut self, s: Style, w: f32, text: &str) -> Vec<String> {
        let px = self.px(s.size);
        self.fonts.wrap(s.face, px, w * self.scale, text).to_vec()
    }

    /// How many lines a text wraps to in this width.
    pub fn line_count(&mut self, s: Style, w: f32, text: &str) -> usize {
        let px = self.px(s.size);
        self.fonts.wrap(s.face, px, w * self.scale, text).len()
    }

    /// Lists an area as pressable; true when it is under the pointer or the focus.
    pub fn press(&mut self, rect: Rect, press: P) -> bool {
        let hit = Hit { view: self.view, ..Hit::new(rect, press) };
        let lit = self.focus == Some(self.hits.len()) || self.pointer.is_some_and(|(x, y)| hit.on(x, y));
        self.hits.push(hit);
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
        hits.iter().rev().find(|h| h.on(x, y)).map(|h| h.press.clone())
    }
}

/// The pressable an arrow key moves to: the nearest one on that side, with sideways distance counted double. On a page
/// that scrolls it goes through the page first, past the edge too, and leaves it only where the page ends; left and right
/// stay on the page only along the same row.
pub fn step_focus<P>(hits: &[Hit<P>], from: Option<usize>, dx: f32, dy: f32) -> Option<usize> {
    let first = || hits.iter().position(|h| !h.ground && h.shown());
    let Some(start) = from.and_then(|i| hits.get(i)) else { return first() };
    let here = start.rect;
    let cost = |r: &Rect| {
        let (x, y) = (r.cx() - here.cx(), r.cy() - here.cy());
        let along = x * dx + y * dy;
        (along > 1.0).then(|| along + 2.0 * (x * dy).abs().max((y * dx).abs()))
    };
    let nearest = |fits: &dyn Fn(&Hit<P>) -> bool| {
        let found = hits.iter().enumerate().filter(|(_, h)| !h.ground && fits(h)).filter_map(|(i, h)| Some((i, cost(&h.rect)?)));
        found.min_by(|a, b| a.1.total_cmp(&b.1)).map(|(i, _)| i)
    };
    let row = |r: &Rect| dx == 0.0 || (r.y < here.bottom() && r.bottom() > here.y);
    let on_page = start.view.and_then(|_| nearest(&|h| h.view == start.view && row(&h.rect)));
    on_page.or_else(|| nearest(&|h| h.shown() && (start.view.is_none() || h.view != start.view || dx == 0.0))).or(from)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arrows_move_to_the_nearest_on_that_side_and_stay_at_the_edge() {
        let hit = |x, y| Hit::new(Rect::new(x, y, 10.0, 10.0), ());
        let hits = [hit(0.0, 0.0), hit(100.0, 0.0), hit(0.0, 50.0), hit(100.0, 50.0)];
        assert_eq!(step_focus(&hits, None, 0.0, 1.0), Some(0));
        assert_eq!(step_focus(&hits, Some(0), 1.0, 0.0), Some(1));
        assert_eq!(step_focus(&hits, Some(1), 0.0, 1.0), Some(3));
        assert_eq!(step_focus(&hits, Some(3), 1.0, 0.0), Some(3));
    }

    #[test]
    fn a_scrolled_page_is_walked_to_its_end_before_its_foot() {
        let on_page = |y| Hit { view: Some((0.0, 100.0)), ..Hit::new(Rect::new(50.0, y, 10.0, 10.0), ()) };
        let ground = Hit { ground: true, ..Hit::new(Rect::new(0.0, 0.0, 200.0, 140.0), ()) };
        // The ground, a rail beside the page, three rows of which the last two are out of sight, and the foot.
        let hits = [ground, Hit::new(Rect::new(0.0, 10.0, 10.0, 10.0), ()), on_page(10.0), on_page(150.0), on_page(300.0), Hit::new(Rect::new(50.0, 120.0, 10.0, 10.0), ())];
        assert_eq!(step_focus(&hits, None, 0.0, 1.0), Some(1));
        assert_eq!(step_focus(&hits, Some(1), 1.0, 0.0), Some(2));
        assert_eq!(step_focus(&hits, Some(2), 0.0, 1.0), Some(3));
        assert_eq!(step_focus(&hits, Some(3), 0.0, 1.0), Some(4));
        assert_eq!(step_focus(&hits, Some(2), -1.0, 0.0), Some(1));
        // The last row leaves the page for the foot: here the foot is above it, so Up from it goes back up the page.
        assert_eq!(step_focus(&hits, Some(4), 0.0, -1.0), Some(3));
        assert_eq!(hits[3].scroll_to_show(), 74.0);
        assert!(!hits[3].on(55.0, 155.0) && hits[2].on(55.0, 15.0));
    }

    #[test]
    fn the_last_drawn_area_takes_the_press() {
        let hits = [Hit::new(Rect::new(0.0, 0.0, 10.0, 10.0), 1), Hit::new(Rect::new(5.0, 5.0, 10.0, 10.0), 2)];
        assert_eq!(Ui::at(&hits, 7.0, 7.0), Some(2));
        assert_eq!(Ui::at(&hits, 2.0, 2.0), Some(1));
        assert_eq!(Ui::<i32>::at(&hits, 40.0, 2.0), None);
    }
}
