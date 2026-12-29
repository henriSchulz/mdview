//! What the page asks of Claude: a graphic drawn, the chat and Transform with AI, the words that
//! may come next (ai.rs does the asking).

use super::*;

impl Win {
    /// The messages for a graphic, the chat and a continuation (messages.rs hands them over).
    pub(super) fn on_claude_message(&mut self, app: &mut App, msg: &Value) {
        let text_of = |key: &str| msg[key].as_str().unwrap_or("");
        match text_of("type") {
            "graphic" => app.illustrator.draw(Drawing {
                label: self.label.clone(),
                id: msg["id"].clone(),
                text: take(text_of("text"), 6000),
                image: msg["image"].as_str().filter(|i| !i.is_empty()).map(String::from),
                previous: msg["previous"].as_str().filter(|p| !p.is_empty()).map(String::from),
                change: Some(take(text_of("change"), 3000)).filter(|c| !c.is_empty()),
            }),
            "graphic-cancel" => app.illustrator.stop(&self.label),
            // Claude asked about a part of the note (transform), the whole of it (chat) or the whiteboard that is open (board):
            // its answer comes in pieces (MdView.aiDelta) and ends (MdView.aiDone). Not where AI is turned off in the settings.
            "ai-ask" => {
                let prefs = app.prefs();
                let (channel, id) = (text_of("channel").to_string(), msg["id"].clone());
                if prefs.get("aiOn") == Some(&Value::Bool(false)) || !matches!(channel.as_str(), "transform" | "chat" | "board" | "improve" | "find") {
                    return self.js("MdView.aiDone", &[id, Value::Null, json!("AI is turned off in the settings")]);
                }
                let model = prefs.get("aiClaude").and_then(Value::as_str).filter(|m| (2..=60).contains(&m.len()) && m.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))).unwrap_or("").to_string();
                // the AI search (viewer/search.js): the page words the question; Gemini where there is a key, else claude
                if channel == "find" {
                    let prompt = take(text_of("prompt"), 60_000);
                    app.talker.find(self.label.clone(), id, prompt, if model.is_empty() { "haiku".to_string() } else { model });
                    return;
                }
                let (name, note) = (take(text_of("name"), 200), take(text_of("note"), 120_000));
                let whole = if note.trim().is_empty() { String::new() } else { format!("The note{}:\n<note>\n{note}\n</note>\n\n", if name.is_empty() { String::new() } else { format!(" “{name}”") }) };
                // (a whiteboard open: what is on it, as board/claude.js tells it — for the board's own question and for the chat)
                let board = take(text_of("board"), 240_000);
                let board = if board.trim().is_empty() { String::new() } else { format!("The board:\n<board-now>\n{board}\n</board-now>\n\n") };
                // (Improve: the strokes chosen on a board and nothing else — no note, no board round them; the picture is theirs alone)
                let (system, prompt) = if channel == "improve" {
                    (ai::IMPROVE_SYSTEM.to_string(), format!("The strokes chosen:\n<strokes>\n{}\n</strokes>", take(text_of("strokes"), 120_000)))
                } else if channel == "board" {
                    // (a board that stands in a note: the note goes along — its task, its words — Henri, 2026-11-19: „besseres
                    // Zusammenspiel zwischen whiteboard und notizen“)
                    let in_note = if whole.is_empty() { String::new() } else { format!("{whole}The board stands in this note: what it is about is said there.\n\n") };
                    (ai::board_system(false), format!("{in_note}{board}What the user asks: {}", take(text_of("instruction"), 4000)))
                } else if channel == "transform" {
                    (ai::TRANSFORM_SYSTEM.to_string(), format!("{whole}The selected part of the note:\n<selection>\n{}\n</selection>\n\nWhat to do with the selected part: {}\n\nReply with the Markdown that takes its place, and nothing else.", take(text_of("selection"), 60_000), take(text_of("instruction"), 4000)))
                } else {
                    let said: Vec<String> = msg["messages"].as_array().map(Vec::as_slice).unwrap_or_default().iter().rev().take(30).rev()
                        .filter_map(|m| Some(format!("{}: {}", if m["role"] == "assistant" { "Assistant" } else { "User" }, take(m["text"].as_str()?, 20_000))))
                        .collect();
                    let chosen = take(text_of("selection"), 20_000);
                    let chosen = if chosen.trim().is_empty() { String::new() } else { format!("What the user has selected in the note right now:\n<selection>\n{chosen}\n</selection>\n\n") };
                    let at = take(text_of("where"), 400);
                    let at = if at.trim().is_empty() { String::new() } else { format!("The user is looking at the page “{}” of the note right now: “this page”, “the subpage”, “here” mean that page.\n\n", at.trim()) };
                    let system = if !board.is_empty() { ai::board_system(true) } else if truthy(&msg["edit"]) { ai::CHAT_EDIT_SYSTEM.to_string() } else { ai::CHAT_SYSTEM.to_string() };
                    (system, format!("{whole}{board}{at}{chosen}The conversation so far:\n\n{}\n\nReply as the assistant to the user's last message.", said.join("\n\n")))
                };
                // what else the chat was given to read: other notes of the folder, the whole folder, files chosen in the system's window
                let (mut more, mut attach) = (String::new(), Vec::new());
                // (what the window shows of the board, as a picture the page drew — a PNG that goes with the question; the page sends
                // one only where the board's text does not say all: ink, pictures, a PDF)
                let png = |b64: &str| base64::engine::general_purpose::STANDARD.decode(b64).ok().filter(|d| d.len() <= 20_000_000 && d.starts_with(b"\x89PNG"));
                let mut pictures: Vec<(String, Vec<u8>)> = Vec::new();
                if !(board.is_empty() && channel != "improve") {
                    if let Some(d) = png(text_of("picture")) {
                        pictures.push((if channel == "improve" { "The strokes chosen, as they look:" } else { "What the window shows of the whiteboard now:" }.to_string(), d));
                    }
                }
                // (no board open: the whiteboards of the note, and those given beside it, as the note shows them — their files'
                // text says nothing Claude can read)
                if channel == "chat" && board.is_empty() {
                    let mut room = 30_000_000usize;
                    for b in msg["boards"].as_array().map(Vec::as_slice).unwrap_or_default().iter().take(6) {
                        let Some(d) = png(b["png"].as_str().unwrap_or("")) else { continue };
                        if d.len() > room {
                            continue;
                        }
                        room -= d.len();
                        let name = take(b["name"].as_str().unwrap_or(""), 120);
                        pictures.push((if b["of"] == "note" { format!("The whiteboard “{name}” that stands in the note, as it looks:") } else { format!("The whiteboard “{name}” the user gave you to read, as it looks:") }, d));
                    }
                }
                if channel == "chat" {
                    let mut room = 400_000usize; // (letters of other documents, all told: what fits a question)
                    let put = |more: &mut String, path: &Path, room: &mut usize| -> bool {
                        let Ok(text) = scan::read_text(path, Some(2_000_000)) else { return false };
                        let text = take(&text, 80_000);
                        if text.len() > *room {
                            return false;
                        }
                        *room -= text.len();
                        more.push_str(&format!("<document name=\"{}\">\n{text}\n</document>\n\n", name_of(path).replace('"', "'")));
                        true
                    };
                    for c in msg["context"].as_array().map(Vec::as_slice).unwrap_or_default().iter().take(40) {
                        let path = c["path"].as_str().map(PathBuf::from).unwrap_or_default();
                        match c["kind"].as_str() {
                            // (a note: one of the folder's, as the sidebar lists them)
                            Some("note") if self.note_paths.contains(&s(&path)) => {
                                put(&mut more, &path, &mut room);
                            }
                            Some("folder") => {
                                let mut notes: Vec<PathBuf> = self.note_paths.iter().map(PathBuf::from).filter(|p| scan::is_md(p) && Some(p) != self.path.as_ref()).collect();
                                notes.sort_by(|a, b| mtime(b).unwrap_or(0.0).total_cmp(&mtime(a).unwrap_or(0.0))); // (what was written last first: it is what fits when not all does)
                                let left: Vec<String> = notes.iter().filter(|p| !put(&mut more, p, &mut room)).map(|p| name_of(p)).collect();
                                if !left.is_empty() {
                                    more.push_str(&format!("(Notes of the folder that are not given here, for their length: {}.)\n\n", take(&left.join(", "), 4000)));
                                }
                            }
                            // (a file from elsewhere: only one that was chosen in the system's window — text as text, anything else for Claude to read)
                            Some("file") if self.ai_files.contains(&path) && path.is_file() => {
                                let texty = !scan::IMAGE_EXT.contains(&scan::ext_of(&path).as_str()) && !is_pdf(&path) && fs::metadata(&path).is_ok_and(|m| m.len() <= 2_000_000) && fs::read(&path).is_ok_and(|b| std::str::from_utf8(&b).is_ok());
                                if !(texty && put(&mut more, &path, &mut room)) && fs::metadata(&path).is_ok_and(|m| m.len() <= 30_000_000) {
                                    attach.push(path);
                                }
                            }
                            _ => {}
                        }
                    }
                    if !more.is_empty() {
                        more = format!("Other documents the user gave you to read:\n\n{more}");
                    }
                }
                let effort = if board.is_empty() && channel != "improve" { "" } else { "low" }; // (a board's answer is watched as it comes: begun soon)
                app.talker.ask(Talk { label: self.label.clone(), id, channel, system, prompt: format!("{more}{prompt}"), model, attach, pictures, effort });
            }
            // files for Claude to read, chosen in the system's own window; what was chosen comes back as "ai-picked", with this window's word
            "ai-pick" => {
                let Some(window) = &self.window else { return };
                let (tx, label, token) = (app.tx.clone(), self.label.clone(), self.ai_token.clone());
                app.handle.dialog().file().set_parent(window).set_title("Add to the Conversation").pick_files(move |paths| {
                    let paths: Vec<String> = paths.unwrap_or_default().into_iter().filter_map(|p| p.into_path().ok()).map(|p| s(&p)).collect();
                    let _ = tx.send(Event::Msg { label, json: json!({ "type": "ai-picked", "token": token, "paths": paths }).to_string() });
                });
            }
            "ai-picked" if text_of("token") == self.ai_token => {
                let mut list = Vec::new();
                for p in msg["paths"].as_array().map(Vec::as_slice).unwrap_or_default().iter().filter_map(Value::as_str).map(|p| resolve(Path::new(p))).filter(|p| p.is_file()).take(12) {
                    list.push(json!({ "path": s(&p), "name": name_of(&p) }));
                    self.ai_files.insert(p);
                }
                self.js("MdView.aiPicked", &[json!(list)]);
            }
            "ai-stop" => app.talker.stop(&self.label, text_of("channel")),
            "graphic-image" => self.graphic_image(app, text_of("how"), text_of("data")),
            "graphic-save" => self.save_graphic(app, text_of("svg"), text_of("name")),
            "complete" => {
                // the next words for what is being written (active/ghost.js); only when switched on
                let prefs = app.prefs();
                if truthy(&prefs["aiComplete"]) && truthy(&prefs["aiOn"]) {
                    let before: Vec<char> = text_of("before").chars().collect();
                    let before: String = before[before.len().saturating_sub(6000)..].iter().collect();
                    let model = ai::ai_model(prefs["aiModel"].as_str().unwrap_or(""));
                    let tx = app.tx.clone();
                    app.completer.get_or_insert_with(|| Completer::new(tx)).ask(&self.label, msg["id"].clone(), before, take(text_of("after"), 1000), model);
                }
            }
            _ => {}
        }
    }
}
