//! The Inventory (`InventoryScreen.tsx`): what the run holds, its relics and what its floor plays by.

use super::archive::{self, Card, Frame};
use super::page;
use super::Press;
use crate::data::archive_text::CODEX;
use crate::data::run_end_text::MUTATORS;
use crate::text::Face;
use crate::ui::{gold, ink, style, Align, Rect, Ui};
use crate::Tr;
use md_core::common::stat;
use md_core::state::{nni_value, RunState};
use md_core::store_text_catalog::{RANKED_BODIES, ROWS};

const RELIC_SLOTS: &str = "4";

/// A held relic's card; a relic sold by rank says what its rank does, and is as rare as its rank.
fn relic(tr: &Tr, run: &RunState, id: &str) -> Card {
    let ranked = RANKED_BODIES.iter().find(|(ranked, _)| *ranked == id).map(|(_, bodies)| bodies);
    let rank = md_core::run_relic_rules::relic_rank(run, id).clamp(1.0, 3.0) as usize;
    let body = ranked.map(|bodies| bodies[rank - 1]).or_else(|| ROWS.iter().find(|(row, ..)| *row == id).map(|row| row.2)).unwrap_or("");
    let rarity = match ranked {
        Some(_) => ["common", "uncommon", "rare"][rank - 1],
        None => md_core::stop_choice_rules::relic_rarity(id, run.run_rules_version).unwrap_or(""),
    };
    Card {
        kicker: match rarity {
            "rare" => tr.t("Rare"),
            "uncommon" => tr.t("Uncommon"),
            "common" => tr.t("Common"),
            _ => "",
        }
        .to_string(),
        title: tr.say(md_core::store_offer_rules::relic_title(id)),
        words: tr.say(body),
        status: String::new(),
        lit: true,
        press: None,
    }
}

fn mutator(tr: &Tr, id: &str) -> Card {
    let name = MUTATORS.iter().find(|(known, _)| *known == id).map_or(id, |(_, name)| name);
    let entry = CODEX.iter().filter(|s| s.id == "mutators").flat_map(|s| s.entries).find(|(known, title, _)| *known == id || *title == name);
    Card {
        kicker: String::new(),
        title: tr.t(name).to_string(),
        words: entry.map_or(String::new(), |(_, _, words)| tr.parts(words).replace("**", "")),
        status: String::new(),
        lit: true,
        press: None,
    }
}

pub fn draw(ui: &mut Ui<Press>, tr: &Tr, run: Option<&RunState>, scroll: f32) -> f32 {
    let mut frame = Frame { title: "Inventory", note: String::new(), sections: Vec::new(), current: "", listing: false, scroll };
    let Some(run) = run else {
        frame.note = tr.t("No active expedition.").to_string();
        return archive::frame(ui, tr, &frame, |ui, x, y, w| {
            let y = page::prose(ui, x, y, w, tr.t("Your charges, run upgrades and the floor's mutators show here once a descent is under way.")) + 14.0;
            page::outlined(ui, Rect::new(x, y, 200.0_f32.min(w), 44.0), tr.t("Start a run"), Some(Press::Play), true);
            y + 44.0
        });
    };
    let floor = run.board.as_ref().map_or_else(|| stat(run, "highestLevel"), |board| board.level);
    let place = tr.f("Floor {0}", &[&floor.to_string()]);
    let score = tr.f("Score {0}", &[&tr.number(stat(run, "totalScore"))]);
    let mode = run.get("gameMode").and_then(|mode| mode.as_str()).unwrap_or("");
    let mode = CODEX.iter().filter(|s| s.id == "modes").flat_map(|s| s.entries).find(|entry| entry.0 == mode).map_or(mode, |entry| tr.t(entry.1));
    frame.note = format!("{place} · {mode} · {score}");
    archive::frame(ui, tr, &frame, |ui, x, y, w| {
        let mut y = page::heading(ui, x, y, w, tr.t("Charges and tokens")) + 4.0;
        let charges = [
            (tr.t("Meteors"), "meteorCharges"),
            (tr.t("Crucibles"), "crucibleCharges"),
            (tr.t("Storm Glasses"), "stormGlassCharges"),
            (tr.t("Still Bells"), "stillBellCharges"),
            (tr.t("Full shuffle"), "shuffleCharges"),
            (tr.t("Row / swap"), "regionShuffleCharges"),
            (tr.t("Peek"), "peekCharges"),
            (tr.t("Undo this floor"), ""),
        ];
        let mut rows: Vec<(&str, String)> =
            charges.into_iter().map(|(name, key)| (name, if key.is_empty() { run.undo_uses_this_floor } else { run.nni(key) }.to_string())).collect();
        rows.push((tr.t("Score multiplier"), format!("{:.2}×", run.get("matchScoreMultiplier").and_then(|n| n.as_f64()).unwrap_or(1.0))));
        let columns = if w > 860.0 { 3 } else if w > 460.0 { 2 } else { 1 };
        let each = (w - 28.0 * (columns as f32 - 1.0)) / columns as f32;
        for (i, (name, value)) in rows.iter().enumerate() {
            let (left, top) = (x + (i % columns) as f32 * (each + 28.0), y + (i / columns) as f32 * 34.0);
            let s = page::fitted(ui, style(Face::Body, 15.0, ink()), each - 60.0, name);
            ui.text(left + 2.0, top + 22.0, s, Align::Left, name);
            ui.text(left + each - 2.0, top + 22.0, style(Face::Title, 19.0, gold()), Align::Right, value);
            ui.rule(left, top + 33.0, each, page::soft_line());
        }
        y += rows.len().div_ceil(columns) as f32 * 34.0 + 16.0;

        let gold_held = nni_value(run.get("gold")).to_string();
        y = page::heading(ui, x, y, w, &format!("{} {gold_held}", tr.t("Run upgrades ·")));
        y = page::prose(ui, x, y, w, &tr.f("Relics: {0} of {1} slots", &[&run.relics.len().to_string(), RELIC_SLOTS])) + 14.0;
        y = archive::cards(ui, x, y, w, 250.0, run.relics.iter().map(|id| relic(tr, run, id)).collect()) + 6.0;

        y = page::heading(ui, x, y, w, tr.t("Mutators")) + 10.0;
        if run.active_mutators.is_empty() {
            return page::prose(ui, x, y - 10.0, w, tr.t("No mutators on this run"));
        }
        archive::cards(ui, x, y, w, 250.0, run.active_mutators.iter().map(|id| mutator(tr, id)).collect())
    })
}
