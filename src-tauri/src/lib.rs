use anyhow::{ensure, Context, Result};
use regex::Regex;
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};
use std::sync::LazyLock;

static TARGET: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)target '([^']+)' (?:in|from) project '([^']+)'").unwrap());
static SDK: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"/(Debug|Release|[A-Za-z0-9_]+)-(iphoneos|iphonesimulator|macosx|watchos|watchsimulator)/",
    )
    .unwrap()
});
static XCODE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"Xcode[- ]?([0-9.]+)\.app/").unwrap());
static LOCATION: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"/Users/[^/ ]+/").unwrap());

fn field<'a>(v: &'a Value, k: &str) -> &'a str {
    v[k].as_str().unwrap_or("")
}
fn items<'a>(v: &'a Value, k: &str) -> impl Iterator<Item = &'a Value> {
    v[k].as_array().into_iter().flatten()
}
fn key(s: &str) -> Option<String> {
    TARGET.captures(s).map(|m| format!("{}/{}", &m[2], &m[1]))
}

pub fn normalize(dump: &Value) -> Result<Value> {
    let root = &dump["mainSection"];
    let start = root["timeStartedRecording"]
        .as_f64()
        .context("Başlangıç bilgisi eksik")?;
    let end = root["timeStoppedRecording"]
        .as_f64()
        .context("Kayıt tamamlanmadı")?;
    ensure!(end > start, "Geçersiz süre");
    let title = field(root, "title");
    let scheme = title
        .rsplit_once(" with scheme ")
        .map(|(_, name)| name)
        .unwrap_or_else(|| title.strip_prefix("Build ").unwrap_or(title));
    let action = if title.starts_with("Archiv") {
        "Archive"
    } else if title.starts_with("Testing ") || title.starts_with("Test ") {
        "Test"
    } else {
        "Build"
    };
    let mut tasks = vec![];
    let mut graph: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    let mut diagnostics = BTreeSet::new();
    let mut stack = vec![(root, String::new(), false)];
    let (mut cached, mut fresh) = (0, 0);
    let (mut sdk, mut config, mut xcode) = (String::new(), String::new(), String::new());
    while let Some((s, parent, inherited)) = stack.pop() {
        let sig = field(s, "signature");
        let name = field(s, "title");
        let text = field(s, "text");
        let fetched = inherited || s["wasFetchedFromCache"] == true;
        let target = key(sig).unwrap_or(parent);
        stack.extend(items(s, "subSections").map(|child| (child, target.clone(), fetched)));
        if name.starts_with("Compute target dependency")
            || text.contains("Target dependency graph (")
        {
            let mut src = None;
            for line in text.split(['\r', '\n']).map(str::trim) {
                if line.starts_with("Target '") {
                    src = key(line);
                    if let Some(k) = &src {
                        graph.entry(k.clone()).or_default();
                    }
                } else if line.contains("dependency on target '") {
                    if let (Some(ref a), Some(b)) = (&src, key(line)) {
                        graph.entry(b.clone()).or_default();
                        graph.entry(a.clone()).or_default().insert(b);
                    }
                }
            }
        }
        let kind = if name.starts_with("Compiling ") && name.contains(".swift") {
            "swift"
        } else if sig.starts_with("CompileC ") {
            "native"
        } else if sig.starts_with("Ld ") {
            "link"
        } else if sig.starts_with("PhaseScriptExecution ") || name.starts_with("Run custom shell") {
            "script"
        } else if sig.starts_with("CompileAsset") || sig.starts_with("CompileStoryboard") {
            "asset"
        } else if sig.starts_with("GenerateDSYM")
            || sig.starts_with("CodeSign ")
            || name == "Create build description"
            || name.starts_with("Compute target dependency")
        {
            "phase"
        } else if [
            "SwiftDriver ",
            "SwiftDriver\\",
            "WriteAuxiliaryFile ",
            "Copy ",
            "ProcessInfoPlistFile ",
            "Touch ",
            "PrecompileModule ",
            "ScanDependencies ",
        ]
        .iter()
        .any(|p| sig.starts_with(p))
        {
            "other"
        } else {
            ""
        };
        let compile = matches!(kind, "swift" | "native" | "link");
        if fetched {
            if compile {
                cached += 1;
            }
            continue;
        }
        let a = s["timeStartedRecording"].as_f64().unwrap_or(start);
        let b = s["timeStoppedRecording"].as_f64().unwrap_or(end);
        if a < start - 0.01 || b > end + 0.01 || b < a {
            continue;
        }
        if compile {
            fresh += 1;
        }
        for msg in items(s, "messages") {
            let category = field(msg, "categoryIdent").to_ascii_lowercase();
            if category.contains("warning") || category.contains("error") {
                let t = LOCATION.replace_all(field(msg, "title"), "~/");
                diagnostics.insert((category, t.chars().take(450).collect::<String>()));
            }
        }
        if config.is_empty() {
            if let Some(c) = SDK.captures(sig) {
                config = c[1].to_owned();
                sdk = c[2].to_owned()
            }
        }
        if xcode.is_empty() {
            if let Some(c) = XCODE.captures(sig) {
                xcode = c[1].to_owned()
            }
        }
        if kind.is_empty() || b <= a {
            continue;
        }
        let m = items(s, "attachments")
            .map(|a| &a["metrics"])
            .find(|m| m["wcDuration"].is_number() || m["utime"].is_number())
            .unwrap_or(&Value::Null);
        let user = m["utime"].as_f64().map(|t| t / 1000.);
        let system = m["stime"].as_f64().map(|t| t / 1000.);
        let cpu = m["utime"]
            .as_f64()
            .zip(m["stime"].as_f64())
            .map(|(u, s)| (u + s) / 1000.);
        let mem = m["maxRSS"]
            .as_f64()
            .filter(|&x| x > 0.)
            .map(|x| x / 1048576.);
        let files = if kind == "swift" {
            name.trim_start_matches("Compiling ")
                .split(", ")
                .collect::<Vec<_>>()
        } else {
            vec![]
        };
        let label = if kind == "swift" && files.len() > 1 {
            target.rsplit('/').next().unwrap_or("")
        } else {
            name.trim_start_matches("Compiling ")
                .trim_start_matches("Compile ")
        };
        tasks.push(json!({"name":LOCATION.replace_all(label,"~/").chars().take(180).collect::<String>(),"target":target,"kind":kind,"files":files,"start":a-start,"seconds":b-a,"user":user,"system":system,"cpu":cpu,"memory":mem}));
    }
    let category = match (fresh, cached) {
        (0, 0) => "Belirsiz",
        (0, _) => "No-op",
        (_, 0) => "Tam aday",
        _ => "Incremental",
    };
    let result = if root["wasCancelled"] == true {
        "İptal"
    } else if field(root, "localizedResultString")
        .to_lowercase()
        .contains("fail")
        || diagnostics.iter().any(|(s, _)| s.contains("error"))
    {
        "Hata"
    } else {
        "ok"
    };
    Ok(
        json!({"scheme":scheme,"date":(start+978307200.)*1000.,"duration":end-start,"action":action,"configuration":config,"sdk":sdk,"xcode":xcode,"category":category,"result":result,"tasks":tasks,"graph":graph,"diagnostics":diagnostics,"cached":cached,"fresh":fresh}),
    )
}
#[cfg(test)]
mod tests;

pub mod store;
