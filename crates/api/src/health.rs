use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// The server answers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct HealthStatus {
    /// The server's version, from its crate.
    pub version: String,
}
