use super::*;
use serde_json::json;
#[test]
fn preserves_group_and_ignores_cached_and_outside_tasks() {
    let root = json!({"mainSection":{"title":"Build Alpha","timeStartedRecording":100,"timeStoppedRecording":106,"subSections":[
    {"title":"Compiling A.swift, B.swift","signature":"SwiftCompile normal arm64 (in target 'Lib' from project 'Kit')","timeStartedRecording":101,"timeStoppedRecording":103,"attachments":[{"metrics":{"utime":70000,"stime":20000,"maxRSS":1048576}}]},
    {"title":"Compiling Old.swift","wasFetchedFromCache":true,"timeStartedRecording":101,"timeStoppedRecording":104},
    {"title":"Compiling Stale.swift","timeStartedRecording":91,"timeStoppedRecording":96},
    {"title":"Compute target dependency graph","text":"    Target 'App' in project 'Foo'\r        ➜ Explicit dependency on target 'Lib' in project 'Kit'\r    Target 'Lib' in project 'Kit'","timeStartedRecording":100,"timeStoppedRecording":101}
    ]}});
    let report = normalize(&root).unwrap();
    assert_eq!(report["graph"]["Foo/App"], json!(["Kit/Lib"]));
    let rows = report["tasks"].as_array().unwrap();
    assert_eq!(rows.iter().filter(|t| t["kind"] == "swift").count(), 1);
    let t = rows.iter().find(|t| t["kind"] == "swift").unwrap();
    assert_eq!(t["files"], json!(["A.swift", "B.swift"]));
    assert_eq!(t["seconds"], 2.0);
    assert_eq!(t["cpu"], 90.0);
    assert_eq!(t["memory"], 1.0);
}
#[test]
fn rejects_incomplete_log() {
    assert!(normalize(&json!({"mainSection":{"timeStartedRecording":4}})).is_err());
}
#[test]
fn real_archive_when_available() {
    let Ok(file) = std::env::var("BUILDSCOPE_TEST_DUMP") else {
        return;
    };
    let data: serde_json::Value =
        serde_json::from_reader(std::fs::File::open(file).unwrap()).unwrap();
    let b = normalize(&data).unwrap();
    let g = b["graph"].as_object().unwrap();
    assert_eq!(g.len(), 227);
    assert_eq!(
        g.values()
            .map(|a| a.as_array().unwrap().len())
            .sum::<usize>(),
        1005
    );
    let rows = b["tasks"].as_array().unwrap();
    let swift = rows
        .iter()
        .filter(|t| t["kind"] == "swift")
        .collect::<Vec<_>>();
    assert_eq!(swift.len(), 77);
    assert_eq!(
        swift
            .iter()
            .filter(|t| t["files"].as_array().unwrap().len() == 1)
            .count(),
        15
    );
    assert!(swift
        .iter()
        .any(|t| t["files"][0] == "AnalyticsTracker.swift" && t["cpu"] == 213.924));
}

#[test]
fn build_with_test_in_scheme_name_is_still_a_build() {
    let root = json!({"mainSection":{"title":"Building project Demo with scheme Build TestApp","timeStartedRecording":100,"timeStoppedRecording":106}});
    let v = normalize(&root).unwrap();
    assert_eq!(v["action"], "Build");
    assert_eq!(v["scheme"], "Build TestApp");
}
