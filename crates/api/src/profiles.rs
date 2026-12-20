//! The throttle curves the user saved, by name.

use std::collections::BTreeMap;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// The longest name of a profile, in characters.
pub const PROFILE_NAME_MAX: usize = 40;

/// The values of a curve, as the powerbase takes them.
pub const PROFILE_LENGTH: usize = 64;

/// A throttle curve: its settings, and the values sent to the powerbase (drawn by hand, they match no settings).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Profile {
    /// Dead zone of the trigger, 0..=20.
    pub deadzone: u8,
    /// Power at the start of the trigger, in percent, 0..=60.
    pub start: u8,
    /// Power at the end of the trigger, in percent, 10..=100.
    pub max: u8,
    /// Shape of the curve, 0.3..=3: below 1 it rises fast, above 1 slowly.
    pub curve: f64,
    /// The 64 values of the curve, 0..=255.
    pub values: Vec<u8>,
}

/// The saved profiles, by name.
pub type SavedProfiles = BTreeMap<String, Profile>;
