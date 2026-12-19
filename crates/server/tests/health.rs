//! The server answers its health route.

mod common;

use arc_api::Health;

#[tokio::test]
async fn health_gives_the_version() {
    let dir = tempfile::tempdir().unwrap();
    let api = common::spawn(&dir.path().join("profiles.json")).await;

    let health = api.health().health().await.unwrap();

    assert_eq!(health.version, env!("CARGO_PKG_VERSION"));
}
