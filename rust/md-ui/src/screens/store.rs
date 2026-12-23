//! The stop after every third floor (`StoreVault.tsx`): the build held, three relics, the supplies, and the way down.

use super::{sheet, Press};
use crate::text::Face;
use crate::ui::{faint, gold, ink, line, muted, page, style, Align, Rect, Ui};
use crate::Tr;
use md_core::store_offer_rules::{Blocked, StoreRow};
use md_render::srgb;

pub struct Store<'a> {
    /// The floor just cleared.
    pub floor: u32,
    pub gold: f64,
    pub rows: &'a [StoreRow],
    /// The relics held: id, name, and the gold one sells for.
    pub build: &'a [(String, String, f64)],
    /// What the stop paid on the gold held as it opened.
    pub interest: Option<f64>,
    /// What was just bought or sold.
    pub receipt: &'a str,
    /// The relic still within reach, while the question before leaving is up.
    pub leaving: Option<&'a str>,
    pub reroll: f64,
    pub scroll: f32,
}

const SLOTS: usize = 4;

fn rarity_name<'a>(tr: &'a Tr, rarity: &str) -> &'a str {
    match rarity {
        "uncommon" => tr.t("Uncommon"),
        "rare" => tr.t("Rare"),
        _ => tr.t("Common"),
    }
}

fn why_not(tr: &Tr, row: &StoreRow) -> Option<String> {
    Some(match row.blocked? {
        Blocked::Gold => tr.f("Need {0} more gold", &[&row.gold_shortfall.to_string()]),
        Blocked::Full => tr.t("You hold all the lives you can").into(),
        Blocked::NoBank => tr.t("This mode has no miss bank").into(),
        Blocked::Owned => tr.t("Already owned").into(),
        Blocked::Slots => tr.t("Your four slots are full").into(),
    })
}

fn price_tag(ui: &mut Ui<Press>, tr: &Tr, right: f32, y: f32, price: f64, short: bool) -> f32 {
    let text = format!("{price} {}", tr.t("gold"));
    let s = style(Face::Body, 14.0, if short { muted() } else { srgb(40, 28, 10, 255) });
    let w = ui.text_width(s, &text) + 20.0;
    ui.round(Rect::new(right - w, y, w, 24.0), 3.0, if short { srgb(66, 60, 48, 255) } else { srgb(236, 190, 96, 255) });
    ui.text(right - w / 2.0, y + 17.0, s, Align::Center, &text);
    w
}

/// Why a relic is worth a look: what it works with, and whether it was set aside.
fn notes(tr: &Tr, row: &StoreRow) -> Vec<String> {
    let mut notes = Vec::new();
    if let Some(held) = &row.works_with {
        notes.push(tr.f("Works with your {0}", &[tr.t(md_core::store_offer_rules::relic_title(held))]));
    }
    if row.returned {
        notes.push(tr.t("Set aside at the last stop").into());
    }
    if row.set_aside {
        notes.push(tr.t("Set aside for the next stop").into());
    }
    notes
}

fn card(ui: &mut Ui<Press>, tr: &Tr, r: Rect, row: &StoreRow) {
    let relic = row.kind == "relic";
    // The Gambler's Purse is the one relic the rules will not set aside.
    let can_wait = relic && row.id != "gamblers_purse" && row.blocked != Some(Blocked::Owned);
    ui.round(r, 8.0, srgb(24, 28, 37, 255));
    ui.stroke(r, 8.0, 1.0, if row.set_aside { gold() } else { srgb(110, 120, 140, 110) });
    let inner = r.inset(12.0);
    let art = if relic { 52.0 } else { 30.0 };
    ui.icon(Rect::new(inner.x, inner.y, art, art), if relic { "relic" } else { "ware" }, &row.id, [255; 4]);
    let x = inner.x + art + 12.0;
    let tag = price_tag(ui, tr, inner.right(), inner.y, row.price, row.blocked == Some(Blocked::Gold));
    let mut name = style(Face::Caps, 16.0, ink());
    let room = inner.right() - tag - 10.0 - x;
    let w = ui.text_width(name, tr.t(&row.title));
    name.size *= (room / w).clamp(0.55, 1.0);
    ui.text(x, inner.y + 18.0, name, Align::Left, tr.t(&row.title));
    if let Some(rarity) = row.rarity {
        ui.text(x, inner.y + 41.0, style(Face::Body, 13.0, gold()), Align::Left, rarity_name(tr, rarity));
    }
    let body = tr.say(&row.body);
    let y = notes(tr, row).iter().fold(inner.y + art + 22.0, |y, note| {
        let s = super::page::fitted(ui, style(Face::BodyItalic, 13.0, gold()), inner.w, note);
        ui.text(inner.x, y, s, Align::Left, note);
        y + 20.0
    });
    let y = ui.paragraph(inner.x, y, inner.w, style(Face::Body, 14.0, ink()), Align::Left, &body);
    if let Some(why) = why_not(tr, row) {
        ui.text(inner.x, y + 2.0, style(Face::Body, 13.0, gold()), Align::Left, &why);
    }
    let buttons = Rect::new(inner.x, inner.bottom() - 40.0, inner.w, 40.0);
    let aside = 112.0;
    let buy = Rect::new(buttons.x, buttons.y, buttons.w - if can_wait { aside + 8.0 } else { 0.0 }, buttons.h);
    ui.button(buy, tr.t("Buy"), row.blocked.is_none().then(|| Press::Buy(row.id.clone())));
    if can_wait {
        ui.button(Rect::new(buttons.right() - aside, buttons.y, aside, buttons.h), tr.t("Set aside"), Some(Press::SetAside(row.id.clone())));
    }
}

/// A section's cards in as many columns as fit; returns the y below them.
fn shelf(ui: &mut Ui<Press>, tr: &Tr, x: f32, y: f32, w: f32, rows: &[&StoreRow], relic: bool) -> f32 {
    let columns = ((w / 270.0).floor() as usize).clamp(1, 3);
    let gap = 10.0;
    let width = (w - gap * (columns as f32 - 1.0)) / columns as f32;
    let base = if relic { 176.0 } else { 150.0 };
    let mut y = y;
    for line_of in rows.chunks(columns) {
        // A row is as tall as its longest text needs.
        let lines = |ui: &mut Ui<Press>, row: &StoreRow| {
            let px = (14.0 * ui.scale).round() as u32;
            ui.fonts.wrap(Face::Body, px, (width - 24.0) * ui.scale, &tr.say(&row.body)).len() as f32
        };
        let tallest = line_of.iter().map(|row| lines(ui, row) * 21.0 + notes(tr, row).len() as f32 * 20.0).fold(21.0, f32::max);
        let h = base + tallest - 21.0;
        for (i, row) in line_of.iter().enumerate() {
            card(ui, tr, Rect::new(x + i as f32 * (width + gap), y, width, h), row);
        }
        y += h + gap;
    }
    y
}

/// Draws the stop; returns how far its shelf can scroll.
pub fn draw(ui: &mut Ui<Press>, tr: &Tr, store: &Store) -> f32 {
    sheet::dim(ui, 255);
    let w = (ui.w - 32.0).min(860.0);
    let x = (ui.w - w) / 2.0;
    let small = ui.short();
    let head = if small { 64.0 } else { 92.0 };
    let foot = 68.0;

    // The head and the foot are drawn first and laid over what scrolls under them.
    let chrome = ui.out.len();
    ui.fill(Rect::new(0.0, 0.0, ui.w, head), page());
    let kicker = format!("{} {} {}", tr.t("Floor"), store.floor, tr.t("cleared · Camp"));
    ui.text(x, 26.0, style(Face::Body, 13.0, gold()).spaced(0.08), Align::Left, &kicker.to_uppercase());
    let purse = format!("{} {}", store.gold, tr.t("gold"));
    let purse_width = ui.text(x + w, 46.0, style(Face::Title, 28.0, gold()), Align::Right, &purse);
    let mut s = style(Face::Title, if small { 24.0 } else { 30.0 }, ink());
    let title = tr.t("Make the next floors yours");
    let width = ui.text_width(s, title);
    s.size *= ((w - purse_width - 20.0) / width).min(1.0);
    ui.text(x, if small { 54.0 } else { 60.0 }, s, Align::Left, title);
    ui.rule(x, head - 1.0, w, line());

    ui.fill(Rect::new(0.0, ui.h - foot, ui.w, foot), page());
    ui.rule(x, ui.h - foot, w, line());
    let on = format!("{} {}", tr.t("Descend to floor"), store.floor + 1);
    let button_w = if ui.narrow() { w } else { 240.0 };
    if !ui.narrow() {
        let saving = tr.t("Saving for an upgrade? Keep your gold and continue. Gold and upgrades reset when the run ends.");
        let said = if store.receipt.is_empty() { saving } else { store.receipt };
        ui.paragraph(x, ui.h - foot + 28.0, w - button_w - 24.0, style(Face::BodyItalic, 12.5, muted()), Align::Left, said);
    }
    ui.button(Rect::new(x + w - button_w, ui.h - foot + 12.0, button_w, 44.0), &on, Some(Press::Descend));

    let body = ui.out.len();
    ui.scrolled(head, ui.h - foot);
    let mut y = head + 12.0 - store.scroll;
    // A narrow window says what was bought up here: its foot is all button.
    let mut said: Vec<String> = Vec::new();
    if ui.narrow() && !store.receipt.is_empty() {
        said.push(store.receipt.into());
    }
    if let Some(paid) = store.interest {
        said.push(tr.f("Interest +{0} gold: the stop pays 1 for every {1} gold you hold as it opens, up to {2}.", &[&paid.to_string(), "5", "10"]));
    }
    for line in &said {
        y = ui.paragraph(x, y + 12.0, w, style(Face::BodyItalic, 13.5, muted()), Align::Left, line) - 6.0;
    }
    let slot_h = 52.0;
    let sell_h = if store.build.is_empty() { 0.0 } else { 38.0 };
    let rail = Rect::new(x, y, w, slot_h + 34.0 + sell_h);
    ui.round(rail, 8.0, srgb(22, 27, 37, 255));
    ui.text(x + 12.0, y + 21.0, style(Face::Caps, 14.0, ink()), Align::Left, tr.t("Your build"));
    let held = tr.f("{0} of {1} slots", &[&store.build.len().to_string(), &SLOTS.to_string()]);
    ui.text(rail.right() - 12.0, y + 21.0, style(Face::Body, 13.0, muted()), Align::Right, &held);
    let slot_w = (w - 24.0 - 8.0 * 3.0) / SLOTS as f32;
    for i in 0..SLOTS {
        let r = Rect::new(x + 12.0 + i as f32 * (slot_w + 8.0), y + 28.0, slot_w, slot_h - 2.0);
        match store.build.get(i) {
            Some((id, name, worth)) => {
                ui.round(r, 5.0, srgb(34, 40, 52, 255));
                ui.icon(Rect::new(r.x + 5.0, r.y + 5.0, 40.0, 40.0), "relic", id, [255; 4]);
                if slot_w > 120.0 {
                    let mut s = style(Face::Body, 13.0, ink());
                    let width = ui.text_width(s, tr.t(name));
                    s.size *= ((slot_w - 58.0) / width).clamp(0.6, 1.0);
                    ui.text(r.x + 52.0, r.cy() + 5.0, s, Align::Left, tr.t(name));
                }
                let label = if slot_w > 120.0 { format!("{}  {}", tr.t("Sell"), tr.f("{0} gold", &[&worth.to_string()])) } else { format!("{} {worth}", tr.t("Sell")) };
                ui.button(Rect::new(r.x, r.bottom() + 6.0, slot_w, 32.0), &label, Some(Press::Sell(id.clone())));
            }
            None => {
                ui.stroke(r, 5.0, 1.0, srgb(120, 130, 150, 90));
                if slot_w > 120.0 {
                    ui.label(r.inset(6.0), style(Face::BodyItalic, 13.0, faint()), tr.t("Empty slot"));
                }
            }
        }
    }
    y = rail.bottom();
    if !store.build.is_empty() {
        y = ui.paragraph(x, y + 19.0, w, style(Face::BodyItalic, 13.0, muted()), Align::Left, tr.t("Sell one for half of all the gold you paid for it; the slot is free again.")) - 14.0;
    }
    y += 34.0;
    let (relics, supplies): (Vec<&StoreRow>, Vec<&StoreRow>) = store.rows.iter().partition(|row| row.kind == "relic");
    ui.text(x, y, style(Face::Caps, 17.0, ink()), Align::Left, tr.t("Build your run"));
    let reroll = Rect::new(x + w - 168.0, y - 24.0, 168.0, 36.0);
    let label = format!("{}  {} {}", tr.t("Reroll"), store.reroll, tr.t("gold"));
    ui.button(reroll, &label, (store.gold >= store.reroll).then_some(Press::Reroll));
    y = shelf(ui, tr, x, y + 22.0, w, &relics, true) + 26.0;
    ui.text(x, y, style(Face::Caps, 17.0, ink()), Align::Left, tr.t("Need help now?"));
    y = shelf(ui, tr, x, y + 14.0, w, &supplies, false);
    ui.end_scrolled();
    ui.under(chrome, body);
    let max = (y + store.scroll - (ui.h - foot)).max(0.0);
    if let Some(relic) = store.leaving {
        ask(ui, tr, store.gold, relic);
    }
    max
}

/// Escape's question while gold is unspent and a relic is within reach (`storeLeave.ts`).
fn ask(ui: &mut Ui<Press>, tr: &Tr, gold_held: f64, relic: &str) {
    ui.hits.clear();
    sheet::dim(ui, 190);
    let w = (ui.w - 32.0).min(420.0);
    let r = Rect::new((ui.w - w) / 2.0, (ui.h - 210.0) / 2.0, w, 210.0);
    ui.round(r, 8.0, srgb(22, 27, 37, 255));
    ui.stroke(r, 8.0, 1.0, gold());
    ui.label(Rect::new(r.x + 16.0, r.y + 14.0, w - 32.0, 32.0), style(Face::Title, 26.0, ink()), tr.t("Leave the camp?"));
    let words = tr.f("You still hold {0} gold, and {1} is within reach.", &[&gold_held.to_string(), tr.t(relic)]);
    ui.paragraph(r.x + 20.0, r.y + 72.0, w - 40.0, style(Face::Body, 14.5, ink()), Align::Center, &words);
    let half = (w - 52.0) / 2.0;
    ui.button(Rect::new(r.x + 20.0, r.bottom() - 60.0, half, 44.0), tr.t("Keep shopping"), Some(Press::Menu(super::MenuPress::LeaveCamp(false))));
    ui.button(Rect::new(r.x + 32.0 + half, r.bottom() - 60.0, half, 44.0), tr.t("Leave anyway"), Some(Press::Descend));
}
