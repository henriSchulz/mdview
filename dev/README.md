# mdview — development

Nothing in this folder is needed to run the app. It holds the build of the
vendored editor libraries, the tests, and a rig that runs the app off-screen.

```sh
cd dev
npm install          # esbuild, jsdom, ProseMirror (versions pinned in package.json)
npm run build        # -> ../vendor/prosemirror.min.js (committed; rebuild after a version bump)
./fetch-corpus.sh    # CommonMark + GFM spec examples and ~40 real documents -> corpus/ (not committed)
npm test             # says what fails, and a dot for each test that held (every line: npm run test:all)
```

## Tests (`npm test`)

They load the page's own scripts (the vendored libraries, `viewer/*.js` and `viewer.js`) into
jsdom, so they run against the parser exactly as the app configures it.

| File | What it checks |
|---|---|
| `tests/store.test.mjs` | how a file is cut into segments and put together again |
| `tests/roundtrip.test.mjs` | load → active mode → serialize gives the file back byte for byte: fixtures, spec examples, real documents, each with LF, CRLF, CR, mixed endings, a BOM, with and without a final newline, in and outside a vault |
| `tests/edit.test.mjs` | tests B and C: a word typed at a random place changes the file only there, and the file then says what the editor shows |
| `tests/commands.test.mjs` | keys and commands with the Markdown expected afterwards; escaping; random sequences of edits (`MDVIEW_FUZZ=200` for more rounds) |
| `tests/docpanel.test.mjs` | the panel's Document tab: a note counted (words, characters, blocks …), a property written into the frontmatter with the rest of the file as it was, a note's own ground and width read |
| `tests/islands.test.mjs` | code blocks, formulas and frontmatter taken apart for their dialogs and put together again |
| `tests/dialogwidth.test.mjs` | a block's dialog is as wide as the page, whatever the block's width; an inline formula's keeps its own (#25) |
| `tests/tables.test.mjs` | cells edited in place, the table's own formatting kept, keys, rows and columns |
| `tests/notes.test.mjs` | footnote definitions found and written back, a new note |
| `tests/clip.test.mjs` | Markdown pasted keeps its spelling, HTML reduced to Markdown, copy |
| `tests/edges.test.mjs` | the spec's edge cases: byte-exact round trip and local edits for nested structures, fences, dollars, broken Markdown, comments, line endings, BOM, Unicode |
| `tests/map.test.mjs` | `docs/MAP.md` lists the files as they are (`node dev/map.mjs` writes the list) |
| `tests/dom.test.mjs` | the active mode's DOM shows what the reading view's shows (structure; layout is the rig's job) |
| `tests/docmodes.test.mjs` | the document's style in every mode: the panel beside the source and the source with its reading, a ground and a width written into the source's head as an edit (the rest as it was, the caret kept, saved) |
| `tests/update.test.mjs` | a newer version of the app: the notice (Restart to Update, Download, Later, What's new) and the settings' rows — there only where the shell says the install looks for one |
| `tests/latest-json.test.mjs` | `packaging/latest-json.mjs`: latest.json for the app's updater from a release's signatures (fake ones), only what was released |
| `tests/menusigns.test.mjs` | every row of every menu has its sign: the right click over text and the menus beside it, a thing's, a table's, the page's own, a whiteboard's names |
| `tests/twin.test.mjs` | the fourth mode, the source beside its reading: its place in the switch, its keys, the right half following what is typed (layout and scrolling: `web/test/write.test.mjs`) |

Without `corpus/` the spec and real-document tests are skipped. Notes that
must not be committed can be added per run: `MDVIEW_CORPUS=~/Documents/Notes npm test`.

## Rig (`rig.sh`)

Runs this checkout inside a nested Hyprland with its own D-Bus session and
state directory, so neither the installed app nor the desktop is touched.
The shell (`../src-tauri`, built with `cargo build`; another build: `MDVIEW_BIN=…`)
evaluates a probe script in the page (`MDVIEW_PROBE`) and writes
what it reports to `MDVIEW_PROBE_OUT`.

A case says what fails and, in one line, how many checks held; `RIG_ALL=1 ./rig.sh …` says
every check.

```sh
./rig.sh start
./rig.sh compare tests/fixtures/*.md corpus/docs/*.md   # active mode laid out like the reading view?
./rig.sh modes tests/fixtures/obsidian.md               # switching modes, find, outline, a task
./rig.sh folder                                         # the active mode in a folder window
./rig.sh tabs                                           # the tabs of a folder window
./rig.sh overview                                       # all notes of a folder as tiles
./rig.sh explorer                                       # the folder's list works with files (hide, copy, paste, files pulled in); whiteboards as files
./rig.sh pdfink                                         # a PDF drawn on: the whiteboard over its pages, kept in .mdview/pdf, the PDF untouched, there again after a restart
./rig.sh pdflook                                        # a PDF in a folder window as it looks: its controls in the toolbar beside the tabs, the panel at the left, the board under the tabs, the pens' tray
./rig.sh pdflag                                         # how late what is drawn on a PDF shows: from a pen's sample to the frame, bare page, quick work, a page written full, far in
./rig.sh fingerstill                                    # a finger's press moves nothing in the window, in Velum Refined and the app's own look; the rail's panel opens
./rig.sh touchmode                                      # the desktop's tablet mode (MDVIEW_TOUCH=1): finger sizes, the chosen tab's cross, sidebar from the left edge, two fingers for back/forward
./rig.sh gtktouch                                       # fingers on a touch screen in WebKitGTK itself (dev/gtktouch): no mouse made up after a tap, two fingers the page's, a bar of tiles answers a tap, a field held has the edit menu
./rig.sh rightsel                                       # a right click on text selected with a real pointer (pulled, a double and a triple click): it stays text, the menu is the text's
./rig.sh editmenu                                       # the edit menu under a held finger: on the note's text and a field only, its words and what they do (EDITMENU_SHOTS=dir: its pictures, each look dark and light)
./rig.sh boardperf                                      # a whiteboard written full: a pen's lag, frames while drawing, moving, zooming
./rig.sh board-ink                                      # the ink a stroke begun now would have, written for a screen that draws ahead: each tool, colour, width, the zoom, a pen seen, the window's corner (a real pointer), two windows, the file gone at the end
./rig.sh update                                         # a newer version: the notice and the settings (a .deb told by a latest.json of the rig's own), offline, a checkout's build that is never told
./rig.sh blockperf                                      # a long note: a rectangle over blocks, a block dragged (a mouse of 240 Hz): frames
./rig.sh sbscroll                                       # the sidebar's list scrolled in each layout: frames
# (the rig draws without the GPU — WEBKIT_DISABLE_DMABUF_RENDERER=1 —, the app with it: figures of speed are taken on the desktop too, docs/BUGS.md rule 76)
./rig.sh board-hand                                     # a whiteboard under a mouse: hit areas, arrows joined as drawn, joints, the right button (a real pointer)
./rig.sh panel                                          # the panel at the right: Insert, Format and Document (a ground and a wide page written into the note)
./rig.sh docstyle                                       # the document's style beside the source and the source with its reading: the panel, the head written, Ctrl+Z, both sheets on the ground
./rig.sh columns                                        # columns: made, typed in, their gap pulled, blocks dragged beside others
./rig.sh colsel                                         # the rectangle over blocks in a column: items, paragraphs, headings — not the list or the column
./rig.sh callout                                        # callouts made from the / menu, their titles typed in place
./rig.sh edit                                           # typing: rules, keys, lists, undo, saving
./rig.sh native                                         # the browser's own typing path: spaces, deleting, hard break
./rig.sh link                                           # the link popover
./rig.sh islands                                        # dialogs and popovers for code, formulas, properties, raw Markdown
./rig.sh m4                                             # tables, footnotes, paste and copy
./rig.sh clip                                           # Ctrl+Shift+V, a pasted picture, 1 MB pasted (nested clipboard)
./rig.sh assets                                         # a note of a subfolder: what is pasted and dropped goes to the base folder's assets, and shows after the note is moved
./rig.sh edges                                          # empty document, one island, file changed under a dialog, narrow window, keyboard only
./rig.sh perf FILE…                                     # the spec's performance figures (node gen-big.mjs LINES > file for large ones)
MDVIEW_THEME_DIR=/nonexistent ./rig.sh m5               # any probe in the light fallback theme
./rig.sh m5                                             # context menu, formatting bar, undo and caret across modes, closing question
./rig.sh typing corpus/docs/pandoc-manual.md            # time per keystroke and per save
./rig.sh regress tests/fixtures/basics.md               # reading view and source editor unchanged since main?
./rig.sh stop
```

- `compare` measures every word and box in both views, checks the round trip
  in the real engine, and compares screenshots. Output lands in
  `~/.cache/mdview-rig/out/`.
- `regress` runs the same probe against the page as it is on `main` (or
  `BASE=<ref>`) and against this checkout: rendered HTML, layout, the editor's
  typing helpers, the saved file and screenshots must be identical. Run it
  whenever `viewer.js` or something in `viewer/` changes.

## The frame meter (`MDVIEW_METER=1`)

What lags on a machine the rig cannot be — a touch screen's stream of moves, a touchpad, a slow
processor — is measured there, in the app itself: started with `MDVIEW_METER=1 mdview`, a window
shows a small panel at its lower left (`viewer/meter.js`, `viewer/meter.css`) with the frames of the
last two seconds (per second, median, p95, how many over 33 ms, the longest), the longest of the
last ten, the moves the page heard a second (pointer, touch, drag) and the last 120 frames as
bars, red over 33 ms. It is drawn four times a second; the pointer goes through it. A screenshot of
it while the lag is felt says what the rig cannot.

## The whiteboard alone (`board-lab.html`)

`dev/board-lab.html` is the whiteboard without the app around it — for trying it on a tablet or
a phone, and for the touch tests (`web/test/board-touch.test.mjs`, real touches in Chromium at
a tablet's and a phone's size). The board is kept in that browser only; pictures and files
cannot be put on it there.

```sh
python3 -m http.server 8377 --bind 0.0.0.0     # in the checkout; then on the device:
# http://<this machine's address>:8377/dev/board-lab.html      ?dark  ?new (an empty board)
```

With `?hud` the page says what the pointer tells it: its kind, samples a second (those the
browser bundled counted in), pressure, tilt, whether bundled and foreseen samples are handed
over, whether a pen's hovering is told of. That is what there is to read off a device; how far
the ink trails the tip is for the eye.

## On Windows

The rig runs on Linux. On Windows the app is started on GitHub's machine instead
(`.github/workflows/system-probe.yml`, by hand): an installer a Build run made is installed, or
this checkout is built; the app opens a note with `dev/probe-windows.js` in its page, and
`dev/system-probe.ps1` types a path into the system's own windows (a picture to insert, a folder
to open). The page's report and pictures of the screen are the run's log and artifact. A release does this
with its own installer before the installer becomes a file of the release (`build.yml`): what
does not hold — a picture that does not show, colours missing, a folder's notes not in the sidebar
— ends the job, and the release has no Windows installer. (The system's own windows are tried and
told of there, but nothing depends on them: keys typed at a window on a machine nobody sits at do
not always arrive.)
`dev/rig.sh reopen` runs the probe's whiteboard steps on Linux: a board drawn in the note, the app
started again with the folder, the note chosen, the board opened with its stroke.

```sh
gh workflow run system-probe.yml -f run=<the Build run's number>     # an installer, tried
gh workflow run system-probe.yml                                      # this checkout only
```

## A real pointer

`dev/vptr/vptr.c` moves and presses a virtual pointer in the rig's nested compositor (built into
the rig's folder by `rig.sh dragreal`). Made-up DOM events reach the app's handlers but not what
the browser does by itself with a held button — text selected by a pull, the note scrolled after
it, a native drag. A probe that needs the pointer writes `plan1`, `plan2`, … (`{ cmd: "m X Y d g
X Y STEPS MS u" }`, in the compositor's coordinates — it finds how they lie to the page's from a
first move) and the rig runs each as it appears: see `probe-dragreal.js` and the `dragreal` case.

