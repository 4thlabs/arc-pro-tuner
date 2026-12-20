//! The server of ARC Pro Tuner: its api, and the page it serves.

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use arc_api::{Api, ApiServices, HealthServer, HealthStatus};
use axum::http::StatusCode;
use quoll::{Response, Result, server};
use tokio::io::AsyncWriteExt;

mod profiles;

pub use profiles::ProfileStore;

/// What the routes read.
#[derive(Debug, Clone)]
pub struct App {
    profiles: Arc<ProfileStore>,
    /// Where the page's Bluetooth trace goes, when debugging.
    trace: Option<Arc<PathBuf>>,
}

impl App {
    /// The routes, on the saved profiles of `profiles`.
    pub fn new(profiles: ProfileStore) -> Self {
        Self {
            profiles: Arc::new(profiles),
            trace: None,
        }
    }

    /// Debugging: the page in debug mode sends its Bluetooth trace, which is appended to `path`.
    #[must_use]
    pub fn with_trace(mut self, path: impl Into<PathBuf>) -> Self {
        self.trace = Some(Arc::new(path.into()));
        self
    }
}

impl HealthServer for App {
    async fn health(&self) -> Result<Response<HealthStatus>> {
        Ok(Response::new(HealthStatus {
            version: env!("CARGO_PKG_VERSION").to_owned(),
        }))
    }
}

/// The api's routes, and `POST /api/debug/trace` when the app keeps a trace.
pub fn router(app: App) -> axum::Router {
    let trace = app.trace.clone();
    let router = Api::router(ApiServices {
        health: app.clone(),
        profiles: app,
    });
    match trace {
        Some(path) => router.route(
            "/api/debug/trace",
            axum::routing::post(move |body: String| append_trace(path.clone(), body)),
        ),
        None => router,
    }
}

/// The most a trace file grows to: past it, the server takes no more, so that the route cannot fill the disk.
const TRACE_MAX_BYTES: u64 = 64 << 20;

/// Appends the lines the page sent to the trace file, its folder created if need be.
async fn append_trace(path: Arc<PathBuf>, body: String) -> StatusCode {
    let size = tokio::fs::metadata(path.as_path())
        .await
        .map_or(0, |meta| meta.len());
    if size + body.len() as u64 > TRACE_MAX_BYTES {
        return StatusCode::INSUFFICIENT_STORAGE;
    }
    let written = async {
        if let Some(dir) = path.parent().filter(|dir| !dir.as_os_str().is_empty()) {
            tokio::fs::create_dir_all(dir).await?;
        }
        let mut file = tokio::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(path.as_path())
            .await?;
        file.write_all(body.as_bytes()).await
    };
    match written.await {
        Ok(()) => StatusCode::NO_CONTENT,
        Err(error) => {
            tracing::warn!("trace not written to {}: {error}", path.display());
            StatusCode::INTERNAL_SERVER_ERROR
        }
    }
}

/// The server, with its layers: a request gets its id, then its span, then its deadline and its body's limit.
pub fn server() -> server::Builder {
    server::builder()
        .with(server::request_id())
        .with(server::trace())
        .with(server::timeout(Duration::from_secs(10)))
        .with(server::body_limit(1 << 20))
}
