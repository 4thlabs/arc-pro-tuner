//! Serves the api, and the page when `ARC_PAGE_DIR` names its build. The profiles are kept in
//! `$ARC_DATA_DIR/profiles.json`, `./data` unless set.

use std::path::PathBuf;

#[tokio::main]
async fn main() -> std::io::Result<()> {
    tracing_subscriber::fmt()
        .with_writer(|| quoll::log::Scrubbed::new(std::io::stdout()))
        .init();

    let host = std::env::var("HOST").unwrap_or_else(|_| "0.0.0.0".to_owned());
    let port = std::env::var("PORT").unwrap_or_else(|_| "8000".to_owned());
    let data =
        std::env::var_os("ARC_DATA_DIR").map_or_else(|| PathBuf::from("data"), PathBuf::from);
    let profiles = arc_server::ProfileStore::open(data.join("profiles.json")).await?;

    // The image sets ARC_PAGE_DIR to the page Vite built. `cargo quoll dev` does not: Vite serves the page there, and
    // proxies `/api` here.
    let mut server = arc_server::server();
    if let Some(page) = std::env::var_os("ARC_PAGE_DIR") {
        server = server.page(page);
    }

    println!("ARC Pro Tuner on http://{host}:{port}/");
    server
        .serve(
            format!("{host}:{port}"),
            arc_server::router(arc_server::App::new(profiles)),
        )
        .await
}
