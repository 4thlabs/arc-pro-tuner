//! The saved profiles: kept in their file, and checked before they are.

mod common;

use arc_api::{PROFILE_LENGTH, Profile, Profiles};

fn profile(max: u8) -> Profile {
    Profile {
        deadzone: 2,
        start: 10,
        max,
        curve: 1.5,
        values: vec![max; PROFILE_LENGTH],
    }
}

#[tokio::test]
async fn a_saved_profile_is_kept_in_the_file() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("data/profiles.json");
    let api = common::spawn(&file).await;

    api.profiles().save("Pluie", &profile(60)).await.unwrap();
    api.profiles().save(" Sec ", &profile(90)).await.unwrap();
    api.profiles().save("Pluie", &profile(55)).await.unwrap();

    let listed = api.profiles().list().await.unwrap();
    assert_eq!(listed.keys().collect::<Vec<_>>(), ["Pluie", "Sec"]);
    assert_eq!(listed["Pluie"], profile(55));

    // Another server on the same file reads them back.
    let reopened = common::spawn(&file).await;
    assert_eq!(reopened.profiles().list().await.unwrap(), listed);
}

#[tokio::test]
async fn a_removed_profile_is_gone() {
    let dir = tempfile::tempdir().unwrap();
    let api = common::spawn(&dir.path().join("profiles.json")).await;
    api.profiles().save("Pluie", &profile(60)).await.unwrap();

    api.profiles().remove("Pluie").await.unwrap();

    assert!(api.profiles().list().await.unwrap().is_empty());
    let missing = api.profiles().remove("Pluie").await.unwrap_err();
    assert_eq!(missing.status().map(|s| s.as_u16()), Some(404));
}

#[tokio::test]
async fn a_bad_name_or_profile_is_refused() {
    let dir = tempfile::tempdir().unwrap();
    let api = common::spawn(&dir.path().join("profiles.json")).await;

    let long = "x".repeat(41);
    let short_curve = Profile {
        values: vec![0; 3],
        ..profile(60)
    };
    for (name, profile) in [
        ("  ", profile(60)),
        (long.as_str(), profile(60)),
        ("Pluie", short_curve),
    ] {
        let error = api.profiles().save(name, &profile).await.unwrap_err();
        assert_eq!(error.status().map(|s| s.as_u16()), Some(400));
    }
    assert!(api.profiles().list().await.unwrap().is_empty());
}

#[tokio::test]
async fn an_unreadable_file_is_moved_aside() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("profiles.json");
    std::fs::write(&file, "").unwrap();

    let api = common::spawn(&file).await;

    assert!(api.profiles().list().await.unwrap().is_empty());
    assert!(dir.path().join("profiles.json.bad").exists());
    api.profiles().save("Pluie", &profile(60)).await.unwrap();
    assert_eq!(
        common::spawn(&file)
            .await
            .profiles()
            .list()
            .await
            .unwrap()
            .len(),
        1
    );
}
