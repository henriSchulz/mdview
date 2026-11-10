//! What a stroke begun now on a whiteboard would look like, and where one can begin — for a screen
//! that draws the newest part of a stroke itself while the window's picture is still on its way
//! (Henri's iPad as the laptop's only screen, ~/Projects/ipad-cast: its daemon draws the stroke's
//! end at once and drops it when the picture has caught up, some 50 ms later).
//!
//! The page says it for its window (board.js: `board-ink`, in the page's pixels); this writes it
//! for the window focused last into `$XDG_RUNTIME_DIR/mdview-ink.json` (`MDVIEW_INK_FILE`
//! elsewhere — the rig's own —, set but empty: nowhere): whole, by a rename, and only when it
//! changed. Version 1:
//!
//! `{"v":1,"pid":…,"title":…,"on":…,"tool":…,"color":"#rrggbb","alpha":…,"width":…,"rect":[x,y,w,h],"pen":…,"finger":…,"fingerWidth":…,"t":…}`
//!
//! title — the window's, as the compositor has it; on — a board is open in it and a tool that
//! draws ink is in hand (`pen`, `mono` the fineliner, `marker`, `pencil`); color, alpha — of a new
//! stroke; width — its breadth on the screen at the board's zoom now, in logical pixels (a pen's at
//! a middle pressure); rect — where on the board a stroke can begin, less the bars over it, in
//! whole logical pixels from the window's top left corner (the point the compositor has as the
//! window's place); pen, finger — whether a pen, one finger, on it draws now; fingerWidth — a
//! finger's breadth (the pen follows the pressure, and a finger has none: narrower; the other
//! tools: as width); t — when this was written (ms since 1970). With `on` false the rest is empty.
//! The file goes when the application ends.

use super::*;

static FILE: LazyLock<Option<PathBuf>> = LazyLock::new(|| match std::env::var_os("MDVIEW_INK_FILE") {
    Some(p) if p.is_empty() => None,
    Some(p) => Some(PathBuf::from(p)),
    None => std::env::var_os("XDG_RUNTIME_DIR").filter(|d| !d.is_empty()).map(|d| PathBuf::from(d).join("mdview-ink.json")),
});

const TOOLS: &[&str] = &["pen", "mono", "marker", "pencil"];

/// What the file says (without the time it was written), for a window and the page's word for it.
fn told(title: &str, ink: Option<&Value>, zoom: f64) -> Value {
    let num = |v: &Value| v.as_f64().filter(|n| n.is_finite()).unwrap_or(0.0);
    let two = |v: f64| (v * 100.0).round() / 100.0;
    let pid = std::process::id();
    if let Some(i) = ink.filter(|i| i["on"].as_bool() == Some(true)) {
        let tool = i["tool"].as_str().filter(|t| TOOLS.contains(t));
        let color = i["color"].as_str().filter(|c| c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|h| h.is_ascii_hexdigit()));
        let r: Vec<f64> = i["rect"].as_array().map(|a| a.iter().map(num).collect()).unwrap_or_default();
        if let (Some(tool), Some(color), [x, y, w, h]) = (tool, color, r.as_slice()) {
            // (the page's pixels are the window's times the web view's zoom; a part of a pixel is left out, not taken in)
            let (x0, y0, x1, y1) = ((x * zoom).ceil(), (y * zoom).ceil(), ((x + w) * zoom).floor(), ((y + h) * zoom).floor());
            return json!({
                "v": 1, "pid": pid, "title": title, "on": true,
                "tool": tool, "color": color.to_ascii_lowercase(), "alpha": two(num(&i["alpha"]).clamp(0.0, 1.0)), "width": two(num(&i["width"]) * zoom),
                "rect": [x0 as i64, y0 as i64, (x1 - x0).max(0.0) as i64, (y1 - y0).max(0.0) as i64],
                "pen": i["pen"].as_bool().unwrap_or(false), "finger": i["finger"].as_bool().unwrap_or(false),
                "fingerWidth": two(num(&i["fingerWidth"]) * zoom),
            });
        }
    }
    json!({ "v": 1, "pid": pid, "title": title, "on": false, "tool": "", "color": "", "alpha": 0, "width": 0, "rect": [0, 0, 0, 0], "pen": false, "finger": false, "fingerWidth": 0 })
}

impl App {
    /// After every event: the file, if what it is to say changed. (A window, then, the one focused last — else the one that
    /// spoke of its board last.)
    pub(super) fn ink_refresh(&mut self) {
        let Some(file) = FILE.as_ref() else { return };
        if self.wins.is_empty() && self.ink_said.is_empty() {
            return; // (nothing said yet, and no window: a start that only hands its files to the running application)
        }
        let win = self.focus.as_ref().and_then(|l| self.wins.get(l)).or_else(|| self.ink_from.as_ref().and_then(|l| self.wins.get(l)));
        let body = match win {
            Some(w) => told(if w.title.is_empty() { "Markdown Notes" } else { &w.title }, w.ink.as_ref(), w.zoom),
            None => told("", None, 1.0),
        };
        let text = body.to_string();
        if text == self.ink_said {
            return;
        }
        self.ink_said = text;
        let mut out = body;
        out["t"] = json!(SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0));
        let tmp = file.with_extension("json.tmp");
        if fs::write(&tmp, out.to_string() + "\n").and_then(|_| fs::rename(&tmp, file)).is_err() {
            let _ = fs::remove_file(&tmp);
        }
    }

    /// The application ends: nothing is drawn any more.
    pub(super) fn ink_gone(&mut self) {
        if let Some(file) = FILE.as_ref() {
            if !self.ink_said.is_empty() {
                let _ = fs::remove_file(file);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_pen_in_hand_is_told_in_the_windows_pixels() {
        let page = json!({ "on": true, "tool": "marker", "color": "#F2B90F", "alpha": 0.4, "width": 14.0, "fingerWidth": 14.0, "rect": [10.4, 66.0, 800.0, 600.5], "pen": true, "finger": false });
        let t = told("Note", Some(&page), 1.5);
        assert_eq!(t["on"], json!(true));
        assert_eq!(t["title"], json!("Note"));
        assert_eq!(t["color"], json!("#f2b90f"));
        assert_eq!((t["width"].clone(), t["fingerWidth"].clone()), (json!(21.0), json!(21.0)));
        assert_eq!(t["rect"], json!([16, 99, 1199, 900])); // (16 = ceil(15.6), 1215 = floor(1215.6), 999 = floor(999.75))
        assert_eq!((t["pen"].clone(), t["finger"].clone()), (json!(true), json!(false)));
    }

    #[test]
    fn anything_else_is_off() {
        for page in [json!({ "on": false }), json!({ "on": true, "tool": "eraser", "color": "#000000", "rect": [0, 0, 1, 1] }), json!({ "on": true, "tool": "pen", "color": "red", "rect": [0, 0, 1, 1] }), json!({ "on": true, "tool": "pen", "color": "#000000" })] {
            let t = told("Note", Some(&page), 1.0);
            assert_eq!(t["on"], json!(false), "{page}");
            assert_eq!(t["rect"], json!([0, 0, 0, 0]));
        }
        assert_eq!(told("", None, 1.0)["on"], json!(false));
    }
}
