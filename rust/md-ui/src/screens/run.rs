//! The run's HUD (`RunShell.tsx`): the bar, the chain ladder, the study's count, the dock of board powers, and the sheets
//! over it (pause, the floor's end). What it shows is read from the run once per action (`Hud::read`).

use super::table::{draw_handoff, draw_seats, Table};
use super::{sheet, Page, Press, Tool};
use crate::text::Face;
use crate::ui::{faint, gold, ink, line, muted, style, Align, Rect, Ui};
use crate::Tr;
use md_core::RunState;
use md_render::srgb;
use serde_json::Value;

pub struct ToolView {
    pub tool: Tool,
    pub count: Option<u32>,
    pub enabled: bool,
}

#[derive(Default)]
pub struct Hud {
    pub status: String,
    pub floor: u32,
    pub misses: Option<u32>,
    pub miss_cap: u32,
    pub score: f64,
    pub gold: f64,
    pub combo: u32,
    pub multiplier: f64,
    pub heat: &'static str,
    /// (rung, chain it starts at), lowest first.
    pub ladder: Vec<(&'static str, u32)>,
    pub tier: &'static str,
    pub realm: Option<(String, String)>,
    pub tools: Vec<ToolView>,
    /// The next floor's doors: realm, severity, a second realm when two meet.
    pub doors: Vec<(String, String, Option<String>)>,
    pub door: Option<usize>,
    pub gold_earned: f64,
    /// The players of a shared game.
    pub table: Option<Table>,
}

/// What the HUD shows that is not in the run.
pub struct Live<'a> {
    pub memorize_ms: Option<f64>,
    pub armed: Option<Tool>,
    /// What an armed tool asks for before its card: traits, directions or the relic to give up.
    pub choices: &'a [(String, String)],
    /// The line under the board: the last command's own words.
    pub message: &'a str,
    pub message_age_ms: f64,
}

fn realm_name<'a>(tr: &'a Tr, id: &str) -> &'a str {
    match id {
        "frost" => tr.t("The Frozen Reach"),
        "ember" => tr.t("The Cinder Deep"),
        "tide" => tr.t("The Drowned Vault"),
        "storm" => tr.t("The Thunder Spire"),
        "grove" => tr.t("The Overgrown Crypt"),
        _ => "",
    }
}

fn severity_name<'a>(tr: &'a Tr, id: &str) -> &'a str {
    match id {
        "calm" => tr.t("Calm"),
        "raging" => tr.t("Raging"),
        _ => tr.t("Wild"),
    }
}

fn tier_name<'a>(tr: &'a Tr, tier: &str) -> &'a str {
    match tier {
        "clean" => tr.t("Clean"),
        "sharp" => tr.t("Sharp"),
        "fever" => tr.t("Fever"),
        _ => tr.t("Lone"),
    }
}

fn heat_name<'a>(tr: &'a Tr, heat: &str) -> &'a str {
    match heat {
        "warm" => tr.t("Warm"),
        "hot" => tr.t("Hot"),
        "blazing" => tr.t("Blazing"),
        "inferno" => tr.t("Inferno"),
        "legendary" => tr.t("Legendary"),
        _ => "",
    }
}

fn tool_face(tr: &Tr, tool: Tool) -> (&'static str, &str) {
    match tool {
        Tool::Shuffle => ("shuffle", tr.t("Shuffle")),
        Tool::Swap => ("shuffle", tr.t("Swap")),
        Tool::Row => ("shuffle", tr.t("Row")),
        Tool::Pin => ("pin", tr.t("Pin")),
        Tool::Peek => ("peek", tr.t("Peek")),
        Tool::Bomb => ("bomb", tr.t("Bomb")),
        Tool::Sweep => ("sweep", tr.t("Sweep")),
        Tool::Inscribe => ("inscribe", tr.t("Inscribe")),
        Tool::Meteor => ("bomb", tr.t("Meteor")),
        Tool::Crucible => ("crucible", tr.t("Melt")),
        Tool::StormGlass => ("storm_glass", tr.t("Storm")),
        Tool::StillBell => ("still_bell", tr.t("Bell")),
        Tool::MisersPurse => ("misers_purse", tr.t("Purse")),
        Tool::Ignite => ("ignite", tr.t("Ignite")),
        Tool::Hold => ("hold", tr.t("Hold")),
        Tool::Carve => ("carve", tr.t("Carve")),
        Tool::Reprise => ("reprise", tr.t("Reprise")),
        Tool::Undo => ("undo", tr.t("Undo")),
    }
}

impl Hud {
    pub fn read(run: &RunState) -> Hud {
        use md_core::{carve_rules, chain_tier_rules as chain, combo_heat_rules, combo_pay_rules, common, hold_rules, miss_bank, reprise_rules, zone_rules};
        let board = run.board.as_ref();
        let playing = run.status == "playing";
        let up = board.map_or(0, |b| b.flipped_tile_ids.len());
        let clear = playing && up == 0;
        let combo = common::stat(run, "currentStreak");
        let rungs = chain::chain_tier_rungs(chain::board_pair_count(run));
        let text = |v: &Value, key: &str| v.get(key).and_then(Value::as_str).map(str::to_string);
        let holding = run.get("holding").is_some_and(|v| *v == Value::Bool(true));
        let zone = run.get("zone").is_some_and(|z| !z.is_null());

        let mut tools = Vec::new();
        let mut charge = |tool: Tool, count: f64, enabled: bool| {
            if count > 0.0 {
                tools.push(ToolView { tool, count: Some(count as u32), enabled });
            }
        };
        charge(Tool::Shuffle, run.nni("shuffleCharges"), clear);
        charge(Tool::Swap, run.nni("regionShuffleCharges"), clear);
        charge(Tool::Row, run.nni("regionShuffleCharges"), clear);
        charge(Tool::Peek, run.nni("peekCharges"), playing);
        charge(Tool::Bomb, run.nni("bombCharges"), playing && up == 1);
        charge(Tool::Sweep, run.nni("sweepCharges"), clear);
        charge(Tool::Inscribe, run.nni("inscribeCharges"), clear);
        charge(Tool::Meteor, run.nni("meteorCharges"), playing && up <= 1);
        charge(Tool::Crucible, run.nni("crucibleCharges"), playing && up == 1);
        charge(Tool::StormGlass, run.nni("stormGlassCharges"), clear);
        charge(Tool::StillBell, run.nni("stillBellCharges"), clear);
        if !run.has_relic("misers_purse") {
            charge(Tool::MisersPurse, run.nni("misersPurseOffers"), playing);
        }
        let mut offered = |tool: Tool, shown: bool, enabled: bool| {
            if shown {
                tools.push(ToolView { tool, count: None, enabled });
            }
        };
        offered(Tool::Ignite, zone || zone_rules::zone_pairs_available(run) > 0.0, clear || zone);
        offered(Tool::Hold, holding || hold_rules::can_start_hold(run), clear);
        offered(Tool::Carve, carve_rules::can_carve(run), true);
        offered(Tool::Reprise, reprise_rules::can_reprise(run), true);
        offered(Tool::Pin, true, playing);
        offered(Tool::Undo, true, run.status == "resolving" && run.undo_uses_this_floor >= 1.0);

        // A table plays three floors: it is offered no doors.
        let table = Table::read(run);
        let doors: Vec<(String, String, Option<String>)> = run
            .get("realmDoors")
            .filter(|_| table.is_none())
            .and_then(Value::as_array)
            .map(|doors| doors.iter().filter_map(|d| Some((text(d, "realmId")?, text(d, "severity")?, text(d, "confluence")))).collect())
            .unwrap_or_default();
        let next = run.get("nextRealm").map(|n| (text(n, "realmId"), text(n, "severity")));
        let door = next.and_then(|(realm, severity)| doors.iter().position(|d| Some(&d.0) == realm.as_ref() && Some(&d.1) == severity.as_ref()));
        let result = run.last_level_result.as_ref();
        Hud {
            table,
            status: run.status.clone(),
            floor: board.map_or(1.0, |b| b.level) as u32,
            misses: miss_bank::read_miss_bank(run).map(|bank| miss_bank::sum_misses(&miss_bank::normalize_miss_bank(&bank)) as u32),
            miss_cap: miss_bank::miss_bank_cap_plain(run) as u32,
            score: common::stat(run, "totalScore"),
            gold: common::run_gold(run),
            combo: combo as u32,
            multiplier: combo_pay_rules::run_combo_multiplier(run),
            heat: combo_heat_rules::combo_heat_stage(combo),
            ladder: vec![("none", 0), ("clean", rungs.clean as u32), ("sharp", rungs.sharp as u32), ("fever", rungs.fever as u32)],
            tier: chain::run_chain_tier(run),
            realm: md_core::realm_rules::run_realm_id(run).map(|id| (id, md_core::realm_weather_rules::run_realm_severity(run))),
            tools,
            doors,
            door,
            gold_earned: result.map_or(0.0, |r| md_core::state::nni_value(r.get("goldEarned"))),
        }
    }
}

/// Where the board goes: what the bar, the ladder and the dock leave.
pub fn board_area<P: Clone>(ui: &Ui<P>, hud: &Hud) -> Rect {
    let top = if ui.short() { 46.0 } else if ui.narrow() { 118.0 } else { 104.0 };
    let bottom = dock_height(ui, hud) + 14.0;
    let side = if ui.narrow() || ui.short() { 10.0 } else { 150.0 };
    Rect::new(side, top, (ui.w - 2.0 * side).max(1.0), (ui.h - top - bottom).max(1.0))
}

const CELL: (f32, f32) = (62.0, 54.0);

fn dock_columns<P: Clone>(ui: &Ui<P>) -> usize {
    (((ui.w - 24.0) / CELL.0) as usize).max(1)
}

fn dock_height<P: Clone>(ui: &Ui<P>, hud: &Hud) -> f32 {
    // The dock's tools and Pause.
    (hud.tools.len() + 1).div_ceil(dock_columns(ui)) as f32 * CELL.1 + 26.0
}

/// The bar over the board, the ladder beside it, the dock under it.
pub fn draw(ui: &mut Ui<Press>, tr: &Tr, hud: &Hud, live: &Live) {
    let short = ui.short();
    ui.fill(Rect::new(0.0, 0.0, ui.w, if short { 40.0 } else { 46.0 }), srgb(10, 11, 14, 150));
    let base = 30.0;
    let mut x = 16.0;
    // A table knows how far it plays.
    let floor = if hud.table.is_some() { format!("{} / {}", hud.floor, md_core::pass_and_play_rules::PASS_AND_PLAY_FLOORS) } else { hud.floor.to_string() };
    x += ui.text(x, base, style(Face::Body, 12.0, muted()).spaced(0.08), Align::Left, &tr.t("Floor").to_uppercase()) + 8.0;
    x += ui.text(x, base, style(Face::Title, 25.0, ink()), Align::Left, &floor) + 20.0;
    if let Some(misses) = hud.misses {
        let low = misses <= 1;
        ui.icon(Rect::new(x, 9.0, 26.0, 26.0), "ware", "miss", [255; 4]);
        x += 32.0;
        x += ui.text(x, base, style(Face::SansBold, 23.0, if low { crate::ui::danger() } else { ink() }), Align::Left, &misses.to_string()) + 6.0;
        x += ui.text(x, base, style(Face::Sans, 13.0, muted()), Align::Left, &format!("/ {}  {}", hud.miss_cap, tr.t("lives"))) + 20.0;
    }
    let mut right = ui.w - 16.0;
    let purse = format!("{} {}", tr.number(hud.gold), tr.t("gold"));
    right -= ui.text(right, base, style(Face::Body, 13.0, gold()), Align::Right, &purse) + 14.0;
    right -= ui.text(right, base, style(Face::SansBold, 19.0, ink()), Align::Right, &tr.number(hud.score)) + 8.0;
    if !ui.narrow() {
        ui.text(right, base, style(Face::Body, 12.0, muted()).spaced(0.08), Align::Right, &tr.t("Score").to_uppercase());
        if let Some(table) = &hud.table {
            let score = ui.text_width(style(Face::Body, 12.0, muted()).spaced(0.08), &tr.t("Score").to_uppercase());
            draw_seats(ui, tr, table, x, right - score - 24.0, base);
        } else if let Some((realm, severity)) = &hud.realm {
            let place = format!("{} · {}", realm_name(tr, realm), severity_name(tr, severity));
            ui.text(x, base, style(Face::BodyItalic, 14.0, muted()), Align::Left, &place);
        }
    }

    if let Some(table) = hud.table.as_ref().filter(|_| ui.narrow()) {
        draw_seats(ui, tr, table, ui.w * 0.45, ui.w - 16.0, 72.0);
    }

    // The combo: the ladder down the side on a wide window, one line on a phone.
    let combo = |tr: &Tr| {
        let heat = heat_name(tr, hud.heat);
        let combo = tr.t("Combo").to_uppercase();
        if heat.is_empty() { combo } else { format!("{combo} · {}", heat.to_uppercase()) }
    };
    if ui.narrow() || short {
        if hud.combo > 0 && !short {
            let used = ui.text(16.0, 72.0, style(Face::SansBold, 22.0, ink()), Align::Left, &hud.combo.to_string());
            let used = used + 8.0 + ui.text(24.0 + used, 72.0, style(Face::Sans, 13.0, muted()).spaced(0.06), Align::Left, &combo(tr));
            ui.text(28.0 + used, 72.0, style(Face::SansBold, 15.0, gold()), Align::Left, &format!("×{}", hud.multiplier));
        }
    } else {
        let (top, bottom) = (ui.h * 0.27, ui.h * 0.58);
        let max = hud.ladder.last().map_or(1, |l| l.1).max(1) as f32;
        ui.fill(Rect::new(24.0, top, 1.0, bottom - top), line());
        let reached = (hud.combo as f32 / max).min(1.0) * (bottom - top);
        ui.fill(Rect::new(23.0, bottom - reached, 3.0, reached), srgb(120, 214, 190, 255));
        for (tier, from) in &hud.ladder {
            let y = bottom - (*from as f32 / max) * (bottom - top);
            let on = hud.tier == *tier;
            ui.fill(Rect::new(20.0, y, 9.0, 1.0), if on { gold() } else { muted() });
            ui.text(38.0, y + 4.0, style(Face::Body, 11.5, if on { gold() } else { muted() }).spaced(0.1), Align::Left, &tier_name(tr, tier).to_uppercase());
        }
        if hud.combo > 0 {
            let used = ui.text(20.0, bottom + 42.0, style(Face::Title, 30.0, ink()), Align::Left, &hud.combo.to_string());
            ui.text(28.0 + used, bottom + 41.0, style(Face::Body, 11.5, ink()).spaced(0.08), Align::Left, &combo(tr));
            ui.text(20.0, bottom + 68.0, style(Face::Title, 21.0, gold()), Align::Left, &format!("×{}", hud.multiplier));
        }
    }

    if let Some(ms) = live.memorize_ms {
        let y = if short { 36.0 } else if ui.narrow() { 104.0 } else { 76.0 };
        let head = format!("{} · {}", tr.t("Memorize"), (ms / 1000.0).ceil() as u32);
        ui.text(ui.w / 2.0, y, style(Face::Title, if short { 22.0 } else { 30.0 }, ink()), Align::Center, &head);
        if !short && !ui.narrow() {
            ui.text(ui.w / 2.0, y + 21.0, style(Face::BodyItalic, 14.0, muted()), Align::Center, tr.t("Start the floor early and bank chain momentum"));
        }
    }

    if let Some(table) = &hud.table {
        let board = board_area(ui, hud);
        draw_handoff(ui, tr, table, board);
    }
    dock(ui, tr, hud, live);
}

fn dock(ui: &mut Ui<Press>, tr: &Tr, hud: &Hud, live: &Live) {
    let columns = dock_columns(ui);
    let count = hud.tools.len() + 1;
    let rows = count.div_ceil(columns);
    let top = ui.h - 10.0 - rows as f32 * CELL.1;
    // The last command's words, fading; while a tool waits for its card or its choice, what it waits for.
    let words = if live.armed.is_some() { 255.0 } else { (1.0 - (live.message_age_ms - 3200.0) / 600.0).clamp(0.0, 1.0) * 255.0 };
    let line_y = top - 10.0;
    if !live.message.is_empty() && words > 0.0 {
        let mut s = style(Face::Body, 14.0, ink());
        s.color[3] = words as u8;
        // A long line takes two or three on a phone, growing up from the dock.
        let (px, room) = ((s.size * ui.scale).round() as u32, ui.w - 24.0);
        let lines = ui.fonts.wrap(s.face, px, room * ui.scale, &tr.say(live.message));
        for (i, line) in lines.iter().rev().enumerate() {
            ui.text(ui.w / 2.0, line_y - i as f32 * 19.0, s, Align::Center, line);
        }
    }
    if !live.choices.is_empty() {
        let w = ((ui.w - 24.0) / live.choices.len() as f32 - 8.0).min(130.0);
        let mut x = (ui.w - live.choices.len() as f32 * (w + 8.0) + 8.0) / 2.0;
        for (id, name) in live.choices {
            ui.button(Rect::new(x, line_y - 62.0, w, 40.0), name, Some(Press::Choice(id.clone())));
            x += w + 8.0;
        }
    }
    let pressable = hud.status == "playing" || hud.status == "resolving" || hud.status == "memorize";
    for i in 0..count {
        let row = i / columns;
        let in_row = if row + 1 == rows { count - row * columns } else { columns };
        // Right-aligned as the game's dock is on a wide window, centred on a phone.
        let start = if ui.narrow() { (ui.w - in_row as f32 * CELL.0) / 2.0 } else { ui.w - 14.0 - in_row as f32 * CELL.0 };
        let r = Rect::new(start + (i % columns) as f32 * CELL.0, top + row as f32 * CELL.1, CELL.0, CELL.1);
        let Some(view) = hud.tools.get(i) else {
            let lit = ui.press(r, Press::Pause);
            ui.stroke(r.inset(3.0), 4.0, 1.0, gold());
            let color = if lit { ink() } else { gold() };
            for bar in 0..3 {
                ui.fill(Rect::new(r.cx() - 8.0, r.y + 14.0 + bar as f32 * 5.0, 16.0, 1.5), color);
            }
            ui.label(Rect::new(r.x + 6.0, r.y + 33.0, r.w - 12.0, 12.0), style(Face::Body, 10.0, color).spaced(0.08), &tr.t("Pause").to_uppercase());
            continue;
        };
        let armed = live.armed == Some(view.tool);
        let on = view.enabled && pressable;
        let lit = on && ui.press(r, Press::Tool(view.tool));
        let color = if armed || lit { gold() } else if on { ink() } else { faint() };
        if armed {
            ui.stroke(r.inset(3.0), 4.0, 1.5, gold());
        }
        let (icon, name) = tool_face(tr, view.tool);
        ui.icon(Rect::new(r.cx() - 10.0, r.y + 9.0, 20.0, 20.0), "glyph", icon, color);
        ui.label(Rect::new(r.x + 3.0, r.y + 33.0, r.w - 6.0, 12.0), style(Face::Body, 10.0, color).spaced(0.06), &name.to_uppercase());
        if let Some(count) = view.count {
            ui.text(r.right() - 8.0, r.y + 14.0, style(Face::SansBold, 11.0, if on { gold() } else { faint() }), Align::Right, &count.to_string());
        }
    }
}

pub fn draw_pause(ui: &mut Ui<Press>, tr: &Tr, hud: &Hud) {
    sheet::dim(ui, 190);
    let r = sheet::panel(ui, 360.0, 430.0).inset(24.0);
    ui.text(r.cx(), r.y + 30.0, style(Face::Title, 34.0, ink()), Align::Center, tr.t("Paused"));
    ui.text(r.cx(), r.y + 56.0, style(Face::BodyItalic, 15.0, muted()), Align::Center, &tr.f("Floor {0}", &[&hud.floor.to_string()]));
    let mut y = r.y + 80.0;
    let choices = [
        (tr.t("Resume"), Press::Resume),
        (tr.t("Inventory"), Press::Open(Page::Inventory)),
        (tr.t("Codex"), Press::Open(Page::Codex)),
        (tr.t("Settings"), Press::Settings),
        (tr.t("Save and leave"), Press::SaveAndLeave),
        (tr.t("Abandon run"), Press::Abandon),
    ];
    let step = (r.bottom() - y) / choices.len() as f32;
    for (name, press) in choices {
        ui.button(Rect::new(r.x, y, r.w, step - 8.0), name, Some(press));
        y += step;
    }
}

/// The floor's end on a floor with no stop: what it paid, the doors, and the way down.
pub fn draw_clear(ui: &mut Ui<Press>, tr: &Tr, hud: &Hud) {
    sheet::dim(ui, 150);
    let stacked = ui.narrow();
    let doors = hud.doors.len();
    let door_h = if ui.short() { 62.0 } else { 86.0 };
    let doors_h = if doors == 0 { 0.0 } else if stacked { doors as f32 * (door_h + 10.0) + 30.0 } else { door_h + 40.0 };
    let r = sheet::panel(ui, 680.0, 190.0 + doors_h).inset(22.0);
    ui.label(Rect::new(r.x, r.y, r.w, 40.0), style(Face::Title, 34.0, ink()), &tr.f("Floor {0} cleared", &[&hud.floor.to_string()]));
    let words = format!("+{} {}", tr.number(hud.gold_earned), tr.t("gold"));
    ui.text(r.cx(), r.y + 66.0, style(Face::Body, 16.0, gold()), Align::Center, &words);
    if doors > 0 {
        let mut y = r.y + 100.0;
        ui.text(r.cx(), y, style(Face::Body, 12.0, muted()).spaced(0.16), Align::Center, &tr.t("Choose your next arena").to_uppercase());
        y += 14.0;
        let w = if stacked { r.w } else { (r.w - 12.0 * (doors as f32 - 1.0)) / doors as f32 };
        for (i, (realm, severity, second)) in hud.doors.iter().enumerate() {
            let at = if stacked { Rect::new(r.x, y + i as f32 * (door_h + 10.0), w, door_h) } else { Rect::new(r.x + i as f32 * (w + 12.0), y, w, door_h) };
            let chosen = hud.door == Some(i);
            let lit = ui.press(at, Press::Door(i));
            let [cr, cg, cb] = match realm.as_str() {
                "frost" => [38, 66, 86],
                "ember" => [92, 40, 22],
                "tide" => [18, 62, 74],
                "storm" => [58, 50, 92],
                _ => [34, 70, 40],
            };
            ui.round(at, 6.0, srgb(cr, cg, cb, if lit || chosen { 255 } else { 170 }));
            ui.stroke(at, 6.0, if chosen { 2.0 } else { 1.0 }, if chosen { gold() } else { line() });
            let name = match second {
                Some(second) => format!("{} · {}", realm_name(tr, realm), realm_name(tr, second)),
                None => realm_name(tr, realm).to_string(),
            };
            ui.label(Rect::new(at.x + 8.0, at.cy() - 26.0, at.w - 16.0, 24.0), style(Face::Title, 21.0, ink()), &name);
            ui.label(Rect::new(at.x + 8.0, at.cy() + 4.0, at.w - 16.0, 18.0), style(Face::BodyItalic, 14.0, muted()), severity_name(tr, severity));
        }
    }
    let last = hud.table.is_some() && f64::from(hud.floor) >= md_core::pass_and_play_rules::PASS_AND_PLAY_FLOORS;
    let on = if last { tr.t("Final scores").to_string() } else { format!("{} {}", tr.t("Descend to floor"), hud.floor + 1) };
    ui.button(Rect::new(r.cx() - 120.0, r.bottom() - 46.0, 240.0, 46.0), &on, Some(Press::Descend));
}

/// The Warden felled (`WARDEN_CHOICE_COPY`): the win ends the run, Endless carries the same run on.
pub fn draw_warden(ui: &mut Ui<Press>, tr: &Tr) {
    sheet::dim(ui, 150);
    let words = tr.t("The Descent is won. End the run here, or go on into Endless: the acts come round again, shorter each time, and the run is recorded when it ends.");
    let body = style(Face::Body, 16.0, ink());
    let w = 560.0f32.min(ui.w - 24.0) - 44.0;
    let words_h = ui.line_count(body, w, words) as f32 * body.size * 1.5;
    let buttons_h = if ui.narrow() { 102.0 } else { 46.0 };
    let r = sheet::panel(ui, w + 44.0, 44.0 + 72.0 + words_h + 18.0 + buttons_h).inset(22.0);
    ui.label(Rect::new(r.x, r.y, r.w, 40.0), style(Face::Title, 34.0, gold()), tr.t("The Warden falls"));
    ui.paragraph(r.x, r.y + 72.0, r.w, body, Align::Center, words);
    let (win, on) = if ui.narrow() {
        (Rect::new(r.x, r.bottom() - 102.0, r.w, 46.0), Rect::new(r.x, r.bottom() - 46.0, r.w, 46.0))
    } else {
        let half = (r.w - 12.0) / 2.0;
        (Rect::new(r.x, r.bottom() - 46.0, half, 46.0), Rect::new(r.x + half + 12.0, r.bottom() - 46.0, half, 46.0))
    };
    ui.button(win, tr.t("Take the win"), Some(Press::Descend));
    ui.button(on, tr.t("Descend into Endless"), Some(Press::Endless));
}
