//! The saved profiles, kept in one JSON file.

use std::io;
use std::path::PathBuf;

use arc_api::{PROFILE_LENGTH, PROFILE_NAME_MAX, Profile, ProfilesServer, SavedProfiles};
use quoll::{Error, Response, Result};
use tokio::sync::Mutex;

use crate::App;

/// The profiles of `profiles.json`, read once at start and written whole on each change.
#[derive(Debug)]
pub struct ProfileStore {
    path: PathBuf,
    profiles: Mutex<SavedProfiles>,
}

impl ProfileStore {
    /// Reads `path`; a file that is not there yet holds no profile.
    pub async fn open(path: impl Into<PathBuf>) -> io::Result<Self> {
        let path = path.into();
        let profiles = match tokio::fs::read(&path).await {
            Ok(bytes) => serde_json::from_slice(&bytes).map_err(io::Error::other)?,
            Err(error) if error.kind() == io::ErrorKind::NotFound => SavedProfiles::new(),
            Err(error) => return Err(error),
        };
        Ok(Self {
            path,
            profiles: Mutex::new(profiles),
        })
    }

    /// The file is written beside, then renamed: a crash leaves the old file or the new one, never half of one.
    async fn write(&self, profiles: &SavedProfiles) -> io::Result<()> {
        if let Some(dir) = self.path.parent() {
            tokio::fs::create_dir_all(dir).await?;
        }
        let json = serde_json::to_vec_pretty(profiles).map_err(io::Error::other)?;
        let temporary = self.path.with_extension("json.tmp");
        tokio::fs::write(&temporary, json).await?;
        tokio::fs::rename(&temporary, &self.path).await
    }
}

impl ProfilesServer for App {
    async fn list(&self) -> Result<Response<SavedProfiles>> {
        Ok(Response::new(self.profiles.profiles.lock().await.clone()))
    }

    async fn save(&self, name: String, profile: Profile) -> Result<Response<()>> {
        let name = checked_name(&name)?;
        check_profile(&profile)?;
        let mut profiles = self.profiles.profiles.lock().await;
        let mut next = profiles.clone();
        next.insert(name, profile);
        self.profiles.write(&next).await.map_err(Error::internal)?;
        *profiles = next;
        Ok(Response::new(()))
    }

    async fn remove(&self, name: String) -> Result<Response<()>> {
        let mut profiles = self.profiles.profiles.lock().await;
        if !profiles.contains_key(&name) {
            return Err(Error::not_found(format!("no profile named {name:?}")));
        }
        let mut next = profiles.clone();
        next.remove(&name);
        self.profiles.write(&next).await.map_err(Error::internal)?;
        *profiles = next;
        Ok(Response::new(()))
    }
}

fn checked_name(name: &str) -> Result<String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > PROFILE_NAME_MAX {
        return Err(Error::bad_request(format!(
            "a profile's name has 1 to {PROFILE_NAME_MAX} characters"
        )));
    }
    Ok(name.to_owned())
}

fn check_profile(profile: &Profile) -> Result<()> {
    let within = profile.deadzone <= 20
        && profile.start <= 60
        && (10..=100).contains(&profile.max)
        && (0.3..=3.0).contains(&profile.curve)
        && profile.values.len() == PROFILE_LENGTH;
    if within {
        Ok(())
    } else {
        Err(Error::bad_request(format!(
            "deadzone 0..=20, start 0..=60, max 10..=100, curve 0.3..=3 and {PROFILE_LENGTH} values"
        )))
    }
}
