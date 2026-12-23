//! Steam at launch (`prepareSteamBeforeReady`, `build-identity.ts`). It is asked before the window opens, so its overlay
//! can hook the graphics device; the player's `Keeper` then takes the connection over. The test player, the bench and a
//! build without the `steam` feature never touch it.

use crate::platform::{log, Config};
use md_platform::steam::{relaunches_through_steam, Steam};
use md_platform::steam_rules::parse_app_id;
use std::cell::RefCell;

thread_local!(static CONNECTED: RefCell<Option<Steam>> = const { RefCell::new(None) });

/// A packaged game carries its id and nothing in the player's environment changes it. A development build reads
/// `STEAM_APP_ID` when it starts. Without one, Steam supplies the id of the game it started.
fn app_id() -> Option<u32> {
    if cfg!(feature = "packaged") {
        return option_env!("STEAM_APP_ID").and_then(parse_app_id);
    }
    std::env::var("STEAM_APP_ID").ok().and_then(|id| parse_app_id(&id))
}

/// Steam's library asks for a relaunch even where Steam is not installed (seen on Linux, 2026-12-23), and the game would
/// only close. Linux's library starts Steam through this script.
fn can_relaunch() -> bool {
    !cfg!(target_os = "linux") || std::env::var_os("HOME").is_some_and(|home| std::path::Path::new(&home).join(".steam/root/steam.sh").exists())
}

/// Connects to Steam. True when Steam is starting the game again itself, and this copy must leave.
pub fn launch(cfg: &Config) -> bool {
    if cfg.autoplay.is_some() || cfg.bench_pairs.is_some() {
        return false;
    }
    let id = app_id();
    if cfg!(feature = "packaged") && can_relaunch() && id.is_some_and(relaunches_through_steam) {
        log("[steam] started outside Steam: Steam starts the game again");
        return true;
    }
    CONNECTED.set(Some(Steam::connect(id)));
    false
}

/// The connection, for the player's own profile.
pub fn take() -> Steam {
    CONNECTED.take().unwrap_or_default()
}

/// A Steam Deck starts fullscreen (`window-bounds.ts`). Asked before `take`.
#[cfg(not(target_arch = "wasm32"))]
pub fn fullscreen() -> Option<winit::window::Fullscreen> {
    let deck = CONNECTED.with_borrow(|steam| steam.as_ref().is_some_and(Steam::on_deck));
    deck.then_some(winit::window::Fullscreen::Borderless(None))
}
