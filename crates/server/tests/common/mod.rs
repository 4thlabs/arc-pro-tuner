//! Starts the server on a free port, its profiles in `profiles`.

use arc_api::{Api, ApiClient};
use quoll::client;

/// A client of a server that keeps its profiles in `profiles`.
pub async fn spawn(profiles: &std::path::Path) -> ApiClient {
    let store = arc_server::ProfileStore::open(profiles).await.unwrap();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(
        arc_server::server().serve_on(listener, arc_server::router(arc_server::App::new(store))),
    );
    client::builder().build::<Api>(&url).unwrap()
}
