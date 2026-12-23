//! Memory Dungeon's rules in Rust (`docs/rust-rewrite/PLAN.md`). Phase 1: ported from `src/shared` function by
//! function, proved against the TypeScript rules by `md-parity`.
//!
//! Every entry point takes a run and returns the next run, as the TS functions do. A run in a state the port does not
//! cover yet (a mutator, a relic, a trait it has not learnt) is refused with `Unsupported(feature)`: the port never
//! guesses.

pub mod authored_floors;
pub mod board_build_rules;
pub mod board_fold_rules;
pub mod board_layers_rules;
pub mod board_tile_generation_rules;
pub mod boss_reward_rules;
pub mod carve_rules;
pub mod chain_tier_rules;
pub mod chunk_break_rules;
pub mod colossus_rules;
pub mod combo_heat_perks;
pub mod combo_heat_rules;
pub mod combo_pay_rules;
pub mod common;
pub mod descent_length_rules;
pub mod dread_composition_rules;
pub mod dread_rules;
pub mod element_alchemy_rules;
pub mod element_cast_feedback;
pub mod element_ground_rules;
pub mod element_group_rules;
pub mod element_resonance_match_rules;
pub mod element_resonance_rules;
pub mod elemental_loot_rules;
pub mod endless_rent_rules;
pub mod ffi;
pub mod flip;
pub mod floor_clear_momentum_bonus_rules;
pub mod floor_clear_transition;
pub mod floor_curio_rules;
pub mod floor_mutator_schedule;
pub mod floor_par;
pub mod hold_rules;
pub mod i18n_en;
pub mod jsmath;
pub mod learned_rule_rules;
pub mod level_clear_rules;
pub mod mask_rules;
pub mod match_claim_rules;
pub mod match_resolution;
pub mod match_rule_rules;
pub mod match_turn_rules;
pub mod miss_bank;
pub mod next_floor_run_state_rules;
pub mod next_floor_transition_rules;
pub mod pair_curve;
pub mod pass_and_play_rules;
pub mod powers;
pub mod rarity_rank_rules;
pub mod realm_carryover_rules;
pub mod realm_hold_policy;
pub mod realm_rules;
pub mod realm_weather_rules;
pub mod relic_pool;
pub mod relic_pool_kindling;
pub mod relic_streak_rules;
pub mod reprise_rules;
pub mod resolve;
pub mod rng;
pub mod run_creation_rules;
pub mod run_relic_rules;
pub mod run_signature_rules;
pub mod run_store_rules;
pub mod scarce_gold_rules;
pub mod scoring_rules;
pub mod secondary_objective_rules;
pub mod secondary_objectives;
pub mod session_stats_rules;
pub mod shifting_spotlight_rules;
pub mod sleeper_rules;
pub mod snowball_relic_rules;
pub mod spiral_rules;
pub mod state;
pub mod stop_choice_rules;
pub mod stop_shelf_catalog;
pub mod study;
pub mod flurry_rules;
pub mod combo_cash_in_rules;
pub mod realm_charges;
pub mod crucible_rules;
pub mod trait_charge_rules;
pub mod relic_evolution_rules;
pub mod automatic_camp_rules;
pub mod misers_purse_rules;
pub mod tile_identity;
pub mod tile_suit_rules;
pub mod tile_symbol_catalog;
pub mod tile_trait_rules;
pub mod turn_match_board_resolution_rules;
pub mod wanderer_rules;
pub mod warden_rules;
pub mod relic_ban_rules;
pub mod starting_kit_rules;
pub mod zone_rules;
pub mod board_layout_rules;
pub mod board_turn_event_facts;
pub mod final_pair_rules;
pub mod floor_curio_greeting_rules;
pub mod gameplay_commands;
pub mod gameplay_core;
pub mod gameplay_journal;
pub mod run_timer_rules;
pub mod store_offer_rules;
pub mod store_text_catalog;

use serde::Deserialize;
pub use run_creation_rules::CreateRunOptions;
pub use state::RunState;

/// `createNewRun(bestScore, options)` for the options `CreateRunOptions` carries: a run from its seed.
pub fn create_run(options: &CreateRunOptions) -> Step {
    Ok(run_creation_rules::create_new_run(options)?)
}

/// What a step of play is: the soak's actions and the test hall's steps, in one vocabulary.
#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "do", rename_all = "camelCase")]
pub enum Action {
    Study,
    Flip {
        #[serde(rename = "tileId")]
        tile_id: String,
    },
    Resolve,
    Descend,
    /// The test hall's `advance` step: `advanceToNextLevel` on a cleared floor.
    Advance,
    Shuffle,
    Bomb {
        #[serde(rename = "tileId")]
        tile_id: Option<String>,
    },
    Peek {
        #[serde(rename = "tileId")]
        tile_id: String,
    },
    Buy {
        #[serde(alias = "item")]
        id: String,
    },
    /// The test hall's turn steps: every named card flipped (one already up is the turn's own), then resolved.
    Match {
        #[serde(rename = "pairKey")]
        pair_key: String,
    },
    Miss {
        a: String,
        b: String,
    },
    /// The test hall's `clear` step: every real pair whose halves can all be turned, matched in board order.
    Clear,
    /// The test hall's `missAny` step: the first two turnable cards of different pairs, turned and resolved.
    MissAny,
    /// The test hall's `hold`, `reprise` and `ignite` steps (the soak names them as `raw` labels).
    /// The test hall's `three` steps (`match-rule-rules.ts`).
    Three {
        #[serde(default)]
        miss: bool,
    },
    #[serde(rename = "three-out-of-order")]
    ThreeOutOfOrder,
    /// The stop's reroll (`rerollStopShelf`).
    Reroll,
    Crucible,
    StillBell,
    Sweep {
        #[serde(rename = "trait")]
        trait_kind: String,
    },
    #[serde(rename = "sweep-refused")]
    SweepRefused {
        #[serde(rename = "trait")]
        trait_kind: String,
    },
    Inscribe {
        #[serde(rename = "tileId")]
        tile_id: String,
        #[serde(rename = "trait")]
        trait_kind: String,
    },
    #[serde(rename = "inscribe-refused")]
    InscribeRefused {
        #[serde(rename = "tileId")]
        tile_id: String,
        #[serde(rename = "trait")]
        trait_kind: String,
    },
    StormGlass,
    CashIn,
    /// The hall's `flurry` step: two presses in the study.
    Flurry {
        a: String,
        b: String,
    },
    /// The soak's study with Flurry grabs, by the cards it turned.
    StudyFlurry {
        presses: Vec<String>,
        /// An odd last press whose card stays held into play (the next press was refused), not a wrong tap.
        #[serde(default)]
        held: bool,
    },
    MatchAnchor,
    MatchOther,
    Hold,
    /// The test hall's `release` step (the soak's `raw` `release`).
    Release,
    Reprise,
    /// The Zone's flip (the soak's `zone-flip`, named by the recorder) and its resolve.
    ZoneFlip {
        #[serde(rename = "tileId")]
        tile_id: String,
    },
    ZoneResolve,
    /// The test hall's `carve` step.
    Carve {
        direction: String,
    },
    /// The test hall's `pin` step: `togglePinnedTile`.
    Pin {
        #[serde(rename = "tileId")]
        tile_id: String,
    },
    Ignite,
    Turn {
        a: String,
        b: String,
    },
    Undo,
    GoOn,
    Swap {
        a: String,
        b: String,
    },
    RowShuffle {
        row: usize,
    },
    Flash,
    Greet,
    TakePurse,
    /// The hall's set-aside step: the first relic on the stop's shelf that can be set aside and is not held.
    /// `chooseRealmDoor`: the door walked through at a floor clear, by its place.
    Travel {
        door: usize,
    },
    Fuse {
        fusion: String,
    },
    #[serde(rename = "set-aside")]
    SetAside,
    /// The hall's buy-shelf-relic step: the first relic on the shelf that can be bought, one that grows first.
    #[serde(rename = "buy-shelf-relic")]
    BuyShelfRelic,
    Sell {
        relic: String,
    },
    Wild {
        #[serde(rename = "tileId")]
        tile_id: String,
    },
    MatchBurning,
    Evolve {
        recipe: String,
    },
    Meteor {
        #[serde(rename = "tileId")]
        tile_id: String,
    },
    Gambit {
        a: String,
        b: String,
        third: String,
    },
    /// A soak action the recorder could not name by a command (`label` is the soak's own).
    Raw {
        label: String,
    },
    /// Anything else the corpus holds; the port names it and refuses it.
    #[serde(other)]
    Other,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Refusal {
    /// A rule or an action the port has not covered yet.
    Unsupported(String),
}

pub type Step = Result<RunState, Refusal>;

pub(crate) fn unsupported<T>(feature: &str) -> Result<T, String> {
    Err(feature.to_string())
}

impl From<String> for Refusal {
    fn from(feature: String) -> Self {
        Refusal::Unsupported(feature)
    }
}

/// The rules versions md-core plays: 127, which the game ships, and the older versions the test-hall rooms are pinned
/// to (the owner's call, 2026-12-20: port the old rules, leave the rooms). A version joins once the parity corpus plays
/// at least one of its actions through md-core and none differs (`PARITY_ANY_RULES=1` measures one outside the list).
/// The corpus proves the branches its rooms reach; an old branch no room reaches stays unchecked.
pub const SUPPORTED_RULES: &[u32] = &[51, 54, 66, 84, 92, 99, 100, 102, 103, 106, 107, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 122, 123, 124, 126, 127];

/// Plays one action on the run.
pub fn apply(run: &RunState, action: &Action) -> Step {
    if !SUPPORTED_RULES.contains(&run.rules()) {
        return Err(Refusal::Unsupported(format!("rules_version.{}", run.rules())));
    }
    apply_any_rules(run, action)
}

/// `apply` without the rules-version gate, for the parity harness to measure a version before it joins
/// `SUPPORTED_RULES`. Not for play: a version outside the list may read a branch md-core has not ported.
pub fn apply_any_rules(run: &RunState, action: &Action) -> Step {
    match action {
        Action::Study => study::finish_memorize_phase(run),
        Action::Flip { tile_id } => flip::flip_tile(run, tile_id),
        Action::Resolve => resolve::resolve_board_turn(run),
        Action::Match { pair_key } => resolve::play_match_step(run, pair_key),
        Action::Clear => resolve::play_clear_step(run),
        Action::MissAny => resolve::play_miss_any_step(run),
        Action::Pin { tile_id } => powers::toggle_pinned_tile(run, tile_id),
        Action::Carve { direction } => Ok(carve_rules::carve(run, direction)?),
        Action::ZoneFlip { tile_id } => Ok(zone_rules::zone_flip_tile(run, tile_id)?),
        Action::ZoneResolve => Ok(zone_rules::resolve_zone(run)?),
        Action::Release => Ok(hold_rules::release_hold(run)?.unwrap_or_else(|| run.clone())),
        Action::Three { miss } => resolve::play_three_step(run, *miss),
        Action::ThreeOutOfOrder => resolve::play_three_out_of_order_step(run),
        Action::MatchAnchor => resolve::play_match_anchor_step(run),
        Action::MatchOther => resolve::play_match_other_step(run),
        Action::Flurry { a, b } => flurry_rules::flurry_step(run, a, b),
        Action::StudyFlurry { presses, held } => flurry_rules::study_with_presses(run, presses, *held),
        Action::Sweep { trait_kind } => {
            let swept = trait_charge_rules::apply_sweep(run, trait_kind)?;
            if swept == *run { Err(Refusal::Unsupported("hall.turn_refused".into())) } else { Ok(swept) }
        }
        Action::SweepRefused { trait_kind } => {
            if trait_charge_rules::sweep_blocked(run, trait_kind) { Ok(run.clone()) } else { Err(Refusal::Unsupported("hall.turn_refused".into())) }
        }
        Action::Inscribe { tile_id, trait_kind } => {
            let inscribed = trait_charge_rules::apply_inscribe(run, tile_id, trait_kind);
            if inscribed == *run { Err(Refusal::Unsupported("hall.turn_refused".into())) } else { Ok(inscribed) }
        }
        Action::InscribeRefused { tile_id, trait_kind } => {
            if trait_charge_rules::inscribe_blocked(run, tile_id, trait_kind) { Ok(run.clone()) } else { Err(Refusal::Unsupported("hall.turn_refused".into())) }
        }
        Action::StillBell => realm_charges::apply_still_bell(run).ok_or_else(|| Refusal::Unsupported("hall.turn_refused".into())),
        Action::StormGlass => realm_charges::apply_storm_glass(run).ok_or_else(|| Refusal::Unsupported("hall.turn_refused".into())),
        Action::CashIn => Ok(combo_cash_in_rules::cash_in_combo(run)),
        Action::Crucible => crucible_rules::crucible_step(run),
        Action::Reroll => Ok(run_store_rules::reroll_stop_shelf(run)?.unwrap_or_else(|| run.clone())),
        Action::Hold => Ok(hold_rules::start_hold(run)?),
        Action::Reprise => Ok(reprise_rules::reprise(run)?),
        Action::Ignite => Ok(zone_rules::ignite_zone(run)?),
        Action::Evolve { recipe } => relic_evolution_rules::apply_evolution(run, recipe).ok_or_else(|| Refusal::Unsupported("hall.turn_refused".into())),
        // The hall plays these as the game does: a refused one hands the run back unchanged.
        Action::Swap { a, b } => powers::apply_tile_swap(run, a, b),
        Action::RowShuffle { row } => powers::apply_region_shuffle(run, *row),
        Action::Greet => {
            let greeted = powers::greet_floor_curio(run);
            if greeted == *run { Err(Refusal::Unsupported("hall.turn_refused".into())) } else { Ok(greeted) }
        }
        Action::Flash => Ok(powers::apply_flash_pair(run)),
        Action::GoOn => {
            if run.status == "resolving" && run.board.as_ref().is_some_and(|b| b.flipped_tile_ids.len() == 2) {
                resolve::resolve_board_turn(run)
            } else {
                Err(Refusal::Unsupported("hall.turn_refused".into()))
            }
        }
        Action::TakePurse => misers_purse_rules::take_misers_purse(run, None).ok_or_else(|| Refusal::Unsupported("hall.turn_refused".into())),
        Action::Travel { door } => Ok(realm_rules::choose_realm_door(run, *door)),
        Action::Fuse { fusion } => snowball_relic_rules::apply_fusion(run, fusion).ok_or_else(|| Refusal::Unsupported("hall.turn_refused".into())),
        Action::SetAside => stop_choice_rules::hall_set_aside(run).ok_or_else(|| Refusal::Unsupported("hall.turn_refused".into())),
        Action::BuyShelfRelic => run_store_rules::buy_shelf_relic(run)
            .map_err(Refusal::Unsupported)?
            .ok_or_else(|| Refusal::Unsupported("hall.turn_refused".into())),
        Action::Sell { relic } => misers_purse_rules::sell_relic(run, relic).ok_or_else(|| Refusal::Unsupported("hall.turn_refused".into())),
        Action::Wild { tile_id } => {
            let joker = run.board.as_ref().and_then(|b| b.tiles.iter().find(|t| t.pair_key == common::WILD_PAIR_KEY && t.state == "hidden")).map(|t| t.id.clone());
            match joker {
                Some(joker) => resolve::play_whole_turn(run, &[joker, tile_id.clone()]),
                None => Err(Refusal::Unsupported("hall.turn_refused".into())),
            }
        }
        Action::MatchBurning => {
            let tiles = run.board.as_ref().map(|b| b.tiles.clone()).unwrap_or_default();
            let free = |t: &state::Tile| t.state == "hidden" && !resolve::is_tile_flip_blocked(t);
            let burning = tiles.iter().find(|t| {
                free(t) && t.rest.get("fuse").is_some_and(|v| !v.is_null()) && tiles.iter().any(|p| p.id != t.id && p.pair_key == t.pair_key && free(p))
            });
            match burning {
                Some(t) => resolve::play_match_step(run, &t.pair_key.clone()),
                None => Err(Refusal::Unsupported("hall.turn_refused".into())),
            }
        }
        Action::Undo => {
            let undone = powers::cancel_resolving_with_undo(run);
            if undone == *run { Err(Refusal::Unsupported("hall.turn_refused".into())) } else { Ok(undone) }
        }
        Action::Meteor { tile_id } => {
            let struck = powers::call_meteor(run, tile_id)?;
            if struck == *run { Err(Refusal::Unsupported("hall.turn_refused".into())) } else { Ok(struck) }
        }
        Action::Gambit { a, b, third } => resolve::play_whole_turn(run, &[a.clone(), b.clone(), third.clone()]),
        Action::Miss { a, b } | Action::Turn { a, b } => resolve::play_whole_turn(run, &[a.clone(), b.clone()]),
        // The soak's descend and the hall's advance are both `advanceToNextLevel`.
        Action::Descend | Action::Advance => Ok(next_floor_transition_rules::advance_to_next_level(run)?),
        Action::Shuffle => powers::apply_shuffle(run),
        Action::Bomb { tile_id: Some(tile_id) } => powers::apply_bomb(run, tile_id),
        // The hall's bomb names no card: it is aimed at the one face up (`bombTargetTileId`).
        Action::Bomb { tile_id: None } => match powers::bomb_target_tile_id(run) {
            Some(target) => powers::apply_bomb(run, &target),
            None => Err(Refusal::Unsupported("hall.turn_refused".into())),
        },
        Action::Peek { tile_id } => powers::apply_peek(run, tile_id),
        Action::Buy { id } => Ok(run_store_rules::buy_store_item(run, id)?.unwrap_or_else(|| run.clone())),
        Action::Raw { label } => match label.split_once(':').unwrap_or((label.as_str(), "")) {
            ("hold", "") => Ok(hold_rules::start_hold(run)?),
            ("release", "") => Ok(hold_rules::release_hold(run)?.unwrap_or_else(|| run.clone())),
            ("reprise", "") => Ok(reprise_rules::reprise(run)?),
            ("ignite", "") => Ok(zone_rules::ignite_zone(run)?),
            ("storm-glass", "") => Ok(realm_charges::apply_storm_glass(run).unwrap_or_else(|| run.clone())),
            ("still-bell", "") => Ok(realm_charges::apply_still_bell(run).unwrap_or_else(|| run.clone())),
            ("sweep", trait_kind) => trait_charge_rules::apply_sweep(run, trait_kind),
            ("inscribe", arg) => match arg.rsplit_once(':') {
                Some((tile_id, trait_kind)) => Ok(trait_charge_rules::apply_inscribe(run, tile_id, trait_kind)),
                None => Err(Refusal::Unsupported("raw.inscribe".into())),
            },
            ("evolve", id) => Ok(relic_evolution_rules::apply_evolution(run, id).unwrap_or_else(|| run.clone())),
            ("take-purse", "") => Ok(misers_purse_rules::soak_take_misers_purse(run).unwrap_or_else(|| run.clone())),
            ("sell", id) => Ok(misers_purse_rules::sell_relic(run, id).unwrap_or_else(|| run.clone())),
            ("crucible", "") => crucible_rules::crucible_step(run),
            ("cash in", "") => Ok(combo_cash_in_rules::cash_in_combo(run)),
            ("reroll", "") => Ok(run_store_rules::reroll_stop_shelf(run)?.unwrap_or_else(|| run.clone())),
            // `descendIntoEndless` (`warden-rules.ts`): past the Warden, the same run goes on into Endless.
            ("endless", "") => Ok(warden_rules::descend_into_endless(run)),
            // `endRunAfterWardenClear`: the win taken instead.
            ("take-win", "") => Ok(warden_rules::end_run_after_warden_clear(run).unwrap_or_else(|| run.clone())),
            ("setaside", id) => Ok(stop_choice_rules::set_aside_relic(run, id).unwrap_or_else(|| run.clone())),
            (head, _) => Err(Refusal::Unsupported(format!("raw.{head}"))),
        },
        Action::Other => Err(Refusal::Unsupported("action.other".into())),
    }
}
