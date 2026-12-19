//! The contract of ARC Pro Tuner's server, which the server implements and the page calls.

mod health;
mod profiles;

pub use health::*;
pub use profiles::*;

quoll::api! {
    /// The server of ARC Pro Tuner: the page talks to the powerbase itself, over Web Bluetooth. The server keeps what
    /// the page shares between browsers: the saved profiles.
    pub api Api = "/api";

    pub group Health {
        /// The server is up, and its version.
        GET "/health" => health() -> HealthStatus;
    }

    pub group Profiles {
        /// The saved profiles, by name.
        GET "/profiles" => list() -> SavedProfiles;

        /// Saves a profile under `name`, in place of the one of that name. A name that is empty or longer than 40
        /// characters, or a profile out of its limits, is a 400.
        PUT "/profiles/{name}" => save(name: &str, profile: &Profile);

        /// Removes the profile `name`. A 404 when there is none.
        DELETE "/profiles/{name}" => remove(name: &str);
    }
}
