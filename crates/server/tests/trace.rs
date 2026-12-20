//! The page's Bluetooth trace: written only when the server keeps one.

/// The url of a server on a free port, its trace in `trace` if given.
async fn spawn(dir: &std::path::Path, trace: Option<&std::path::Path>) -> String {
    let store = arc_server::ProfileStore::open(dir.join("profiles.json"))
        .await
        .unwrap();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let app = match trace {
        Some(trace) => arc_server::App::new(store).with_trace(trace),
        None => arc_server::App::new(store),
    };
    tokio::spawn(arc_server::server().serve_on(listener, arc_server::router(app)));
    url
}

#[tokio::test]
async fn the_trace_is_appended_to_its_file() {
    let dir = tempfile::tempdir().unwrap();
    // In a folder that does not exist yet, as `data/` on a fresh checkout.
    let trace = dir.path().join("data/trace.log");
    let url = spawn(dir.path(), Some(&trace)).await;
    let client = reqwest::Client::new();

    for body in ["1.000 tx Command 03\n", "2.000 rx Slot 01\n"] {
        let sent = client
            .post(format!("{url}/api/debug/trace"))
            .body(body)
            .send()
            .await
            .unwrap();
        assert_eq!(sent.status().as_u16(), 204);
    }

    assert_eq!(
        std::fs::read_to_string(&trace).unwrap(),
        "1.000 tx Command 03\n2.000 rx Slot 01\n"
    );
}

#[tokio::test]
async fn without_a_trace_file_there_is_no_trace() {
    let dir = tempfile::tempdir().unwrap();
    let url = spawn(dir.path(), None).await;

    let sent = reqwest::Client::new()
        .post(format!("{url}/api/debug/trace"))
        .body("x\n")
        .send()
        .await
        .unwrap();

    assert!(sent.status().is_client_error(), "{}", sent.status());
}
