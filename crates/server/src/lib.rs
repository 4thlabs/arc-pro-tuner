//! The server of ARC Pro Tuner: its api, and the page it serves.

use std::sync::Arc;
use std::time::Duration;

use arc_api::{Api, ApiServices, HealthServer, HealthStatus};
use quoll::{Response, Result, server};

mod profiles;

pub use profiles::ProfileStore;

/// What the routes read.
#[derive(Debug, Clone)]
pub struct App {
    profiles: Arc<ProfileStore>,
}

impl App {
    /// The routes, on the saved profiles of `profiles`.
    pub fn new(profiles: ProfileStore) -> Self {
        Self {
            profiles: Arc::new(profiles),
        }
    }
}

impl HealthServer for App {
    async fn health(&self) -> Result<Response<HealthStatus>> {
        Ok(Response::new(HealthStatus {
            version: env!("CARGO_PKG_VERSION").to_owned(),
        }))
    }
}

/// The api's routes.
pub fn router(app: App) -> axum::Router {
    Api::router(ApiServices {
        health: app.clone(),
        profiles: app,
    })
}

/// The server, with its layers: a request gets its id, then its span, then its deadline and its body's limit.
pub fn server() -> server::Builder {
    server::builder()
        .with(server::request_id())
        .with(server::trace())
        .with(server::timeout(Duration::from_secs(10)))
        .with(server::body_limit(1 << 20))
}
