//! Markdown Notes (mdview) — notes in plain Markdown: read, write, formulas, PDFs.
//!
//! This is the shell: windows, files, the folder scan, tabs and history, the theme. The
//! surface is the page (viewer.js and friends), unchanged in a web view; it is told things by
//! MdView.render(payload) and friends and talks back through MdHost.post (JSON strings).
//!
//! The page and everything it shows come over one protocol of the app's own:
//!
//!   md://localhost/shell/<window>/<n>   the window's page, written here
//!   md://localhost/app/<file>           the page's scripts and styles (the checkout, or the bundle)
//!   md://localhost/file/<path>          files on disk: pictures, sound, film beside a note
//!
//! Everything a window does happens on one thread of its own (shell.rs), so reading a large
//! folder never holds up the window.

#![recursion_limit = "256"] // (the settings as they are when nothing is set are one long json!: shell.rs, default_prefs)
#![cfg_attr(all(not(debug_assertions), windows), windows_subsystem = "windows")]

mod ai;
mod attach;
mod github;
mod hidden;
mod history;
mod host;
mod looks;
mod paste;
mod scan;
mod share;
mod slides;
mod shell;
mod sync;
mod theme;
mod update;

use std::collections::HashMap;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Component, Path, PathBuf};
use std::sync::mpsc::Sender;
use std::sync::{LazyLock, Mutex};

use serde_json::Value;
use tauri::http::{header, Response, StatusCode};

/// What the shell's thread is told, one after the other.
pub enum Event {
    /// started, or started again while running: files and folders to open (none: the start window, with the folders opened last)
    Open { args: Vec<String>, cwd: String },
    /// the page said something
    Msg { label: String, json: String },
    Loaded { label: String, url: String },
    /// the page was about to go somewhere else
    Link { label: String, href: String },
    Fs { label: String, paths: Vec<PathBuf> },
    Reload { label: String, turn: u64 },
    Rescan { label: String, turn: u64 },
    CloseNow { label: String, turn: u64 },
    /// a new note was written in and then left alone a moment: named after its title
    SettleFresh { label: String, turn: u64 },
    CloseRequested { label: String },
    Closed { label: String },
    /// the window has the keyboard now (shell/ink.rs: which window's board the file tells of)
    Focused { label: String },
    Crashed { label: String },
    Picked { label: String, what: Pick, path: Option<PathBuf> },
    Completion { label: String, id: Value, text: Option<String>, error: Option<String> },
    Graphic { label: String, id: Value, svg: Option<String>, error: Option<String> },
    /// a piece of what Claude is saying (ai.rs: Talker), and the end of it: all it said, or what went wrong
    AiDelta { label: String, id: Value, text: String },
    AiDone { label: String, id: Value, text: Option<String>, error: Option<String> },
    ThemeChanged,
    ApplyTheme { turn: u64 },
    Idle { turn: u64 },
    /// a project has been quiet since it was last touched: time for its snapshot
    Snapshot { root: PathBuf, turn: u64 },
    /// a linked project and its other side were reconciled: how they stand (sync::Standing::json)
    /// a repository was fetched into a new folder (or not, and why), asked for from the window `label`
    Fetched { label: String, done: Result<PathBuf, String> },
    /// the signing in with GitHub: a code to confirm, signed in, or not
    GitHub(github::News),
    /// the signed-in user's token is about to end: renewed
    GitHubRenew { turn: u64 },
    /// asked: the user's joining (the conflicts' window): if it did not go, that is said
    Reconciled { root: PathBuf, standing: Value, asked: bool },
    /// the web app's answer about a project's pasteboard (paste.rs), for the window that asked
    Paste { label: String, said: Value },
    /// time to look whether the other side of a linked project has something new
    SyncTick,
    /// asked: the page's doing (projects taken in), so what went wrong is said, and the folder told anew
    Snapshotted { root: PathBuf, kept: bool, skipped: Vec<String>, error: Option<String>, asked: bool },
    /// time to look for a newer version of the app (update.rs), and what the look found
    UpdateTick,
    Update(update::News),
    /// the page said Check Now, Restart to Update or Later — done with every window in its place
    /// (a message is handled with its own window taken out of the list); and the last window gone while restarting
    UpdateDo(&'static str),
}

#[derive(Clone, Copy)]
pub enum Pick {
    File,
    Folder,
    Reference,
    /// the folder a repository fetched from GitHub is put in
    Parent,
}

#[cfg(not(windows))]
pub const ORIGIN: &str = "md://localhost";
#[cfg(windows)]
pub const ORIGIN: &str = "http://md.localhost";

/// What the protocol's side and the shell's thread both see.
pub struct Shared {
    pub pages: Mutex<HashMap<String, String>>, // window -> its page
    pub blank: Mutex<String>,                  // a window that has no page yet
    pub assets: PathBuf,
}

pub static SHARED: LazyLock<Shared> = LazyLock::new(|| Shared { pages: Mutex::default(), blank: Mutex::default(), assets: find_assets() });

/// Where the page's files are: named (tests), the checkout this was built from (so a change to
/// the page needs no build), or beside the program, where a bundle puts them.
fn find_assets() -> PathBuf {
    let has = |d: &Path| d.join("viewer.js").is_file();
    if let Some(d) = std::env::var_os("MDVIEW_ASSETS").map(PathBuf::from).filter(|d| has(d)) {
        return d;
    }
    let exe = std::env::current_exe().ok().and_then(|p| crate::scan::canon(p).ok());
    let beside = exe.as_deref().and_then(Path::parent).map(Path::to_path_buf).unwrap_or_default();
    let checkout = Path::new(env!("CARGO_MANIFEST_DIR")).parent().map(Path::to_path_buf).unwrap_or_default();
    let found = [checkout.clone(), beside.clone(), beside.join("../lib/mdview"), beside.join("../lib/Markdown Notes"), beside.join("../Resources")].into_iter().find(|d| has(d));
    found.map(|d| crate::scan::canon(&d).unwrap_or(d)).unwrap_or(checkout)
}

fn mime(path: &Path) -> &'static str {
    match scan::ext_of(path).as_str() {
        "js" | "mjs" => "text/javascript",
        "css" => "text/css",
        "html" | "htm" => "text/html",
        "json" => "application/json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "pdf" => "application/pdf",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "ogg" | "opus" => "audio/ogg",
        "m4a" => "audio/mp4",
        "flac" => "audio/flac",
        "webm" => "video/webm",
        "mp4" => "video/mp4",
        "mkv" => "video/x-matroska",
        "mov" => "video/quicktime",
        "ogv" => "video/ogg",
        "md" | "markdown" | "txt" => "text/plain",
        _ => "application/octet-stream",
    }
}

fn plain(status: StatusCode) -> Response<Vec<u8>> {
    Response::builder().status(status).body(Vec::new()).unwrap()
}

fn html(text: String) -> Response<Vec<u8>> {
    Response::builder().header(header::CONTENT_TYPE, "text/html; charset=utf-8").header(header::CACHE_CONTROL, "no-store").body(text.into_bytes()).unwrap()
}

/// A file, or the part of it that was asked for (sound and film are read in pieces).
fn file(path: &Path, range: Option<&str>) -> Response<Vec<u8>> {
    let Ok(mut f) = std::fs::File::open(path) else { return plain(StatusCode::NOT_FOUND) };
    let Ok(meta) = f.metadata() else { return plain(StatusCode::NOT_FOUND) };
    if !meta.is_file() {
        return plain(StatusCode::NOT_FOUND);
    }
    let size = meta.len();
    let res = Response::builder().header(header::CONTENT_TYPE, mime(path)).header(header::CACHE_CONTROL, "no-store").header(header::ACCEPT_RANGES, "bytes");
    let asked = range.and_then(|r| r.strip_prefix("bytes=")).and_then(|r| r.split_once('-')).and_then(|(a, b)| {
        let last = size.checked_sub(1)?;
        match (a.trim().parse::<u64>().ok(), b.trim().parse::<u64>().ok()) {
            (Some(a), b) if a <= last => Some((a, b.unwrap_or(last).min(last))),
            (None, Some(n)) if n > 0 => Some((size.saturating_sub(n), last)), // (the last n bytes)
            _ => None,
        }
    });
    let mut body = Vec::new();
    match asked {
        Some((a, b)) if a <= b => {
            // (a part of the file at a time: a film asked for "from here to the end" is not read into
            // memory to its end — the player asks for what follows)
            let b = b.min(a + 32 * 1024 * 1024 - 1);
            if f.seek(SeekFrom::Start(a)).is_err() || f.take(b - a + 1).read_to_end(&mut body).is_err() {
                return plain(StatusCode::INTERNAL_SERVER_ERROR);
            }
            res.status(StatusCode::PARTIAL_CONTENT).header(header::CONTENT_RANGE, format!("bytes {a}-{b}/{size}")).body(body).unwrap()
        }
        _ => match f.read_to_end(&mut body) {
            Ok(_) => res.body(body).unwrap(),
            Err(_) => plain(StatusCode::INTERNAL_SERVER_ERROR),
        },
    }
}

fn serve(path: &str, range: Option<&str>) -> Response<Vec<u8>> {
    if let Some(rest) = path.strip_prefix("/shell/") {
        let label = rest.split('/').next().unwrap_or("");
        let page = SHARED.pages.lock().unwrap().get(label).cloned();
        return html(page.unwrap_or_else(|| SHARED.blank.lock().unwrap().clone()));
    }
    if let Some(rel) = path.strip_prefix("/app/") {
        let rel = Path::new(rel);
        if rel.components().all(|c| matches!(c, Component::Normal(_))) {
            return file(&SHARED.assets.join(rel), range);
        }
        return plain(StatusCode::FORBIDDEN);
    }
    if let Some(rest) = path.strip_prefix("/file") {
        // (a picture a note names that is not where the link says: in the base folder's assets — scan::found)
        return file(&scan::found(Path::new(if cfg!(windows) { rest.trim_start_matches('/') } else { rest })), range);
    }
    plain(StatusCode::NOT_FOUND)
}

#[tauri::command]
fn msg(window: tauri::WebviewWindow, tx: tauri::State<'_, Sender<Event>>, json: String) {
    let _ = tx.send(Event::Msg { label: window.label().to_string(), json });
}

fn main() {
    // (the network of the history's other side: a connection that hangs — the Wi-Fi gone in the
    // middle of it — is given up, not waited for without end by the thread everything runs on)
    unsafe {
        let _ = git2::opts::set_server_connect_timeout_in_milliseconds(15_000);
        let _ = git2::opts::set_server_timeout_in_milliseconds(30_000);
    }
    let (tx, rx) = std::sync::mpsc::channel::<Event>();
    let args: Vec<String> = std::env::args().skip(1).collect();
    // (`mdview paste …`: a command, no window — the running application is asked, paste.rs)
    if args.first().is_some_and(|a| a == "paste") {
        std::process::exit(paste::cli(&args[1..]));
    }
    let cwd = std::env::current_dir().map(|d| scan::s(&d)).unwrap_or_default();
    let _ = tx.send(Event::Open { args, cwd });

    // (what the desktop knows the app's windows by: the desktop entry's StartupWMClass)
    #[cfg(target_os = "linux")]
    gtk::glib::set_prgname(Some("dev.henri.MdView"));
    // (WebKit's DMA-BUF renderer is left on: it draws with the GPU. Without it every frame is the whole window painted
    // by the processor — on Henri's laptop (i5-6200U, a screen of 2160×1440 at twice the size) a note on a ground scrolled
    // at 40 to 65 ms a frame, a PDF at 45, the sidebar's sheets at 70, a whiteboard moved at 50; with it all of them at
    // 17 (`dev/rig.sh scrollperf`, `boardperf`, `sbscroll`, measured on the desktop itself — the nested rig's compositor
    // takes its frames too slowly to say). It was off from 2026-10-14 to 2026-10-24 for a frame now and then that was
    // half the last one moved by the wheel's step, scrolled up (`dev/rig.sh scrollup`). A value given from
    // outside wins: `WEBKIT_DISABLE_DMABUF_RENDERER=1` turns it off again)

    let again = tx.clone();
    let events = tx.clone();
    let start = Mutex::new(Some((tx.clone(), rx)));
    let app = tauri::Builder::default()
        // (first of all: a second start hands its files to the running one and is gone)
        .plugin(tauri_plugin_single_instance::init(move |_app, argv, cwd| {
            let _ = again.send(Event::Open { args: argv.into_iter().skip(1).collect(), cwd });
        }))
        .plugin(tauri_plugin_dialog::init());
    // (the updater only where the app puts a new version in place itself: an AppImage, the Windows
    // installer's program — never a checkout's build, update.rs)
    #[cfg(any(target_os = "linux", windows))]
    let app = if update::KIND.updates_itself() { app.plugin(tauri_plugin_updater::Builder::new().build()) } else { app };
    let app = app
        .manage(tx)
        .invoke_handler(tauri::generate_handler![msg])
        .register_asynchronous_uri_scheme_protocol("md", |_ctx, request, responder| {
            let path = scan::unquote(request.uri().path());
            let range = request.headers().get(header::RANGE).and_then(|r| r.to_str().ok()).map(String::from);
            if path.starts_with("/shell/") {
                responder.respond(serve(&path, None));
            } else {
                std::thread::spawn(move || responder.respond(serve(&path, range.as_deref())));
            }
        })
        .on_window_event(move |window, event| {
            let label = window.label().to_string();
            match event {
                // (whether it may go is the shell's to say: the page may have text to hand over)
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    let _ = events.send(Event::CloseRequested { label });
                }
                tauri::WindowEvent::Destroyed => {
                    let _ = events.send(Event::Closed { label });
                }
                tauri::WindowEvent::Focused(true) => {
                    let _ = events.send(Event::Focused { label });
                }
                _ => {}
            }
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            if let Some((tx, rx)) = start.lock().unwrap().take() {
                std::thread::spawn(move || shell::run(handle, tx, rx));
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("mdview could not start");
    app.run(|_app, event| {
        // Stays resident for a while after the last window closes, so reopening is instant;
        // the shell ends the process itself (Event::Idle).
        if let tauri::RunEvent::ExitRequested { api, code: None, .. } = event {
            api.prevent_exit();
        }
    });
}
