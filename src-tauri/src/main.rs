use buildscope::store;
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde_json::{json, Value};
use std::{
    fs,
    path::PathBuf,
    sync::{mpsc, Mutex},
    time::Duration,
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, State,
};
use tauri_plugin_dialog::DialogExt;

struct Data {
    db: PathBuf,
    parser: PathBuf,
    scan_lock: Mutex<()>,
    watcher: Mutex<Option<RecommendedWatcher>>,
}
type Reply<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
#[tauri::command]
fn catalog(data: State<Data>) -> Reply<Value> {
    let db = store::db(&data.db).map_err(err)?;
    Ok(json!({"projects":store::projects(),"history":store::history(&db).map_err(err)?}))
}
#[tauri::command]
async fn report(app: AppHandle, id: String) -> Reply<Value> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = store::db(&app.state::<Data>().db).map_err(err)?;
        store::read(&db, &id).map_err(err)
    })
    .await
    .map_err(err)?
}
#[tauri::command]
async fn scan(app: AppHandle, path: PathBuf) -> Reply<Value> {
    tauri::async_runtime::spawn_blocking(move || {
        let data = app.state::<Data>();
        let _guard = data.scan_lock.lock().map_err(err)?;
        let db = store::db(&data.db).map_err(err)?;
        let mut added = 0;
        let mut errors = vec![];
        if !path.is_dir() {
            return Err("Log klasörüne erişilemedi".to_owned());
        }
        let logs = store::logs(&path);
        if logs.is_empty() {
            return Err("Klasörde .xcactivitylog bulunamadı".to_owned());
        }
        for (i, log) in logs.iter().enumerate() {
            let _ = app.emit("progress", format!("{}/{}", i + 1, logs.len()));
            match store::import(&db, &data.parser, log) {
                Ok(true) => added += 1,
                Ok(false) => (),
                Err(e) => errors.push(format!(
                    "{} · {e}",
                    log.file_stem().unwrap_or_default().to_string_lossy()
                )),
            }
        }
        Ok(json!({"added":added,"errors":errors}))
    })
    .await
    .map_err(err)?
}
#[tauri::command]
fn monitor(app: AppHandle, data: State<Data>, path: Option<PathBuf>) -> Reply<()> {
    let mut w = data.watcher.lock().map_err(err)?;
    *w = None;
    if let Some(path) = path {
        let (tx, rx) = mpsc::channel();
        let mut watcher = notify::recommended_watcher(move |r: notify::Result<notify::Event>| {
            if let Ok(e) = r {
                if !e.kind.is_access()
                    && e.paths
                        .iter()
                        .any(|p| p.extension().is_some_and(|x| x == "xcactivitylog"))
                {
                    let _ = tx.send(());
                }
            }
        })
        .map_err(err)?;
        watcher
            .watch(&path, RecursiveMode::NonRecursive)
            .map_err(err)?;
        std::thread::spawn(move || {
            while rx.recv().is_ok() {
                while rx.recv_timeout(Duration::from_secs(2)).is_ok() {}
                let _ = app.emit("log-change", &path);
            }
        });
        *w = Some(watcher)
    }
    Ok(())
}
#[tauri::command]
async fn choose(app: AppHandle) -> Option<PathBuf> {
    app.dialog()
        .file()
        .set_title("Logs/Build klasörünü seç")
        .blocking_pick_folder()?
        .into_path()
        .ok()
}
#[tauri::command]
async fn export_html(app: AppHandle, html: String) -> Reply<bool> {
    if let Some(file) = app
        .dialog()
        .file()
        .add_filter("HTML", &["html"])
        .set_file_name("Buildscope.html")
        .blocking_save_file()
    {
        let path = file.into_path().map_err(err)?;
        if path.extension().is_none_or(|x| x != "html") {
            return Err("Dosya uzantısı .html olmalı".into());
        }
        fs::write(path, html).map_err(err)?;
        return Ok(true);
    }
    Ok(false)
}
#[tauri::command]
fn print_view(window: tauri::WebviewWindow) -> Reply<()> {
    window.print().map_err(err)
}
fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}
fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            catalog,
            report,
            scan,
            monitor,
            choose,
            export_html,
            print_view
        ])
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            fs::create_dir_all(&dir)?;
            app.manage(Data {
                db: dir.join("history.sqlite"),
                parser: std::env::current_exe()?.with_file_name("xclogparser"),
                scan_lock: Mutex::new(()),
                watcher: Mutex::new(None),
            });
            let open = MenuItem::with_id(app, "open", "Buildscope’u aç", true, None::<&str>)?;
            let last = MenuItem::with_id(app, "last", "Son derlemeyi göster", true, None::<&str>)?;
            let pause =
                MenuItem::with_id(app, "pause", "Takibi durdur / sürdür", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Çık", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &last, &pause, &quit])?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Buildscope")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show(app),
                    "last" => {
                        show(app);
                        let _ = app.emit("latest", ());
                    }
                    "pause" => {
                        let _ = app.emit("pause", ());
                    }
                    "quit" => app.exit(0),
                    _ => (),
                })
                .build(app)?;
            Ok(())
        })
        .on_window_event(|w, e| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("Buildscope açılamadı");
    app.run(|app, event| {
        if let tauri::RunEvent::Reopen { .. } = event {
            show(app)
        }
    })
}
