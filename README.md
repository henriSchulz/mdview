# Markdown Notes

Notes in plain Markdown for the desktop (Python, GTK 3, WebKitGTK): a reading
view, writing in the rendered document, a source editor, formulas, PDFs
beside the notes. The command and the repository are still called `mdview`;
`mdnotes` starts it too.

- Renders CommonMark and GFM plus Obsidian syntax (wikilinks, embeds,
  callouts, properties, `==highlight==`, `%%comments%%`, `#tags`), KaTeX math,
  Mermaid diagrams and highlighted code. Works on any file, no vault needed.
- `Ctrl+E` switches between reading and editing the source in place; edits
  are saved automatically. A third, active mode (`Ctrl+Alt+2`) edits the
  rendered document itself and changes the file only where it was edited. `Ctrl+V` with an image on the clipboard saves it as
  a file and embeds it.
- Opened on a folder (or started bare, which reopens the last folder) the
  window gets a sidebar with the folder's notes: create, rename, trash.
- Stays resident for a while after the last window closes, so reopening is
  instant; `bin/mdview` hands files to the running instance over D-Bus.
- The look is the Things rebuild's: colours, type, radii and shadows come from its
  token file (`things-clone/replica/design/tokens.json`, read at runtime). Flat,
  opaque surfaces: a sidebar pane at the window's edge, dark popover menus, no
  glass. Light or dark and the code colours follow the Omarchy theme (which also
  stands in where the token file is missing), motion follows `~/.local/share/henri-ui`.

## Install

```sh
git clone git@github.com:henriSchulz/mdview ~/Projects/mdview
~/Projects/mdview/bin/mdview-install
```

The app runs out of the checkout; the installer only links the launcher into
`~/.local/bin`, installs the desktop entry and icon, and makes mdview the
default for Markdown files. Needs `python-gobject`, `webkit2gtk-4.1` and the
fonts Inter and JetBrains Mono Nerd Font.

## Layout

| Path | What |
|---|---|
| `mdview.py` | windows, files, D-Bus, theme |
| `viewer.js`, `viewer.css` | renderer, source editor, sidebar and chrome inside the web view |
| `vendor/` | markdown-it and plugins, KaTeX, highlight.js, Mermaid (minified, committed) |
| `bin/` | launcher and installer |
| `packaging/` | desktop entry and icon |
| `overview.js`, `overview.css` | all notes of a folder as tiles |
| `strings.js` | user-facing strings of the active mode (English, German) |
| `active/`, `active.css` | the active mode: the rendered document, editable in place (in progress, see `docs/`) |
| `docs/` | design notes and milestone reports |
| `dev/` | build of the vendored editor libraries, tests, a rig that runs the app off-screen — see `dev/README.md` |
