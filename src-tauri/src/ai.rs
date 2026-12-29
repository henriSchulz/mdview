//! The two things asked of a model: the next words while typing (Gemini, over HTTPS) and a
//! figure drawn as SVG (the claude command line tool). Both off the window's thread.

use std::fs;
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::Sender;
use std::sync::{Arc, Condvar, LazyLock, Mutex};
use std::time::{Duration, Instant};

use regex::{Captures, Regex};
use serde_json::{json, Value};

use crate::theme::home;
use crate::Event;

pub const AI_MODEL: &str = "gemini-3.5-flash-lite";
const AI_HOST: &str = "generativelanguage.googleapis.com";
const AI_SYSTEM: &str = "You are the autocomplete of a note-taking app. The user's note is given with the caret \
marked as <caret/>. Reply with the text that continues at the caret and nothing else: at \
most twelve words, finishing the current clause or sentence, in the language of the note, \
in its tone. Do not repeat text that is already there, do not add quotes or explanations. \
If the note uses Markdown or LaTeX there, continue in it; inside a formula ($…$ or $$…$$) \
reply with LaTeX only, inside a code span or a fenced code block with code in its \
language only. If nothing sensible follows, reply with nothing.";

const GRAPHIC_SYSTEM: &str = r##"You draw technical illustrations as SVG. Reply with one complete SVG document and nothing else — no prose, no code fence.

Style (always):
- Clean, calm line drawing in the manner of a well-typeset textbook. One stroke width (1.6) for everything that is drawn, 1 for hairlines such as dimension or grid lines; round line caps and joins.
- Geometry on an 8-unit grid; wires horizontal or vertical with right angles; symbols aligned; generous, even spacing. Nothing overlaps; labels never touch lines.
- Colour: strokes and text use currentColor. At most one accent colour (#0a84ff) for the one thing the figure is about, and its 12 % tint for fills. No gradients, no shadows, no backgrounds.
- Text: font-family "Inter", system-ui, sans-serif; 13 px for labels, 11 px for secondary text; variables in italics; text-anchor chosen so labels sit centred on or next to what they name. Labels in the language of the request.
- Standard symbols: circuits use IEC symbols (resistor as a rectangle, capacitor as two plates, ground, sources as circles), junction dots where wires join; logic uses the distinctive-shape gates (AND, OR, NOT bubble, XOR) with inputs left and outputs right; RTL and block diagrams use rounded rectangles for modules, trapezoids for multiplexers, a triangle marker for clocked registers, buses as thicker lines with a slash and width; arrows have small filled heads.
- The <svg> has xmlns, a viewBox that fits the drawing with 16 units of margin, width and height attributes equal to the viewBox size, and this first child, exactly:
  <style>:root{color:#1d1d1f}@media (prefers-color-scheme:dark){:root{color:#f5f5f7}}text{font-family:Inter,system-ui,sans-serif;fill:currentColor}</style>
- No scripts, no external references, no images, no foreignObject."##;

/// What Claude is told when it works on a part of a note (Transform with AI).
pub const TRANSFORM_SYSTEM: &str = r##"You work inside a note-taking app on one part of a Markdown note. The user selected that part and says what to do with it.
Reply with exactly the Markdown that is to stand in the note — the whole result, nothing else: no introduction, no explanation, no remarks, no code fence around it.
- Keep the note's own Markdown as it is written: headings, lists, task lists (- [ ]), tables, quotes and callouts (> [!note]), code fences with their language, footnotes, [[wikilinks]], links and pictures (never change an address or a file name), front matter.
- Formulas are LaTeX: $…$ in a line, $$…$$ as a block. Keep them, and write new ones that way.
- A drawing, figure or diagram is one complete <svg> element in a code fence with the language svg (```svg): with xmlns="http://www.w3.org/2000/svg", a viewBox and a width, self-contained (no scripts, no outside files), and readable on a light and on a dark page (use currentColor for lines and text unless a colour means something). The app shows the fence as the picture. A flow chart or sequence chart may be a ```mermaid fence instead.
- Write in the language of the selected part unless told otherwise. Keep its tone unless told otherwise.
- Do not add what was not asked for; do not leave out what was not to be removed.
- If the instruction asks for something that is not text for the note (a question about it, say), answer it briefly as text for the note all the same."##;
/// … and when the chat is to change the note itself (its Edit mode): what it changes comes as edits the app carries out.
pub const CHAT_EDIT_SYSTEM: &str = r##"You are the assistant inside a note-taking app, in its edit mode: you change the user's note (Markdown, given to you) yourself. The app carries out your edits at once; the user can undo them.
- Say in one or two short sentences what you change, in the language the user writes in. Then give the edits. Nothing after them.
- An edit is:
<edit>
<find>
a passage copied from the note exactly as it stands there — whole lines, every character and line break as given, long enough to occur only once
</find>
<replace>
what is to stand in its place
</replace>
</edit>
- To add something new, find the passage it goes next to and repeat that passage in <replace> together with the new text. An empty <find></find> adds the <replace> text at the end of the note. An empty <replace></replace> deletes the passage.
- One edit for each place that changes; keep each as small as the change, but never cut a block (a paragraph, a list, a table, a code fence, a callout) in the middle of a line. Edits must not overlap. For a rewrite of the whole note, one edit per section.
- Change only what was asked for. Keep the note's own Markdown: headings, lists, task lists (- [ ]), tables, callouts (> [!note]), code fences with their language, [[wikilinks]], links, pictures and comment lines (<!-- … -->) — never change an address or a file name. Formulas are LaTeX ($…$, $$…$$). A drawing is one complete <svg> in a ```svg fence.
- A note can hold pages of its own: everything between a line <!-- page: Name --> and its closing line <!-- /page --> is that page's content (pages can lie in pages). The app shows a page as one line where it lies, and its content when it is opened. Pages are part of the note: read them and edit in them like anywhere else. To put something into a page, find a passage inside it — or its closing line together with the line before it — and repeat that with the new text. A new page is an opening line, an empty line, its content, an empty line, a closing line. Every opening line keeps its closing line. A page's look is a word before the colon (<!-- page card: Name --> shows it as a card, <!-- page: Name --> as a row; a colour may follow: <!-- page card blue: Name -->); to rename a page change only its name.
- If the user only asks a question, answer it briefly and give no edit. If what they ask cannot be done by editing the note, say so."##;
/// … and when it is talked to about a whole note (the chat).
pub const CHAT_SYSTEM: &str = r##"You are the assistant inside a note-taking app. The user's note is given to you (Markdown); they ask about it or ask you to write for it.
- Answer briefly and to the point, in the language the user writes in, as Markdown. Formulas are LaTeX: $…$ in a line, $$…$$ as a block. A drawing, figure or diagram is one complete <svg> element in a code fence with the language svg (```svg): with xmlns="http://www.w3.org/2000/svg", a viewBox and a width, self-contained, readable on a light and on a dark page (currentColor for lines and text unless a colour means something); the app shows the fence as the picture. A flow chart may be a ```mermaid fence.
- When the user asks for something that is to stand in the note — a paragraph, a summary to keep, a list, a table, a section, a formula, a rewrite — put exactly that content between <insert> and </insert>, as the Markdown that goes into the note. Outside of it at most one short sentence. One <insert> for each piece that could be put in by itself. The app shows it with a button that puts it into the note.
- A question about the note is answered directly, without <insert>.
- A note can hold pages of its own: everything between a line <!-- page: Name --> and its closing <!-- /page --> is that page's content. They are part of the note you are given; what you write between <insert> tags is put on the page the user is looking at.
- Inside <insert> keep to the note's own Markdown: headings, lists, task lists, tables, callouts (> [!note]), code fences, [[wikilinks]]. Never invent addresses or file names.
- You cannot change the note yourself and have no tools; say so if asked to do something you cannot."##;

/// What Claude may do on a whiteboard (board/claude.js reads it): the steps, for the board's own question and for the chat.
pub const BOARD_STEPS: &str = r##"How you change the board: one block
<board>
one step per line, each a JSON object on a line of its own
</board>
The app does each step as soon as its line is complete; the user can undo all of them at once. Coordinates are the board's pixels: x to the right, y downward.
Work by hand, as a person with a pen on a tablet does: what you draw is strokes of ink, what you write is handwriting — drawn letter by letter as strokes of ink, or with the step "write", as the user's request says. Arrows, frames round words, underlines, ticks, crosses and connecting lines are strokes too. Text boxes, sticky notes, shapes, lines and tables only when the user asks for them by that name, or to change ones that are there.
Steps:
- {"add":"write","x":0,"y":0,"text":"Words by hand","size":28,"c":"auto"} — handwriting: x, y its top left; size the height of a capital letter (small letters about two thirds of it; 20–40 for notes, more for a title); a letter is about 0.6 × size wide; lines ("\n" in text) stand 1.75 × size apart; "maxw":400 breaks the lines at that width; "style":"script" writes joined-up instead of print. Its strokes are listed as one, by the writing's id. Handwriting has the letters, digits and signs of a keyboard, umlauts, ß and accented letters, arrows (→ ← ↑ ↓ ↔ ⇒ ⇐), ✓ ✗ ° ≈ ≠ ≡ ≤ ≥ ± × ÷ · − √ ∞ • €, the Greek letters, ∈ ∉ ∀ ∃ ∫ ∑ ∏ ∂ ∇ ⊂ ⊆ ∪ ∩ ∧ ∨ ¬ ℝ ℕ ℤ ℚ ℂ, and raised and lowered digits (² ³ ₁ ₂); nothing else — no emoji: draw such things as strokes. A formula is never written as typed text — no ^ or _, no a/b for a fraction, no sqrt(…), no * for a product: it goes into the text as LaTeX between dollars, within a line of words or as a line of its own ("Koeffizient = $\frac{1}{5z^4} = \frac{z}{5}$ (da $z^5 = 1$)", "$\sqrt{a^2 + b^2}$", "$\sum_{i=1}^{n} x_i$"), and the app writes it as a hand does: a fraction's parts one over the other with a bar between, exponents raised, indices lowered, a root's sign drawn, brackets as tall as what they hold. A line that holds a fraction takes about twice the room of a line of words, half of it above and half below: give it that room — an underline, a frame or the next step's y goes that much further from it (the lines of one "write" make room for each other themselves).
- {"add":"ink","tool":"pen","c":"auto","w":3,"d":"M 0 0 C 20 -30, 60 -30, 80 0"} — a stroke of ink, drawn as by hand, along an SVG path (M L H V C S Q T Z; a path of several M parts is several strokes) — or "pts":[[x,y],…] instead of "d". tool: "pen" (lines and writing, w 1–8), "pencil" (sketching, w 1.5–9), "mono" (an even line), "marker" (see-through, wide, w 8–36, for highlighting). "sharp":true draws straight between the points.
- {"add":"text","x":0,"y":0,"w":300,"h":44,"text":"Words","size":24} — a text (size 12–64; "align":"left|center|right"; "ts":{"bold":true}).
- {"add":"sticky","x":0,"y":0,"w":180,"h":180,"text":"Idea","fill":"#ffe27a"} — a sticky note (fill: #ffe27a yellow, #ffc078 orange, #ffb3c7 pink, #d9c2ff purple, #b5dcff blue, #bfe8b0 green, #e3e3e6 grey).
- {"add":"shape","shape":"ellipse","x":0,"y":0,"w":120,"h":80,"fill":"none","c":"auto","sw":2,"text":""} — a shape: rect, round, ellipse, triangle, diamond, star, hexagon; fill a colour or "none"; c and sw its outline; text inside it.
- {"add":"line","p":[x1,y1,x2,y2],"c":"auto","w":2,"arrow":true} — a line or arrow; "from":{"id":…} and "to":{"id":…} join its ends to things, which it then follows; "route":"corner" or "curve".
- {"add":"table","x":0,"y":0,"cols":[120,120],"rows":[36,36],"cells":[["a","b"],["c","d"]]} — a table.
- "as":"name" on an add gives the new thing a name the later steps of this answer may use wherever an id goes.
- The strokes of a handwritten text are listed once, by the writing's id; set, move and del with that id work on all of them (an id of a single stroke on that one).
- {"set":"<id>", …fields} changes fields of a thing (e.g. "text", "fill", "x", "w", "size", "c"); {"move":"<id>","dx":40,"dy":0} moves it; {"del":"<id>"} takes it away, {"del":["<id>","<id>",…]} several at once — whatever is to go goes in one del, never one del for each stroke. Any thing on the board may be changed, moved or taken away, also what the user made.
Colours: "auto" (the board's ink: dark on a light board, light on a dark one) or "#rrggbb". Begin within the part of the board the window shows unless told otherwise, and keep clear of what is there unless the drawing is about it; what does not fit there goes on below it — never make content shorter to fit the window. A sketch is many strokes: outlines first, then details, curves where things are round; draw it as a person draws, not as a diagram of boxes, unless a diagram is asked for. Over a PDF, the pages are boxes on the board: draw and write on the page the user looks at; to highlight a line of the PDF, a marker stroke along it. Text on the board is in the user's language unless told otherwise. A picture of what the window shows, if given, is the truth about what is there. Begin at once and put the steps out in the order a person draws them: the user watches the drawing grow as you write.
Notes, a summary, a study sheet (a "Lernzettel"): as complete as the topic and the request call for — every part the user names, with its definitions, formulas, steps and examples, in headings and short lines as a good student writes them; one asked to be large, detailed or thorough fills two to four pages of A4 or more (a page holds some 30 lines of handwriting at size 16–20): don't stop at one page or squeeze it to fit — go on below, written to its end."##;
/// … when the board itself asks (its own button, or a part of it chosen and asked about).
pub const BOARD_SYSTEM: &str = "You draw on a whiteboard inside a note-taking app. The user says what to draw or change; you do it with steps the app carries out. Reply with at most one short sentence in the user's language, then the block of steps, and nothing after it. If what is asked is no drawing or change, answer in one or two sentences without a block.";
/// … when strokes chosen on a board are to be made nicer (Improve): nothing but them, and as quick as can be. Claude reads
/// which strokes are which letter, the app sets them straight (board/claude.js: line) — strokes traced over kept an ugly
/// hand ugly, words written anew in the app's hand no longer looked human (Henri, 2026-11-02).
pub const IMPROVE_SYSTEM: &str = r##"You make handwriting and hand drawings nicer in a note-taking app. The user chose some strokes of ink — words, a formula, a sketch or a diagram — and pressed Improve. The result must stay the user's own hand: their letters, only set straight and drawn more calmly — nicer, and still plainly written by a person.
First read what is written and see what is drawn (the picture shows it; the strokes are listed in the order they were drawn). Then:
- What is written — words, numbers, the letters, digits and signs of a formula — is told a line at a time; the app sets its letters straight itself (each to the baseline and the height of its kind, even room between letters and words, calmer lines) and keeps their shapes:
  {"line":"Hallo","base":150,"cap":110,"xh":60,"letters":[["H",["<id>","<id>"]],["a",["<id>"]],["l",["<id>"]],["l",["<id>"]],["o",["<id>"]]]}
  line: the text as written; letters: every letter, digit or sign of it in order — an exponent or an index as the raised or lowered sign it is (² ³ ⁿ ⁻¹, ₁ ₂ ᵢ ₙ), so that it keeps its height —, each with the ids of the strokes it is made of (a stroke that runs on into the next letter belongs to the one it begins); base: the y of the line's baseline, where letters without descenders stand; cap: the height a capital or tall letter (b, d, h, k, l) should have; xh: the height a small letter (a, c, e, m, n, o …) should have — from what most of the user's letters do, not from the odd one out.
- What is drawn — lines, arrows, frames, shapes, a sketch, a fraction bar, a root sign, an underline — is drawn anew clean along its own course: {"redraw":"<id>","d":"M 0 0 L 100 0"} (an SVG path, M L C Q, the same coordinates): straight lines straight, circles round, corners and joins meeting, arrowheads even, curves smooth. Several ids ("redraw":["<id>","<id>"]) become the parts of the path, one for each M, in order; ids left over are taken away.
- {"del":"<id>"} takes away a plain slip — a stray dot, a scribble by mistake.
Every stroke belongs to one step at most. You are given each stroke as a line — its id, its pen, its width, its box [x, y, width, height] and its path, in pixels from the top left of what was chosen, x to the right, y downward — and a picture of the strokes.
Reply with nothing but one block, and nothing before or after it:
<board>
one step per line, each a JSON object on a line of its own
</board>
Begin at once."##;
/// … and what the chat is told besides, while a whiteboard is open.
pub const BOARD_CHAT: &str = "The user has a whiteboard open (described below as “the board”), and on it you can draw: what is said above about having no tools does not hold for the board. When they ask you to draw on it, write on it or change it, always answer with a block of steps (<board> … </board>) after one short sentence — never only say that you will; the block is done on the board at once, so it is not repeated in an <insert>.";

/// The board's way of saying it, for its own question (chat: false) or the chat's.
pub fn board_system(chat: bool) -> String {
    if chat { format!("{CHAT_SYSTEM}\n\n{BOARD_CHAT}\n\n{BOARD_STEPS}") } else { format!("{BOARD_SYSTEM}\n\n{BOARD_STEPS}") }
}

/// What of the user's own Claude Code goes along when the app asks: none of their settings — their hooks and plugins would
/// run with every question and could change how Claude answers (Henri, 2026-11-02) — only the project's, of a folder the
/// app made itself, which has none. The login is not a setting: it holds. (--bare would drop the hooks too, and the login with them.)
const SETTINGS: [&str; 2] = ["--setting-sources", "project"];

/// One question to Claude: what it is told to be, what it is asked, and where the answer goes.
pub struct Talk {
    pub label: String,
    pub id: Value,
    pub channel: String, // one talk at a time for each: "transform", "chat", "board", "improve"
    pub system: String,
    pub prompt: String,
    pub model: String, // "": claude's own
    pub attach: Vec<PathBuf>, // files Claude is to read itself (a PDF, a picture): copied beside it, and the tool to read them given
    pub pictures: Vec<(String, Vec<u8>)>, // PNGs that go with the question itself, each said by its words — what a whiteboard's window shows, the note's whiteboards: no tool, no round to read them
    pub effort: &'static str, // "": claude's own; "low" where an answer is watched as it comes (a whiteboard), and thinking long first is waiting
}

/// Claude asked through the command line tool, its answer handed on as it comes. One talk for each
/// window and channel: a new one there, or stop, ends the one before — and only that one. (Review
/// 2026-11-17: one for each channel of the whole app — a chat asked in window B killed window A's,
/// whose page then waited for ever, and A's Stop ended B's answer.)
type Running = Mutex<HashMap<(String, String), (u64, Option<u32>)>>; // (window, channel) → (whose answer counts, its process)

pub struct Talker {
    tx: Sender<Event>,
    turn: Arc<AtomicU64>,
    running: Arc<Running>,
}

impl Talker {
    pub fn new(tx: Sender<Event>) -> Self {
        Talker { tx, turn: Arc::new(AtomicU64::new(0)), running: Arc::new(Mutex::new(HashMap::new())) }
    }

    pub fn stop(&self, label: &str, channel: &str) {
        if let Some((_, Some(pid))) = self.running.lock().unwrap().remove(&(label.to_string(), channel.to_string())) {
            kill(pid);
        }
    }

    /// The AI search's two questions (viewer/search.js): to Gemini where there is a key — a second or so —, else to claude.
    pub fn find(&self, label: String, id: Value, prompt: String, model: String) {
        const SYSTEM: &str = "Answer exactly as the message asks, with nothing else.";
        let Some(key) = ai_key().filter(|_| std::env::var_os("MDVIEW_TALK_FAKE").is_none()) else {
            return self.ask(Talk { label, id, channel: "find".into(), system: SYSTEM.into(), prompt, model, attach: Vec::new(), pictures: Vec::new(), effort: "low" });
        };
        self.stop(&label, "find");
        let tx = self.tx.clone();
        std::thread::spawn(move || {
            let body = json!({
                "systemInstruction": { "parts": [{ "text": SYSTEM }] },
                "contents": [{ "role": "user", "parts": [{ "text": prompt }] }],
                "generationConfig": { "temperature": 0, "maxOutputTokens": 1500, "thinkingConfig": { "thinkingLevel": "minimal" } },
            });
            let url = format!("https://{AI_HOST}/v1beta/models/{AI_MODEL}:generateContent");
            let sent = ureq::AgentBuilder::new().timeout(Duration::from_secs(30)).build()
                .post(&url).set("Content-Type", "application/json").set("x-goog-api-key", &key).send_string(&body.to_string());
            let said = match sent {
                Ok(res) => res.into_string().map_err(|e| e.to_string()),
                Err(ureq::Error::Status(status, res)) => Err(res.into_string().unwrap_or_else(|_| status.to_string())),
                Err(e) => Err(e.to_string()),
            };
            let (text, error) = match said {
                Ok(raw) => {
                    let data: Value = serde_json::from_str(&raw).unwrap_or(Value::Null);
                    let parts = data["candidates"][0]["content"]["parts"].as_array().cloned().unwrap_or_default();
                    (Some(parts.iter().filter_map(|p| p["text"].as_str()).collect()), None)
                }
                Err(e) => (None, Some(format!("Gemini: {}", e.chars().take(200).collect::<String>()))),
            };
            let _ = tx.send(Event::AiDone { label, id, text, error });
        });
    }

    pub fn ask(&self, t: Talk) {
        self.stop(&t.label, &t.channel);
        let mine = self.turn.fetch_add(1, Ordering::SeqCst) + 1;
        let key = (t.label.clone(), t.channel.clone());
        self.running.lock().unwrap().insert(key.clone(), (mine, None));
        let (tx, running) = (self.tx.clone(), self.running.clone());
        std::thread::spawn(move || {
            let (label, id) = (t.label.clone(), t.id.clone());
            let current = |running: &Running| running.lock().unwrap().get(&key).is_some_and(|(turn, _)| *turn == mine);
            let said = talk(&t, &tx, |pid| {
                let mut all = running.lock().unwrap();
                match all.get_mut(&key).filter(|(turn, _)| *turn == mine) {
                    Some(slot) => slot.1 = pid,
                    // (stopped before its process was known: it ends now, not after its ten minutes)
                    None => {
                        if let Some(p) = pid {
                            kill(p);
                        }
                    }
                }
            }, || current(&running));
            if !current(&running) {
                return; // stopped, or another question took its place
            }
            running.lock().unwrap().remove(&key);
            let (text, error) = match said {
                Ok(text) => (Some(text), None),
                Err(e) => (None, Some(e)),
            };
            let _ = tx.send(Event::AiDone { label, id, text, error });
        });
    }
}

/// The talk itself: the answer's pieces go out as they come; → all of it, or what went wrong.
fn talk(t: &Talk, tx: &Sender<Event>, pid: impl Fn(Option<u32>), current: impl Fn() -> bool) -> Result<String, String> {
    let piece = |text: &str| {
        let _ = tx.send(Event::AiDelta { label: t.label.clone(), id: t.id.clone(), text: text.to_string() });
    };
    if let Ok(fake) = std::env::var("MDVIEW_TALK_FAKE") {
        // (tests: no model — what is said is given, in two pieces: before "||" for a transform, after it for the chat;
        // CHANNEL names the channel, PICTURE whether a whiteboard's picture went along, and "please fail" in the question fails. The board's own question: MDVIEW_BOARD_FAKE, if set; Improve: MDVIEW_IMPROVE_FAKE)
        let mut both = fake.splitn(3, "||");
        let (first, second, third) = (both.next().unwrap_or(""), both.next(), both.next());
        let board = std::env::var(if t.channel == "improve" { "MDVIEW_IMPROVE_FAKE" } else { "MDVIEW_BOARD_FAKE" }).ok().filter(|_| t.channel == "board" || t.channel == "improve");
        let said = if let Some(b) = &board { b.as_str() } else if t.system == CHAT_EDIT_SYSTEM { third.or(second).unwrap_or(first) } else if t.channel == "chat" { second.unwrap_or(first) } else { first }.replace("CHANNEL", &t.channel).replace("PICTURES", &format!("{} pictures", t.pictures.len())).replace("PICTURE", if t.pictures.is_empty() { "without a picture" } else { "with a picture" }).replace("NOTED", if t.prompt.contains("<note>\n") { "with the note" } else { "without the note" }).replace("SEEN", if t.prompt.contains("<document name=\"other.md\">\n# Other\n\nother note text") { "Seen: other note text." } else { "" });
        if t.prompt.contains("please fail") {
            std::thread::sleep(Duration::from_millis(150));
            return Err("Claude: asked to fail".into());
        }
        let cut = said.char_indices().nth(said.chars().count() / 2).map_or(0, |(i, _)| i);
        for part in [&said[..cut], &said[cut..]] {
            std::thread::sleep(Duration::from_millis(200));
            if !current() {
                return Err("stopped".into());
            }
            piece(part);
        }
        return Ok(said);
    }
    let exe = find_claude().ok_or("The claude command was not found. Install Claude Code, or turn AI off in the settings.")?;
    // (a folder of its own each time: named by the channel, a talk's start deleted the files another one was reading)
    let work = std::env::temp_dir().join(format!("mdview-talk-{}-{}", std::process::id(), uuid::Uuid::new_v4()));
    fs::create_dir_all(&work).map_err(|e| format!("Couldn't run claude: {e}"))?;
    // (files to read: copies in its own folder, the only place its one tool may look)
    let mut attached = Vec::new();
    for (i, src) in t.attach.iter().take(12).enumerate() {
        let name = format!("{}-{}", i + 1, src.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "file".into()));
        if fs::copy(src, work.join(&name)).is_ok() {
            attached.push(name);
        }
    }
    let mut prompt = t.prompt.clone();
    let mut cmd = Command::new(exe);
    // (the question on the way in, not as an argument: a note is longer than a command line may be)
    cmd.arg("-p").arg("--system-prompt").arg(&t.system);
    if attached.is_empty() {
        cmd.args(["--tools", ""]);
    } else {
        cmd.args(["--tools", "Read", "--allowedTools", "Read", "--add-dir"]).arg(&work);
        prompt = format!("Files the user attached lie in {}: {}. Read each of them with the Read tool before you answer.\n\n{prompt}", work.display(), attached.join(", "));
    }
    cmd.args(["--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence", "--output-format", "stream-json", "--include-partial-messages", "--verbose"]);
    cmd.args(SETTINGS);
    // (a picture with the question: the question as a message of its own, the picture in it — measured, 2026-11-02: a picture
    // to be read with the tool cost Claude a round and some ten seconds of thought before its first line)
    if !t.pictures.is_empty() {
        cmd.args(["--input-format", "stream-json"]);
    }
    if !t.effort.is_empty() {
        cmd.arg("--effort").arg(t.effort);
    }
    if !t.model.is_empty() {
        cmd.arg("--model").arg(&t.model);
    }
    cmd.current_dir(&work).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // (no console window flashes up)
    }
    let mut child = cmd.spawn().map_err(|e| format!("Couldn't run claude: {e}"))?;
    pid(Some(child.id()));
    if let Some(mut stdin) = child.stdin.take() {
        let _ = if t.pictures.is_empty() {
            stdin.write_all(prompt.as_bytes())
        } else {
            use base64::Engine;
            let mut content: Vec<Value> = t.pictures.iter().flat_map(|(said, png)| [
                json!({ "type": "text", "text": said }),
                json!({ "type": "image", "source": { "type": "base64", "media_type": "image/png", "data": base64::engine::general_purpose::STANDARD.encode(png) } }),
            ]).collect();
            content.push(json!({ "type": "text", "text": prompt }));
            let message = json!({ "type": "user", "message": { "role": "user", "content": content } });
            stdin.write_all(format!("{message}\n").as_bytes())
        };
    }
    let err = child.stderr.take().map(|mut p| {
        std::thread::spawn(move || {
            let mut raw = Vec::new();
            let _ = p.read_to_end(&mut raw);
            String::from_utf8_lossy(&raw).into_owned()
        })
    });
    // (it may take a while; never for ever)
    let (deadline, late) = (Instant::now() + Duration::from_secs(600), Arc::new(AtomicBool::new(false)));
    let (watched, flag) = (child.id(), late.clone());
    let done = Arc::new(AtomicBool::new(false));
    let over = done.clone();
    std::thread::spawn(move || {
        while !over.load(Ordering::SeqCst) {
            if Instant::now() > deadline {
                flag.store(true, Ordering::SeqCst);
                kill(watched);
                return;
            }
            std::thread::sleep(Duration::from_millis(250));
        }
    });
    let (mut said, mut result, mut failed) = (String::new(), None::<String>, None::<String>);
    if let Some(out) = child.stdout.take() {
        for line in BufReader::new(out).lines().map_while(Result::ok) {
            let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
            match v["type"].as_str() {
                Some("stream_event") if v["event"]["type"] == "content_block_delta" && v["event"]["delta"]["type"] == "text_delta" => {
                    if let Some(text) = v["event"]["delta"]["text"].as_str().filter(|_| current()) {
                        said.push_str(text);
                        piece(text);
                    }
                }
                Some("result") => {
                    if v["is_error"].as_bool().unwrap_or(false) {
                        failed = Some(v["result"].as_str().unwrap_or("it failed").chars().take(300).collect());
                    } else {
                        result = v["result"].as_str().map(String::from);
                    }
                }
                _ => {}
            }
        }
    }
    let _ = child.wait();
    done.store(true, Ordering::SeqCst);
    pid(None);
    let _ = fs::remove_dir_all(&work);
    let err = err.and_then(|h| h.join().ok()).unwrap_or_default();
    if late.load(Ordering::SeqCst) {
        return Err("Claude took longer than ten minutes".into());
    }
    if let Some(why) = failed {
        return Err(format!("Claude: {why}"));
    }
    let text = if said.trim().is_empty() { result.unwrap_or_default() } else { said };
    if text.trim().is_empty() {
        let last = err.trim().lines().last().map(|l| l.chars().take(200).collect::<String>());
        return Err(format!("Claude: {}", last.unwrap_or_else(|| "nothing came back".into())));
    }
    Ok(text)
}

pub fn config_dir() -> PathBuf {
    let base = std::env::var_os("XDG_CONFIG_HOME").filter(|d| !d.is_empty()).map(PathBuf::from);
    #[cfg(windows)]
    let base = base.or_else(|| std::env::var_os("APPDATA").map(PathBuf::from));
    base.unwrap_or_else(|| home().join(".config")).join("mdview")
}

fn env_file() -> PathBuf {
    config_dir().join(".env")
}

/// The key for the model: GEMINI_API_KEY from the environment or ~/.config/mdview/.env.
fn ai_key() -> Option<String> {
    if let Some(key) = std::env::var("GEMINI_API_KEY").ok().filter(|k| !k.is_empty()) {
        return Some(key.trim().to_string());
    }
    let text = fs::read_to_string(env_file()).ok()?;
    text.lines().find_map(|line| {
        let value = line.trim().strip_prefix("GEMINI_API_KEY=")?;
        Some(value.trim().trim_matches(['\'', '"']).to_string())
    })
}

/// What the settings show of the key: whether there is one, its last four signs, and whether
/// it comes from the environment (then the file's is not used). Never the key itself.
pub fn ai_key_state() -> Value {
    let env = std::env::var("GEMINI_API_KEY").unwrap_or_default().trim().to_string();
    let key = if env.is_empty() { ai_key().unwrap_or_default() } else { env.clone() };
    let chars: Vec<char> = key.chars().collect();
    let tail: String = if chars.len() > 8 { chars[chars.len() - 4..].iter().collect() } else { String::new() };
    json!({ "set": !key.is_empty(), "tail": tail, "env": !env.is_empty() })
}

/// Writes GEMINI_API_KEY into ~/.config/mdview/.env (only the user may read it), or takes it
/// out; the file's other lines stay.
pub fn store_ai_key(key: &str) -> std::io::Result<()> {
    let key: String = key.chars().filter(|c| !c.is_whitespace()).collect();
    let file = env_file();
    let mut lines: Vec<String> = fs::read_to_string(&file)
        .map(|t| t.lines().filter(|l| !l.trim().starts_with("GEMINI_API_KEY=")).map(String::from).collect())
        .unwrap_or_default();
    if !key.is_empty() {
        lines.push(format!("GEMINI_API_KEY={key}"));
    }
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir)?;
    }
    let text = if lines.is_empty() { String::new() } else { lines.join("\n") + "\n" };
    #[cfg(unix)]
    {
        use std::io::Write;
        use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
        let mut f = fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(&file)?;
        f.write_all(text.as_bytes())?;
        fs::set_permissions(&file, fs::Permissions::from_mode(0o600))?;
    }
    #[cfg(not(unix))]
    fs::write(&file, text)?;
    Ok(())
}

/// The model asked: the settings' own, if it reads like a model's name, else AI_MODEL.
pub fn ai_model(name: &str) -> String {
    let ok = (3..=80).contains(&name.len()) && name.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c));
    if ok { name.to_string() } else { AI_MODEL.to_string() }
}

struct Question {
    label: String,
    id: Value,
    before: String,
    after: String,
    model: String,
}

/// Asks the model for a continuation, off the main thread — the way GitHub Copilot asks:
/// a few questions may be under way at once, each over its own connection that is kept
/// open, so that an answer on its way never holds up a newer question. When all are busy,
/// only the newest question waits (the page drops answers that no longer fit).
pub struct Completer {
    slot: Arc<(Mutex<Option<Question>>, Condvar)>,
}

impl Completer {
    const WORKERS: usize = 3;

    pub fn new(tx: Sender<Event>) -> Self {
        let slot = Arc::new((Mutex::new(None::<Question>), Condvar::new()));
        // (thinkingLevel "minimal": a model that does not know it is asked without)
        let thinking = Arc::new(AtomicBool::new(true));
        for _ in 0..Self::WORKERS {
            let (slot, tx, thinking) = (slot.clone(), tx.clone(), thinking.clone());
            std::thread::spawn(move || {
                let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(8)).build();
                loop {
                    let q = {
                        let mut pending = slot.0.lock().unwrap();
                        loop {
                            match pending.take() {
                                Some(q) => break q,
                                None => pending = slot.1.wait(pending).unwrap(),
                            }
                        }
                    };
                    let (text, error) = complete(&agent, &thinking, &q);
                    if tx.send(Event::Completion { label: q.label, id: q.id, text, error }).is_err() {
                        return;
                    }
                }
            });
        }
        Completer { slot }
    }

    pub fn ask(&self, label: &str, id: Value, before: String, after: String, model: String) {
        *self.slot.0.lock().unwrap() = Some(Question { label: label.to_string(), id, before, after, model });
        self.slot.1.notify_one();
    }
}

fn complete(agent: &ureq::Agent, thinking: &AtomicBool, q: &Question) -> (Option<String>, Option<String>) {
    if let Ok(fake) = std::env::var("MDVIEW_AI_FAKE") {
        // (tests: no network, a known answer)
        std::thread::sleep(Duration::from_millis(50));
        return (Some(fake), None);
    }
    let Some(key) = ai_key() else {
        return (None, Some(format!("No GEMINI_API_KEY in {}", env_file().display())));
    };
    for attempt in 0..3 {
        // (a connection kept open may have been closed by the other side)
        let mut config = json!({ "maxOutputTokens": 40, "temperature": 0.2, "stopSequences": ["\n"] });
        if thinking.load(Ordering::Relaxed) {
            config["thinkingConfig"] = json!({ "thinkingLevel": "minimal" });
        }
        let body = json!({
            "systemInstruction": { "parts": [{ "text": AI_SYSTEM }] },
            "contents": [{ "role": "user", "parts": [{ "text": format!("{}<caret/>{}", q.before, q.after) }] }],
            "generationConfig": config,
        });
        let url = format!("https://{AI_HOST}/v1beta/models/{}:generateContent", q.model);
        let sent = agent.post(&url).set("Content-Type", "application/json").set("x-goog-api-key", &key).send_string(&body.to_string());
        let parse = |res: ureq::Response| -> Value { res.into_string().ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(Value::Null) };
        match sent {
            Ok(res) => {
                let data = parse(res);
                let parts = data["candidates"][0]["content"]["parts"].as_array().cloned().unwrap_or_default();
                return (Some(parts.iter().filter_map(|p| p["text"].as_str()).collect()), None);
            }
            Err(ureq::Error::Status(status, res)) => {
                let data = parse(res);
                let message = data["error"]["message"].as_str().map(String::from).unwrap_or_else(|| status.to_string());
                if status == 400 && thinking.load(Ordering::Relaxed) && message.contains("hinking") {
                    thinking.store(false, Ordering::Relaxed); // (this model is asked without the setting)
                    continue;
                }
                return (None, Some(format!("Suggestions: {}", message.chars().take(160).collect::<String>())));
            }
            Err(e) => {
                if attempt == 2 {
                    return (None, Some(format!("Suggestions: {e}")));
                }
            }
        }
    }
    (None, None)
}

/// The claude command line tool: on the PATH, or where its installers put it (an app started
/// from the desktop does not always have the shell's PATH).
fn find_claude() -> Option<PathBuf> {
    let name = if cfg!(windows) { "claude.exe" } else { "claude" };
    let runs = |p: &Path| -> bool {
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            p.metadata().is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
        }
        #[cfg(not(unix))]
        {
            p.is_file()
        }
    };
    if let Some(hit) = std::env::var_os("PATH").and_then(|path| std::env::split_paths(&path).map(|d| d.join(name)).find(|p| runs(p))) {
        return Some(hit);
    }
    [".local/share/mise/installs/claude/latest/claude", ".local/bin/claude", ".claude/local/claude", ".local/share/mise/shims/claude"]
        .iter()
        .map(|p| home().join(p))
        .find(|p| runs(p))
}

static SVG_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?is)<svg\b.*</svg>").unwrap());
static SVG_ACTIVE_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?is)<script\b.*?</script\s*>|<foreignObject\b.*?</foreignObject\s*>").unwrap());
static SVG_ON_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"(?i)\son\w+\s*=\s*("[^"]*"|'[^']*')"#).unwrap());
static SVG_HREF_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"(?i)(\s(?:xlink:)?href\s*=\s*)("[^"]*"|'[^']*')"#).unwrap());

/// The SVG in the model's answer, without anything that could run or load: or None.
pub fn clean_svg(text: &str) -> Option<String> {
    let svg = SVG_RE.find(text)?.as_str();
    let svg = SVG_ACTIVE_RE.replace_all(svg, "");
    let svg = SVG_ON_RE.replace_all(&svg, "");
    // (a reference inside the figure stays; anything that points out of it does not)
    let svg = SVG_HREF_RE.replace_all(&svg, |c: &Captures| if c[2][1..].starts_with('#') { c[0].to_string() } else { format!("{}\"#\"", &c[1]) });
    let mut svg = svg.into_owned();
    if !svg.split('>').next().unwrap_or("").contains("xmlns=") {
        svg = svg.replacen("<svg", "<svg xmlns=\"http://www.w3.org/2000/svg\"", 1);
    }
    Some(svg)
}

pub struct Drawing {
    pub label: String,
    pub id: Value,
    pub text: String,
    pub image: Option<String>,
    pub previous: Option<String>,
    pub change: Option<String>,
}

/// Has Claude draw a figure (the claude command line tool, without its tools — only reading
/// the reference picture, when there is one). One at a time in each window; a new request there or
/// stop ends the old (one for the whole app ended another window's figure: review 2026-11-17).
type Slot = (Arc<AtomicU64>, Arc<Mutex<Option<u32>>>); // which request is the one whose answer counts, the process drawing now

pub struct Illustrator {
    tx: Sender<Event>,
    slots: Mutex<HashMap<String, Slot>>, // window → its slot
}

impl Illustrator {
    pub fn new(tx: Sender<Event>) -> Self {
        Illustrator { tx, slots: Mutex::new(HashMap::new()) }
    }

    fn slot(&self, label: &str) -> Slot {
        self.slots.lock().unwrap().entry(label.to_string()).or_insert_with(|| (Arc::new(AtomicU64::new(0)), Arc::new(Mutex::new(None)))).clone()
    }

    pub fn stop(&self, label: &str) {
        let (turn, pid) = self.slot(label);
        turn.fetch_add(1, Ordering::SeqCst);
        let running = pid.lock().unwrap().take();
        if let Some(p) = running {
            kill(p);
        }
    }

    pub fn draw(&self, d: Drawing) {
        self.stop(&d.label);
        let (turn, pid) = self.slot(&d.label);
        let mine = turn.load(Ordering::SeqCst);
        let tx = self.tx.clone();
        std::thread::spawn(move || {
            let (label, id) = (d.label.clone(), d.id.clone());
            if let Some((svg, error)) = run(d, mine, &turn, &pid) {
                let _ = tx.send(Event::Graphic { label, id, svg, error });
            }
        });
    }
}

fn kill(pid: u32) {
    #[cfg(unix)]
    unsafe {
        libc::kill(pid as i32, libc::SIGKILL);
    }
    #[cfg(not(unix))]
    {
        let _ = Command::new("taskkill").args(["/F", "/T", "/PID", &pid.to_string()]).stdout(Stdio::null()).stderr(Stdio::null()).status();
    }
}

/// (svg, error) for the page, or None when the request was stopped meanwhile.
fn run(d: Drawing, mine: u64, turn: &AtomicU64, pid: &Mutex<Option<u32>>) -> Option<(Option<String>, Option<String>)> {
    if let Ok(fake) = std::env::var("MDVIEW_GRAPHIC_FAKE") {
        // (tests: no model, a known figure)
        std::thread::sleep(Duration::from_millis(400));
        let tag = if d.change.is_some() { "changed" } else if d.image.is_some() { "ref" } else { "new" };
        return (turn.load(Ordering::SeqCst) == mine).then(|| (clean_svg(&fake.replace("TAG", tag)), None)); // (cleaned as a model's answer is: the page may put it into the note as it comes)
    }
    let Some(exe) = find_claude() else {
        return Some((None, Some("The claude command was not found".into())));
    };
    let work = std::env::temp_dir().join(format!("mdview-graphic-{}-{}", std::process::id(), uuid::Uuid::new_v4()));
    let result = (|| -> std::io::Result<Option<(Option<String>, Option<String>)>> {
        fs::create_dir_all(&work)?;
        let mut tools: Vec<String> = vec!["--tools".into(), "".into()];
        let prompt = match (&d.previous, &d.change) {
            (Some(previous), Some(change)) if !previous.is_empty() => {
                format!("Here is the figure you drew:\n\n{previous}\n\nChange it as follows and reply with the complete new SVG: {change}")
            }
            _ => match &d.image {
                Some(image) => {
                    let ext = Path::new(image).extension().map(|e| format!(".{}", e.to_string_lossy().to_lowercase())).unwrap_or_else(|| ".png".into());
                    let reference = work.join(format!("reference{ext}"));
                    fs::copy(image, &reference)?;
                    tools = ["--tools", "Read", "--allowedTools", "Read", "--add-dir"].iter().map(|s| s.to_string()).collect();
                    tools.push(work.to_string_lossy().into_owned());
                    let how = if d.text.is_empty() { ".".to_string() } else { format!(", following this description: {}", d.text) };
                    format!("A reference picture is at {} — read it first. Redraw what it shows as a clean figure in your style{how}", reference.display())
                }
                None if d.text.is_empty() => String::new(),
                None => format!("Draw: {}", d.text),
            },
        };
        let mut cmd = Command::new(exe);
        // (the question on the way in, not as an argument: with the figure before it, it may be longer than a command
        // line may be — 32 KB on Windows, 128 KB for one argument on Linux; review 2026-11-17)
        cmd.arg("-p").arg("--system-prompt").arg(GRAPHIC_SYSTEM).args(&tools);
        cmd.args(["--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence", "--output-format", "text"]);
        cmd.args(SETTINGS);
        cmd.current_dir(&work).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            cmd.process_group(0);
        }
        let mut child = cmd.spawn()?;
        {
            let mut slot = pid.lock().unwrap();
            // (stopped while it was being started: it ends now, not after its five minutes)
            if turn.load(Ordering::SeqCst) != mine {
                drop(slot);
                let _ = child.kill();
                let _ = child.wait();
                return Ok(None);
            }
            *slot = Some(child.id());
        }
        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(prompt.as_bytes()); // (closed as it goes: the question is all there is)
        }
        let read = |pipe: Option<Box<dyn Read + Send>>| {
            std::thread::spawn(move || {
                let mut text = String::new();
                if let Some(mut p) = pipe {
                    let mut raw = Vec::new();
                    let _ = p.read_to_end(&mut raw);
                    text = String::from_utf8_lossy(&raw).into_owned();
                }
                text
            })
        };
        let out = read(child.stdout.take().map(|p| Box::new(p) as Box<dyn Read + Send>));
        let err = read(child.stderr.take().map(|p| Box::new(p) as Box<dyn Read + Send>));
        let deadline = Instant::now() + Duration::from_secs(300);
        let mut late = false;
        loop {
            if child.try_wait()?.is_some() {
                break;
            }
            if Instant::now() > deadline {
                let _ = child.kill();
                let _ = child.wait();
                late = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        let (out, mut err) = (out.join().unwrap_or_default(), err.join().unwrap_or_default());
        if late {
            err = "It took longer than five minutes".into();
        }
        if turn.load(Ordering::SeqCst) != mine {
            return Ok(None); // stopped: whoever stopped it has taken the process
        }
        *pid.lock().unwrap() = None;
        Ok(Some(match clean_svg(if late { "" } else { &out }) {
            Some(svg) => (Some(svg), None),
            None => {
                let said = if err.trim().is_empty() { out } else { err };
                let last = said.trim().lines().last().map(|l| l.chars().take(200).collect::<String>());
                (None, Some(format!("Claude: {}", last.unwrap_or_else(|| "no figure came back".into()))))
            }
        }))
    })();
    let _ = fs::remove_dir_all(&work);
    match result {
        Ok(r) => r,
        Err(e) => Some((None, Some(format!("Couldn't run claude: {e}")))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::{channel, Receiver};

    fn asked(label: &str) -> Talk {
        Talk { label: label.into(), id: json!(label), channel: "chat".into(), system: String::new(), prompt: "hello".into(), model: String::new(), attach: vec![], pictures: vec![], effort: "" }
    }
    /// The windows whose talk came to an end within a while, in turn.
    fn ended(rx: &Receiver<Event>, n: usize) -> Vec<String> {
        let (mut done, end) = (vec![], Instant::now() + Duration::from_secs(4));
        while done.len() < n && Instant::now() < end {
            if let Ok(Event::AiDone { label, error, .. }) = rx.recv_timeout(Duration::from_millis(50)) {
                assert!(error.is_none(), "{label}: {error:?}");
                done.push(label);
            }
        }
        done.sort();
        done
    }

    // Review of 2026-11-17: the figure to be changed went to claude as an argument — too long for a command line once it
    // is a detailed one. It goes in on its way in, as a talk's question does.
    #[test]
    fn a_figure_to_be_changed_goes_to_claude_on_its_way_in() {
        let dir = std::env::temp_dir().join(format!("mdview-fakeclaude-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let fake = dir.join("claude");
        let (args, input) = (dir.join("args"), dir.join("stdin"));
        fs::write(&fake, format!("#!/bin/sh\nprintf '%s\\n' \"$@\" > '{}'\ncat > '{}'\nprintf '%s' '<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 10 10\"><path d=\"M0 0L10 10\"/></svg>'\n", args.display(), input.display())).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&fake, fs::Permissions::from_mode(0o755)).unwrap();
        }
        let path = std::env::var_os("PATH").unwrap_or_default();
        std::env::set_var("PATH", std::env::join_paths(std::iter::once(dir.clone()).chain(std::env::split_paths(&path))).unwrap());
        let previous = format!("<svg xmlns=\"http://www.w3.org/2000/svg\">{}</svg>", "<path d=\"M0 0L1 1\"/>".repeat(12_000)); // (some 260 KB)
        let d = Drawing { label: "a".into(), id: json!(1), text: String::new(), image: None, previous: Some(previous.clone()), change: Some("make it red".into()) };
        let got = run(d, 0, &AtomicU64::new(0), &Mutex::new(None));
        std::env::set_var("PATH", path);
        let (svg, error) = got.expect("stopped");
        assert!(error.is_none() && svg.is_some(), "{error:?}");
        let said = fs::read_to_string(&args).unwrap();
        assert!(!said.contains("M0 0L1 1"), "the figure was an argument");
        assert!(fs::read_to_string(&input).unwrap().contains(&previous), "the figure did not go in");
        let _ = fs::remove_dir_all(&dir);
    }

    // Review of 2026-11-17: one talk for each channel of the whole app — a chat asked in window B ended window A's, and A
    // waited for ever; A's Stop ended B's.
    #[test]
    fn a_talk_in_one_window_leaves_the_talk_of_another_alone() {
        std::env::set_var("MDVIEW_TALK_FAKE", "transform||chat answer");
        let (tx, rx) = channel();
        let talker = Talker::new(tx);
        talker.ask(asked("a"));
        std::thread::sleep(Duration::from_millis(50));
        talker.ask(asked("b"));
        assert_eq!(ended(&rx, 2), ["a", "b"], "a talk asked in b ended a's");
        // stopped in its window, a talk ends there alone
        talker.ask(asked("a"));
        talker.ask(asked("b"));
        talker.stop("a", "chat");
        assert_eq!(ended(&rx, 2), ["b"], "a's Stop ended b's talk");
        // a new question in the same window still takes the place of the one before
        talker.ask(asked("a"));
        std::thread::sleep(Duration::from_millis(50));
        talker.ask(asked("a"));
        assert_eq!(ended(&rx, 2), ["a"]);
    }
}
