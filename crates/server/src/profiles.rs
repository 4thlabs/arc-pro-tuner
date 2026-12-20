//! The saved profiles, kept in one JSON file.

use std::io;
use std::path::PathBuf;

use arc_api::{PROFILE_LENGTH, PROFILE_NAME_MAX, Profile, ProfilesServer, SavedProfiles};
use quoll::{Error, Response, Result};
use tokio::io::AsyncWriteExt;
use tokio::sync::Mutex;

use crate::App;

/// The profiles of `profiles.json`, read once at start and written whole on each change.
#[derive(Debug)]
pub struct ProfileStore {
    path: PathBuf,
    profiles: Mutex<SavedProfiles>,
}

impl ProfileStore {
    /// Reads `path`; a file that is not there yet holds no profile. A file that is not valid JSON is moved aside, to
    /// `profiles.json.bad`, and the store starts empty: the server still starts.
    pub async fn open(path: impl Into<PathBuf>) -> io::Result<Self> {
        let path = path.into();
        let profiles = match tokio::fs::read(&path).await {
            Ok(bytes) => match serde_json::from_slice(&bytes) {
                Ok(profiles) => profiles,
                Err(error) => {
                    let aside = path.with_extension("json.bad");
                    tracing::warn!(
                        "{} is not valid ({error}): moved to {}, no profile",
                        path.display(),
                        aside.display()
                    );
                    tokio::fs::rename(&path, &aside).await?;
                    SavedProfiles::new()
                }
            },
            Err(error) if error.kind() == io::ErrorKind::NotFound => SavedProfiles::new(),
            Err(error) => return Err(error),
        };
        Ok(Self {
            path,
            profiles: Mutex::new(profiles),
        })
    }

    /// The file is written beside and flushed to the disk, then renamed, and the rename flushed: a crash or a power
    /// loss leaves the old file or the new one, never half of one.
    async fn write(&self, profiles: &SavedProfiles) -> io::Result<()> {
        let dir = match self.path.parent() {
            Some(dir) if !dir.as_os_str().is_empty() => dir.to_owned(),
            _ => PathBuf::from("."),
        };
        tokio::fs::create_dir_all(&dir).await?;
        let json = serde_json::to_vec_pretty(profiles).map_err(io::Error::other)?;
        let temporary = self.path.with_extension("json.tmp");
        let mut file = tokio::fs::File::create(&temporary).await?;
        file.write_all(&json).await?;
        file.sync_all().await?;
        drop(file);
        tokio::fs::rename(&temporary, &self.path).await?;
        tokio::fs::File::open(&dir).await?.sync_all().await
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
