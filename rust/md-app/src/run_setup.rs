//! What a setup screen hands the shell: which run to start and with what. The rules of it are md-platform's
//! (`run_start.rs`), where the parity harness reaches them.

pub use md_platform::run_start::{restart_setup, AuthoredChallenge, ClassicSetup, RunSetup, Started, AUTHORED_CHALLENGES};
pub use md_platform::share_key::{parse_share_key, ShareKey};
pub use md_platform::trials::{attempt_used, daily_date_key_utc, trial_modifiers, weekly_week_key_utc, Modifier};

use serde_json::Value;

/// The run a setup asks for on this profile, now. `seed` is for the runs that bring none of their own.
pub fn start_run(setup: &RunSetup, seed: f64, save: &Value) -> Result<Started, String> {
    md_platform::run_start::start(setup, seed, save, crate::platform::unix_ms())
}
