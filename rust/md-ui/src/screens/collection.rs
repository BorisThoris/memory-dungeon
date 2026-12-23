//! The Collection (`CollectionScreen.tsx`): what the save has earned, what it may wear, and the relics it keeps off the
//! store's shelf.

use super::archive::{self, Card, Frame};
use super::{MenuPress, Press};
use crate::archive_model::{self as model, Ban};
use crate::data::archive_text::{BANNABLE, BAN_CAP, COSMETICS, FEATS, HONORS};
use crate::data::run_end_text::ACHIEVEMENTS;
use crate::ui::Ui;
use crate::Tr;
use md_platform::SaveData;

pub struct Collection<'a> {
    pub save: &'a SaveData,
    pub section: &'a str,
    pub listing: bool,
    pub scroll: f32,
}

/// (id, name, what one card is called)
const SECTIONS: [(&str, &str, &str); 6] = [
    ("achievements", "Achievements", "Achievement"),
    ("feats", "Feats", "Feat"),
    ("honors", "Honors", "Honor"),
    ("cosmetics", "Cosmetics", "Cosmetic"),
    ("upgrades", "Upgrades", "Permanent upgrade"),
    ("relics", "Relics", "Store relic"),
];

fn cards(tr: &Tr, save: &SaveData, section: usize) -> Vec<Card> {
    let (id, _, kicker) = SECTIONS[section];
    let kicker = tr.t(kicker).to_string();
    let earned = |title: &str, words: String, lit: bool| Card {
        kicker: kicker.clone(),
        title: tr.say(title),
        words,
        status: tr.t(if lit { "Earned" } else { "Locked" }).to_string(),
        lit,
        press: None,
    };
    match id {
        "achievements" => ACHIEVEMENTS.iter().map(|(id, name, how)| earned(name, tr.say(how), model::earned(save, id))).collect(),
        "feats" => FEATS.iter().map(|(tag, name, how, opens)| earned(name, format!("{} {}", tr.say(how), tr.say(opens)), model::unlocked(save, tag))).collect(),
        "honors" => HONORS.iter().map(|(tag, name, how)| earned(name, tr.say(how), model::unlocked(save, tag))).collect(),
        "cosmetics" => COSMETICS
            .iter()
            .map(|item| {
                let owned = model::owned(save, item);
                let worn = model::worn(save, item.slot).is_some_and(|worn| worn.id == item.id);
                Card {
                    kicker: kicker.clone(),
                    title: tr.say(item.label),
                    words: if owned { tr.say(item.words) } else { tr.f("{0} Earned by {1}.", &[&tr.say(item.words), &tr.say(item.from)]) },
                    status: tr.t(if worn { "Equipped" } else if owned { "Owned" } else { "Locked" }).to_string(),
                    lit: owned,
                    press: (owned && !worn).then_some(Press::Menu(MenuPress::Wear(item.id))),
                }
            })
            .collect(),
        "upgrades" => {
            let done = model::best_no_powers(save).min(8).to_string();
            let words = tr.t("Future permanent upgrade slot; visible for planning but locked until the balance pass ships.");
            vec![Card {
                kicker,
                title: tr.t("Scholar Prep Slot").to_string(),
                words: tr.f("{0} Reward: {1}.", &[words, tr.t("Future pre-run assist slot")]),
                status: tr.f("{0}/{1} · {2} marks", &[&done, "8", "12"]),
                lit: false,
                press: None,
            }]
        }
        _ => {
            let bans = model::bans(save);
            BANNABLE
                .iter()
                .map(|relic| {
                    let ban = model::ban_state(&bans, relic.id);
                    Card {
                        kicker: kicker.clone(),
                        title: tr.say(relic.name),
                        words: tr.say(relic.words),
                        status: match ban {
                            Ban::Banned => tr.t("Banned").to_string(),
                            Ban::Full => tr.f("Ban list full ({0})", &[&BAN_CAP.to_string()]),
                            Ban::KeepsItsRarity => tr.t("Keeps its rarity").to_string(),
                            Ban::Open => match relic.rarity {
                                "rare" => tr.t("Rare"),
                                "uncommon" => tr.t("Uncommon"),
                                _ => tr.t("Common"),
                            }
                            .to_string(),
                        },
                        lit: ban == Ban::Banned,
                        press: matches!(ban, Ban::Banned | Ban::Open).then_some(Press::Menu(MenuPress::Ban(relic.id))),
                    }
                })
                .collect()
        }
    }
}

pub fn draw(ui: &mut Ui<Press>, tr: &Tr, page: &Collection) -> f32 {
    let at = SECTIONS.iter().position(|s| s.0 == page.section).unwrap_or(0);
    let mut shown = Vec::new();
    let mut note = String::new();
    let mut sections = Vec::new();
    for (i, (id, name, _)) in SECTIONS.into_iter().enumerate() {
        let cards = cards(tr, page.save, i);
        let (lit, all) = (cards.iter().filter(|card| card.lit).count().to_string(), cards.len().to_string());
        let relics = id == "relics";
        let cap = BAN_CAP.to_string();
        let badge = if relics { tr.f("{0}/{1} banned", &[&lit, &cap]) } else { format!("{lit}/{all}") };
        if i == at {
            note = if relics {
                tr.f("{0} of {1} relics banned from the shelf. Press a relic to ban it or lift its ban; the next run you start keeps the list.", &[&lit, &cap])
            } else {
                let marks = tr.plural(model::honor_marks(page.save).into(), "{0} honor mark", "{0} honor marks");
                let kept = tr.t(if id == "achievements" { "these are saved on this device." } else { "everything here is stored on this device." });
                tr.f("{0} of {1} {2} · {3} · {4}", &[&lit, &all, &tr.t(name).to_lowercase(), &marks, kept])
            };
            shown = cards;
        }
        sections.push((id, tr.t(name).to_string(), badge));
    }
    let frame = Frame { title: "Collection", note, sections, current: SECTIONS[at].0, listing: page.listing, scroll: page.scroll };
    archive::frame(ui, tr, &frame, |ui, x, y, w| archive::cards(ui, x, y, w, 230.0, shown))
}
