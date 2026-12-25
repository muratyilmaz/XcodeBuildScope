use anyhow::Result;
use anyhow::{ensure, Context};
use rusqlite::Connection;
use serde_json::{json, Value};
use std::path::Path;
use std::{fs, path::PathBuf, process::Command};

pub fn db(path: &Path) -> Result<Connection> {
    let c = Connection::open(path)?;
    c.busy_timeout(std::time::Duration::from_secs(5))?;
    c.execute_batch("CREATE TABLE IF NOT EXISTS history(path TEXT PRIMARY KEY, fingerprint TEXT, date REAL, summary TEXT, body TEXT);")?;
    Ok(c)
}
fn fingerprint(path: &Path) -> String {
    fs::metadata(path)
        .map(|m| format!("{}:{:?}", m.len(), m.modified().ok()))
        .unwrap_or_default()
}
fn save(db: &Connection, path: &Path, v: &Value) -> Result<()> {
    db.execute_batch("CREATE TABLE IF NOT EXISTS history(path TEXT PRIMARY KEY, fingerprint TEXT, date REAL, summary TEXT, body TEXT);")?;
    let mut summary = json!({});
    for k in [
        "id",
        "project",
        "date",
        "duration",
        "scheme",
        "sdk",
        "xcode",
        "action",
        "configuration",
        "category",
        "result",
    ] {
        summary[k] = v[k].clone()
    }
    db.execute(
        "INSERT OR REPLACE INTO history VALUES (?,?,?,?,?)",
        rusqlite::params![
            path.to_string_lossy(),
            fingerprint(path),
            v["date"].as_f64(),
            summary.to_string(),
            v.to_string()
        ],
    )?;
    Ok(())
}
pub fn history(db: &Connection) -> Result<Vec<Value>> {
    let mut stmt = db.prepare("SELECT summary FROM history ORDER BY date DESC")?;
    let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
    rows.map(|s| Ok(serde_json::from_str(&s?)?)).collect()
}
pub fn read(db: &Connection, id: &str) -> Result<Value> {
    let body: String = db.query_row("SELECT body FROM history WHERE path=?", [id], |r| r.get(0))?;
    Ok(serde_json::from_str(&body)?)
}
pub fn root() -> PathBuf {
    PathBuf::from(std::env::var_os("HOME").unwrap_or_default())
        .join("Library/Developer/Xcode/DerivedData")
}
pub fn projects() -> Vec<Value> {
    let mut out = vec![];
    for d in fs::read_dir(root()).into_iter().flatten().flatten() {
        let entry = d.path();
        if !entry.join("Logs/Build").is_dir() {
            continue;
        }
        let workspace = plist::Value::from_file(entry.join("info.plist"))
            .ok()
            .and_then(|p| {
                p.as_dictionary()?
                    .get("WorkspacePath")?
                    .as_string()
                    .map(str::to_owned)
            });
        let base = d.file_name().to_string_lossy().to_string();
        let title = workspace
            .as_ref()
            .and_then(|w| Path::new(w).file_stem())
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| base.split('-').next().unwrap_or(&base).into());
        let files = logs(&entry.join("Logs/Build"));
        if !files.is_empty() {
            out.push(json!({"path":entry.join("Logs/Build"),"name":title,"count":files.len(),"workspace":workspace,"latest":files.first()}))
        }
    }
    out.sort_by_key(|x| {
        std::cmp::Reverse(
            fs::metadata(x["latest"].as_str().unwrap_or(""))
                .ok()
                .and_then(|m| m.modified().ok()),
        )
    });
    out
}
pub fn logs(dir: &Path) -> Vec<PathBuf> {
    let mut paths: Vec<_> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|x| x.path())
        .filter(|p| {
            p.extension().is_some_and(|x| x == "xcactivitylog") && p.is_file() && !p.is_symlink()
        })
        .collect();
    paths.sort_by_cached_key(|p| {
        std::cmp::Reverse(fs::metadata(p).ok().and_then(|m| m.modified().ok()))
    });
    paths
}
pub fn import(db: &Connection, parser: &Path, path: &Path) -> Result<bool> {
    let stamp = fingerprint(path);
    if db
        .prepare("SELECT 1 FROM history WHERE path=? AND fingerprint=?")?
        .exists(rusqlite::params![path.to_string_lossy(), stamp])?
    {
        return Ok(false);
    }
    ensure!(
        path.is_absolute()
            && path.extension().is_some_and(|s| s == "xcactivitylog")
            && !stamp.is_empty(),
        "Geçerli bir Xcode logu seçin"
    );
    let dir = tempfile::tempdir()?;
    let output = dir.path().join("log.json");
    let parsed = Command::new(parser)
        .arg("dump")
        .arg("--file")
        .arg(path)
        .arg("--output")
        .arg(&output)
        .output()
        .context("XCLogParser çalıştırılamadı")?;
    ensure!(
        parsed.status.success() && output.is_file(),
        "XCLogParser kaydı okuyamadı. Dosya eksik veya sürüm uyumsuz olabilir."
    );
    let bytes = fs::read(&output)?;
    let mut report = crate::normalize(&serde_json::from_slice(&bytes)?)?;
    ensure!(stamp == fingerprint(path), "Log değişti, tekrar taranacak");
    let id = path.to_string_lossy();
    report["id"] = json!(id);
    let derived = path.ancestors().nth(3).context("Klasör yolu eksik")?;
    let workspace = plist::Value::from_file(derived.join("info.plist"))
        .ok()
        .and_then(|p| {
            p.as_dictionary()?
                .get("WorkspacePath")?
                .as_string()
                .map(str::to_owned)
        });
    report["project"] =
        json!(workspace.unwrap_or_else(|| path.parent().unwrap().to_string_lossy().to_string()));
    save(db, path, &report)?;
    Ok(true)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn import_twice_keeps_one_record_and_history_without_log() {
        let db = Connection::open_in_memory().unwrap();
        let log = Path::new("/absent/project/Logs/Build/f.xcactivitylog");
        let v = json!({"date":22.0,"project":"Project","id":"f","tasks":[],"graph":{}});
        save(&db, log, &v).unwrap();
        save(&db, log, &v).unwrap();
        let rows = history(&db).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0]["project"], "Project");
    }
}
