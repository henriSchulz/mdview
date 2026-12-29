# Bugs that happened — the rules that came out of them

Every bug Henri reports is written down: what he saw, why it happened, the rule that follows from
it, and the check that guards it (`dev/rig.sh <case>`, a node test, a web test). The rules are
here, under the part of the app they are about — **read the sections a change touches before
making it** (a change to a dialog: "Anything that floats over the note"; to a drag: "What the
pointer does"; and so on). The bugs themselves are GitHub issues (label `bug`), each with what
Henri saw, why, what fixed it and its guard in a comment; those before 2026-10-26 are the
register, [`BUGS-register.md`](BUGS-register.md) — looked up when one of them comes back, not
read through.

**When a bug is reported: open it as an issue, reproduce it in a check first, fix it, see the
check fail without the fix and pass with it, then close the issue with the commit (`Fixes #n`)
and say on it why, what fixed it and the guard** — and its rule here, if a new one follows. A
bug without a guard says *no guard* there and keeps the label `no-guard`: a debt, not a state to
leave it in.

Running the checks: `dev/README.md`. In short: `cd dev && npm test`, `cd web && npm test`,
`cd src-tauri && cargo test`, and `MDVIEW_RIG=… dev/rig.sh start`, `dev/rig.sh <case>` for the
app itself. Where what is in the code: [`MAP.md`](MAP.md).

## The rules

### Anything that floats over the note

40. **The lower left corner of the sidebar is the settings' gear's** (`#settings-btn`, fixed to the
    window, not in the sidebar) — in the Library layout its lower right, as the Velum lab has it
    (`layouts.css`). Whatever is put at the sidebar's foot leaves its room.

1. **A new overlay is named in three places**, or the note under it reacts to what is done on it:
   `CHROME` in `active/blocks.js` (else a press on it starts the rectangle that selects blocks and
   its fields take no click), the list in `viewer/menus.js` that decides whose context menu a
   right click opens, and — if it has fields — its `keydown` must `stopPropagation` (else the note's
   keys fire while one types).
2. **The wheel over an overlay belongs to the overlay.** `overscroll-behavior: contain` only
   holds where there *is* something to scroll; where there is not, the wheel must be swallowed by
   hand (see `ai.js`), or the note behind scrolls.
3. **Styles of an overlay's own icons are written for the icons, not for `svg`.** `#x svg { … }`
   reaches every picture that is ever shown inside (a drawing in an answer became 17 px wide and
   lost its fill). Write `#x button > svg`.

46. **A dialog is never lower than what is on it.** `flex: 1` has a basis of nothing: in a box whose
    height is its content's (`fit-content`) such a child gets no height at all and scrolls. And a
    dialog pulled to a size grows to what it holds when that does not fit (`fitNow`, dialog.js).
47. **A size is kept only when it was chosen, and looked at when it is read.** A press that pulls
    nowhere keeps nothing; a kept value no hand could have made (lower than the least the corner
    pulls to) is no value. One wrong number in the settings is every dialog's.
82. **A dialog that edits a block is the whole window** (`canvas`, dialog.js; Henri, 2026-11-04, chose the
    Leinwand of `dev/modal-lab-2.html`, after #25 had it as wide as the page): it takes no width,
    place or kept size of its own, its Cancel and Done stand in its head (and go back to the foot for a
    dialog without a block), and the rules a dialog of its own size needs (`data-split`, a kind's width,
    `.sized`) are written `:not([data-canvas])` — else one of them, later in the sheets, wins over the
    canvas (a formula's dialog stood at 94 vw). A block is what is not inline (an inline formula and a
    footnote keep a dialog of their own size). A size the shell stores is one it knows: a new one is
    named in `default_prefs` (shell.rs), `DEFAULTS` (prefs.js) and `PREFS` (web/lib/page.ts), else
    it is dropped and never comes back (`consoleHeight`). `tests/dialogwidth.test.mjs`; `rig.sh
    islands` (the whole window, the picture over the console, the grip on its edge), `rig.sh more`
    (the console pulled higher, kept, a double click).

54. **One menu for a thing, wherever it is met.** The file menu's entries say for *what* they are
    (`data-for`: a file, a folder, many, the empty room) — never *where* (a row, the rail, a tile).
    A place that opens the menu names the thing; what an entry does differently in a place is
    said where it is carried out (`runCtx`). `rig.sh sidebar` holds a folder's row, its sign in the
    rail and its tile, and a note's row and tile, to the same entries: an entry added for one is
    there for all.

69. **Pinned, the sidebar makes room in one layout, and glides there; peeking, it moves nothing but
    the card.** (Henri, 2026-10-26: the card over the note everywhere did not please him after all —
    Notion's way.) Opening it lays the note out once: the room is made by rules on `data-sidebar`
    that set `padding-left`, `#overview`'s `left` and the halves' widths directly — no custom
    property that changes on `body` or `:root` (every element's style made anew; no
    `:root:has(…data-sidebar…)`), what fits itself to the room told by `resize` only once the glide
    is over. The note, All Notes and the halves glide to their places by `transform`
    (`showSidebar`); the line at the window's top stays. Peeking (`data-sidebar="peek"`) changes no
    layout and tells the host nothing; nothing is scanned or sent for a sidebar shown or hidden.
    `rig.sh sidebar` measures the room made, the click's time, the peek at the edge and the button.

91. **What is shown inside something that hides is `visibility: inherit`, never `visible`.** A
    child that says `visible` stays there — invisible by its parent's `opacity: 0`, but clicked —
    when the parent turns `hidden`: the panel at the right, closed, still took the clicks on its
    tab (#18). The parent's `visibility` hides all of it only if no child sets its own.
    `web/test/write.test.mjs` ("the panel at the right, closed again") clicks where it was.

107. **What only tells stands under what is used, and a button that is the way in stays the way in** (#46, Henri: „menu /
    chat sollen immer über dieser claude nachricht sein … da soll nicht der claude stop button sein, sonst hat man keine
    möglichkeit in den chat zu gehen während es rattert“). The line „Claude is thinking…“ came after the board's menus in
    the page and lay over the More menu; and while Claude worked, its button was its stop — no way into the card or the
    chat until it was done. A line that only tells comes before the menus in the board's markup; the button stays what it
    is, the stop is a small button of its own at the line's end. A stop pressed before the answer is even asked holds too
    (`claude.pending`). Check: `rig.sh board-ai` (More over the line is what is under the pointer there — with the line
    made to take the pointer for the moment, since `pointer-events: none` hides it from `elementFromPoint`; the button
    stays Ask Claude; the line's stop stops).

113. **A menu with signs has a sign in every row** (#53, Henri: „kontext menu wenn man rechts klick auf ausgewählte
    blöcke macht: icon bug“). The menu of selected blocks took its middle rows from the "/" menu, each with its sign,
    and set its own rows (Transform with AI, Cut, Copy, Paste, Duplicate, Delete) without one: the menu draws a column
    of signs once one row has one, and those stood there as empty boxes. A row put beside rows of another menu brings
    its sign (`active/blocks.js: menuItems`). `dev/tests/blockkeys.test.mjs` (every row has its sign).
117. **Every menu has a sign in every row, and an entry has the same sign wherever it stands** (Henri, 2026-11-10, on the
    right click over text: „warum fehlen hier überall icons?“ — „ja, überall icons rein“). The menu of a right click over
    text had no sign at all, beside the menu of selected blocks with signs for the same entries. A row names its sign by
    the key of its name in `strings.js` — `id` in the note's menus (`active/menu.js: signOf`, its own table and then the
    page's), the sixth place of a row in `menuAt` (`viewer/menus.js`: the reading view's, a field's, a whiteboard's) —
    and the key's sign is written once (`viewer/base.js: SIGN`). A new entry gets its key a sign there, or its own
    `icon`. `dev/tests/menusigns.test.mjs` (the right click over text and its menus beside it, a thing's, a table's,
    the page's, a whiteboard's names, the bar's styles).

130. **A box of what stands in the zoomed column is the window's** (2026-11-21, Henri's picture: at a note's size of 125 % the
    fields of chosen blocks stood off their blocks, smaller and up to the left). The note's size is CSS `zoom` on the column
    (`--doc-zoom`); what lies over the note is in the window (the handle, the fields, the lines, the bars, menus — on the
    body), placed by boxes and compared with an event's place, as the standard has zoom (Chromium, where the web tests run:
    the window's pixels). WebKit — the Mac's, Safari on an iPad, WebKitGTK — gives a box inside the zoom in the column's own
    pixels: it divides the place in the document by the zoom and takes the window's scroll off after, so a box is
    z × (box + scroll) − scroll in the window's (a first fix that only multiplied was right at the top of a note and too
    high by a quarter of the scroll further down — Henri's second picture). viewer/base.js turns such a box into the
    window's where the engine does so (measured once, when a zoom first stands; at 100 % nothing is asked). A layer is never
    put inside the zoomed column to be placed by a box. Check: `CastGestureTests.testAtANotesSizeTheFieldsStandOnTheirBlocks`
    (in a scrolled note; where things are is found by `elementsFromPoint`, not by a box). A check of where something
    stands runs scrolled too: at the top of a page what depends on the scroll cannot show. And a length of its own on what
    stands in the zoom — a transform, a block swiped — is the window's times the zoom, in every engine (`P.cssZoom`): a
    swiped block is moved by the finger's way / zoom, and its field takes the block's shift times the zoom (it jumped by a
    quarter of that once the block was back — Henri: „es springt erst nach kurzer zeit zur korrekten auswahl“).

### What is drawn while something is coming in

4. **Never rebuild a whole container at every piece of a stream.** Redraw only the part that
   changes, a few times a second, and skip the redraw when the HTML is the same. An element that
   animates (a spinner) must be one that *stays* — recreated, its animation starts over each
   time and looks like stutter.
5. **What grows while it comes gets a place of fixed size**, so that nothing around it moves.
6. **A view that opens shows its content in the first frame.** Read first (with a short limit),
   then start the opening animation — not the other way round.
7. **A page is as wide with little on it as with much**, and as wide in one layout as in another:
   scroll containers that can be short or long reserve the scrollbar's room
   (`overflow-y: scroll`), and two layouts of the same page share one `max-width`.
119. **A list of hundreds is made a part at a time, and nothing asks for its layout before the first frame** (2026-11-17,
    Henri: „vor allem eine crispy cleane Performance“ — measured, not reported). All Notes over a folder of 417 notes made
    every row and asked for their layout to start their fading in (`el.offsetHeight`), and again to put the scroll back to
    the top: 104–180 ms before the first frame, 300–415 ms to the second. The first rows are made at once and the rest in
    the frames after (`build`, `BUILD_FIRST`) — whole only where the list is made anew in place (`refresh`: the window
    stays scrolled); a fading start takes the styles (`getComputedStyle`), not the layout; shut, All Notes rests
    (`data-rest`: content-visibility). A formatter is made once (`quickWhen`: `toLocaleDateString` made one at each call,
    33 ms for 417 dates), and a diagram is drawn after the note is on the screen (`renderMermaid`). Check:
    `macos/Tests/MdViewTests/PerfTests.swift` (I: All Notes over a copy of the notes; K: the spare window).
    What is made once instead of twice says where it stands once it is there (2026-11-18, found by
    `web/test/library.test.mjs`, which had not run on the Mac): a folder's row opened All Notes, built it where the note
    lay and again in the folder; built once, the sidebar heard where All Notes stood while it was made, before it was
    open, and marked the note's folder — All Notes' `open` tells it again (`mdoverview`). Checks:
    `web/test/library.test.mjs`, `macos/Tests/MdViewTests/SidebarNativeTests.swift` (a folder chosen from a note).
121. **A note chosen is drawn as it comes, and nothing that changes often is set on the root** (2026-11-18, Henri: „crispy
    cleane Performance“ — measured, not reported). From a click to the note on the screen took 173 ms in Low Power Mode
    (30 frames a second), from a row of All Notes 194 ms. The page waited two frames before it drew a chosen note and a
    third before it showed it (`render` in `viewer/render.js`: now at once, and shown with the next frame; only a note
    longer than `LONG` makes way first). The toolbar's width was set on the root (`--tb-w`, `viewer/tabs.js`), so every
    element of the page was styled and laid out anew when the toolbar came back after All Notes: 60 ms of one frame — a
    custom property is set on the element that uses it. A pattern run at every letter of a note (markdown-it-emoji, 1 900
    names: 15 ms of a 35 KB note) gets a cheap test first (`emoji_skip`, `viewer/markdown.js`), and the shell's index of
    a folder's files is made from the listing (`Resolver.swift`: 90 ms of the main thread every eight seconds before).
    Checks: `dev/tests/going.test.mjs`, `dev/tests/emojiskip.test.mjs`, `macos/Tests/MdViewTests/SwitchTests.swift`;
    the times: `PerfTests.swift` C2 (a click, a row of All Notes, the drawing alone).
67. **What comes in later is drawn again everywhere it shows, not only where it was asked for.**
    Lucide's folder signs load when a folder first needs one (`folderGlyph`, `viewer/sidebar.js`);
    whoever asked, the sidebar *and* All Notes (`MdOverview.folderChanged`) are drawn again when
    they are there — else one place shows the folder's own sign and the other the plain folder.
52. **A control is there by what it is for, not by an answer that comes later.** Sync Now stands
    where the folder is linked (`history.linked`), not where the two sides have been reconciled
    (`history.sync`: nothing until the first answer, half a minute after a start or longer).

97. **What Claude draws costs what it writes, and it is told what is wanted at length** (#32, #33). Every
    letter Claude draws itself is a path of points it writes out: a study sheet in drawn letters took 22 000
    tokens and three minutes for one page, and a large one ran into the limit and broke off — so long text goes
    as the step "write" (the app's hand draws it), drawn letters only for titles and labels. A board's own
    prompt (`ai.rs`) said "within the part the window shows", and a notebook could not grow: a "large" sheet came
    as one squeezed page. Say how much is meant (pages, lines), let the content run on below, and give a
    notebook the pages it writes on. What it takes away is one step and fades out together (`{"del":[…]}`, the
    strokes of one step one group) — never stroke by stroke. Checks: `dev/tests/boardclaude.test.mjs`,
    `web/test/notebook.test.mjs`; the real model measured by hand (`claude -p` with the board's prompt).
99. **A formula on a board is set as a hand writes it, and nothing written is left out** (#36, #37). Henri,
    of „1/(5z^4) = z/5 (da z^5 = 1)" written by Claude: „das will ich NIE WIEDER SEHEN" — and signs went missing
    mid-formula: the hand's font had no −, no Greek letter, no ∈ ∫ ∑ ℝ, and a sign it has not is left out
    silently. A formula goes as LaTeX between dollars in the text of "write", and `board/claude.js` lays it
    out (`texParse`, `texBox`): a fraction over its bar, exponents raised, indices lowered, a root's sign,
    brackets as tall as what they hold; a `^` or `_` in plain words is raised or lowered all the same. A sign
    a formula needs is drawn in the font's units (`SIGNS`), never dropped. A formula is one unit of the line:
    the hand's chance on a letter's width is not put on it (it pushed what follows into its end), a line with a
    fraction stands taller, and an underline Claude put where a line of words would end goes under the fraction
    (Claude cannot know how far it reaches). Checks: `dev/tests/boardclaude.test.mjs` (#36, #37); the real model
    by hand (`claude -p` with the board's prompt, its answer drawn).
100. **A stroke is evened out along its length, never over a count of its points, and Claude's writing is written, not
    traced** (#39, Henri: „sieht schon wieder so gepunktet aus“ — „das soll nicht aussehen wie in einem Font“). The breadth
    of a stroke was the mean of five points; a pen and Claude's hand give a point every pixel or less, so a thick stroke's
    edge rose and fell with every change of pressure — beads. Breadth and direction are taken over a stretch about as long
    as the stroke is broad (`breadths`, `outline` in `board/render.js`). And the hand laid trembling over a font's line:
    every letter, every sign of a formula and every stroke Claude draws goes through the one hand of `board/hand.js` — the
    line's skeleton aimed at, moved to as a hand moves (lognormal movements, bowed, overlapping), the pressure following its
    speed — so that they belong together. Checks: `dev/tests/boardclaude.test.mjs` (#39).
101. **On a notebook what Claude puts stays on a page** (#40, Henri: „die KI hat zwischen die Seiten geschrieben, das sollte
    eigentlich gar nicht gehen“). Claude is told the pages and their margins, and places by its own reckoning — which a
    hand's writing, a line taller for a formula, outruns. The app keeps it there: a line of words that would reach into a
    page's foot, the gap or the next page's head goes onto the next page and the lines after it with it; a drawing or a
    thing goes over as a whole; and what the same answer puts later goes down as far (`intoPage`, `flowAt` in
    `board/claude.js`; the pages from `board.js`: `bookOf`). Checks: `dev/tests/boardclaude.test.mjs` (#40).
102. **A command of a formula is its sign, never its name** (#41, Henri: „hier fehlen Zeichen“ — „p = aoplusb“, „barab“).
    A command the hand did not know was written out as its name, as a hand would copy it: `\oplus` as „oplus“, `\bar{a}` as
    „bara“. What Claude writes in LaTeX is what a mathematician writes, so the hand knows it: the signs of logic, sets and
    geometry (`TEX`, drawn in `SIGNS`), `\not`, and the marks over or under what they mark (`ACC`: bar, overline, hat,
    tilde, vec, dot, ddot, underline). A new command: its sign drawn too, or it is a name on the page again. Checks:
    `dev/tests/boardclaude.test.mjs` (#41).
103. **Text Claude writes never lands on text the same answer wrote** (#42, Henri: the headings of a study sheet over the
    last lines of the part before them). Claude places each step at a y of its own reckoning and counts a part's lines by its
    "\n"; the lines its words break into at `maxw` it cannot know, and it draws the whole answer before it sees any of it. A
    "write" that would lie on an earlier one goes under it, and what the answer puts after it goes down as far
    (`"\u0000texts"`, `flowAt` in `board/claude.js`) — a frame, an underline or a marker over words is meant to lie on them
    and only goes along. Checks: `dev/tests/boardclaude.test.mjs` (#42).
109. **Each sample of a pen is a point of the stroke once** (#51, Henri: „mit dem Apple Pencil immer noch die komischen kleinen
    Punkte“). An iPad's WebKit hands a Pencil's bundle of samples over again with a second move of the same frame; taken twice,
    the stroke ran back over its last four points at every step, and its edge was a row of knobs — no evening out of breadth
    (rule 100) helps against that. A sample older than the newest one taken is left (`taken`, `board/pointer.js`) — older, not of the same time: WebKitGTK
    counts whole milliseconds, and a busy page takes several samples in one (`rig.sh pdflag` lost them); a stroke in
    a file whose points run back in time is read with those that go on (`onward`, `board/format.js`). Found in Henri's own
    strokes (the times in the file), not guessed. Checks: `web/test/board-touch.test.mjs` ("taken once"),
    `dev/tests/board.test.mjs` ("ran back").
110. **A marker is round, as GoodNotes draws one** (#52, Henri: „der Textmarker ist immer noch eckig, es soll rund sein, 1:1 wie
    bei GoodNotes“). It was made a chisel held one way, on a guess from a screenshot (the register, „strange shape … big
    highlighter“): its ends upright and flat. A marker's line is one line as broad as the marker, round at its ends and where
    it turns, its opacity one for all of it (`outline`, `board/render.js`). Checks: `dev/tests/board.test.mjs` ("as GoodNotes").

### Markdown that is rendered somewhere new

8. **Use the reading view's renderer** (`core.mdHtml` / `core.mdInto`) for anything that shows
   Markdown outside the note. The editor's island kit does not render formulas inside a table.
9. **A bare `<svg>` in Markdown is put into an `svg` fence before it is rendered or inserted**
   (`core.fenceSvg`): as plain HTML its empty lines end the HTML block and the picture falls
   apart.
85. **What wraps a block in the reading view does not change what the block is in the active
    mode** (#12): a code block or a formula with its caption is a `figure` to markdown-it, and was
    taken for "other" — its dialog was the raw Markdown's, the caption no field of its own. Kind
    comes from what is inside (`A.store.typeOf`), and the caption is taken off before the block is
    taken apart (`parseCode`, `parseMath`) and put back after.
120. **A formula LaTeX reads is drawn, where KaTeX alone would not** (Henri, 2026-11-17: `s_\max`
    and every formula with it red). KaTeX takes no function of its own (`\max`, `\min`, `\sin`) as a
    sub- or superscript without braces; LaTeX does. Every formula goes through `core.texHtml`
    (`viewer/markdown.js`), which gives what KaTeX names its braces and draws it again — only a
    formula that failed costs a second try. The note keeps what was written.
    `dev/tests/texscripts.test.mjs`.

### What the pointer does

68. **What goes with the pointer hangs in the window itself**, not inside the part it was taken
    from: a part of its own layer (All Notes, z-index 14) holds whatever is in it under the parts
    above it (the sidebar, 16), and a drag is pulled across them. `moving.start(…, { into:
    document.body })`, with what the copy needs of its part's styles said for `.drag-ghost` too —
    also in every look that draws the part anew (#19: Velum Refined's tiles, `#overview .ov-tile`
    in `look.css`, left the copy the old tall sheet; `read.test.mjs` compares the copy with the tile).

30. **A press-and-pull never falls through to the browser by accident.** On anything that is not
    text — a picture, a diagram, a formula, a file, a whiteboard's block — decide what the pull
    means (it moves the block); left alone, the browser starts selecting text. And
    `closest("[contenteditable='true']")` from inside the note always finds the note itself:
    check that what was found lies *inside* the block.

31. **`preventDefault` on `mousemove` stops nothing the browser does with a held button.** A
    text selection is held off by `selectstart` (prevented) and `user-select: none` for as long
    as the button is down — and both are let go on `mouseup`, `dragend`, `drop` and the window's
    `blur`, or the note stays unselectable.
32. **A check with made-up events proves the app's own handlers, not the browser's behaviour.**
    What the browser does by itself with a real pointer — selecting, scrolling after a
    selection, a native drag — is not in such a check. For anything a held button does, use the
    real pointer: `dev/vptr` moves and presses one in the rig's compositor (`rig.sh dragreal`
    shows how a probe hands it its way). A fix for such a bug is not verified without it.
33. **No style that makes the note unselectable, not even for a moment**: in WebKit
    `user-select: none` on a contenteditable takes the caret and the typing with it.
34. **The rig's window can be half as wide as usual** — another session's rig shares the hidden
    workspace. Probes that measure layout (`blocks`, `columns`, `m5`) then fail with or without
    a change: compare against the committed code before blaming the change.

35. **Never `preventDefault` an event in the capture phase that the editor must still see.**
    ProseMirror ignores every DOM event that arrives with its default prevented
    (`eventBelongsToView`). Prevent it in a bubble-phase listener on the document — the default
    is still held off — or the editor loses its clicks.
36. **A check of "it opens on a click" uses the real pointer and asserts that it opened.** The
    first real-pointer check only recorded whether the dialog was open and asserted nothing;
    the regression went out with a green run.
37. **The rig's pointer tool loses its bearings when the rig's output is resized** (another
    session's rig joining or leaving the hidden workspace): `rig.sh stop`, `start` before a
    real-pointer run that fails with "the pointer was not heard". Never `pkill -f` a pattern
    that matches the running command itself.

38. **Everything the editor lays over the note is `user-select: none`, and `selectstart` on it is
    refused.** A handle, a drop line, a rectangle, a grip: a press there must never begin a
    selection of the browser's — it anchors on whatever of the page is selectable (the last
    element in the body, as a rule) and reaches to the pointer.
39. **Focusing the editor never moves the note.** WebKitGTK scrolls to the page's last selection
    on `focus()` even with `preventScroll`: `view.focus` (active/view.js) restores the scroll
    position, and nothing calls the DOM's `focus()` on the editor directly.
40. **When a bug does not show in the rig after two honest tries, record it where it happens.**
    `dev/probe-trace.js` runs in Henri's own window (`MDVIEW_PROBE=…`) and writes down presses,
    drags, every selection-setting transaction with its caller, and the browser's own
    selection. One recording named the cause three fixes had guessed around: the fixes were for
    a pull on the picture, the bug was a drag by the handle.

41. **What is done to "the note" is done to the note's file text, not to the page on screen.** A
    note with pages is one text; the editor shows one page of it. Anything that reads the note
    for someone (Claude, an export, a search) reads `core.ai.fileText()`; anything that rewrites
    it goes through `setFileText` (one step of the note's history, the page on screen stays).
42. **A field that is being typed in is never rebuilt from under the hand.** Whatever redraws a
    bar or a panel keeps the focused field's text, caret and focus — and what is typed is taken
    while it is typed (debounced `input`), not only on `change`, which never comes when the
    field is replaced.

43. **The size a dialog was pulled to is kept for all dialogs of their own size (not a block's, 82), so a dialog that needs room has a
    floor of its own** (`#dlg[data-split].sized`): a size right for a formula is no size for code
    beside its picture. A dialog that is not to be pulled at all (Transform with AI) hides the
    corner and takes no kept size.

44. **What goes with the pointer in a drag is drawn by the page** (`moving.start`: a copy of the
    row or tile, moved on `dragover`), and the browser is handed an empty picture. WebKitGTK's
    own picture of an element comes out twice as large on a screen scaled by a fraction, and
    shows at full size, unclipped, whatever the element holds made small with `zoom`.
45. **The rig's screenshot is of the rig's own window** (`shot` asks for the nested compositor's
    pid): with several rigs side by side the first window found is another session's.

48. **What a pull or a click takes of a block follows the same rules wherever the block stands.**
    The document and a column both hold lists; a rule written into the code that walks the
    document's own blocks ("of a list the items it reaches, not the list") does not hold in a
    column, which is walked by other code. Such a rule is a function both call, and its check
    pulls over the same kind of block in each place (`rig.sh colsel`).
83. **What is selected is what a handle's drag takes, whichever way it was selected** (#6): blocks
    selected as wholes, and text selected over several blocks alike — a pull on the handle of one
    of them takes all the blocks the text reaches into, shown and moved together. Only the block
    selection was asked; text over three blocks, the first one's handle took the first alone. The
    blocks that go are one function (`draggedOf`, `active/blocks.js`) that the picture and the
    move both use; `dev/tests/pick.test.mjs` checks it.
74. **A selected block's field is one look for every kind of block**, drawn in the layer over the
    note (`drawFields` in `active/blocks.js`), never painted on the block itself: there a block's
    own surface (code, a table's sheet, a picture) covers the tint, a rule has no room for it, and
    each kind ended up with a look of its own. The fields of blocks that follow each other leave
    the same gap whatever the blocks' margins. A web test measures it over all kinds at once.
51. **A thing on the whiteboard is met where it is drawn, never by the box around it.** Whatever
    asks "is this under the pointer, in the box, in the loop" asks `items.js` (`hit`, `crosses`,
    `outline`, `inside`) — `bounds` is for what must fit on the screen or in the picture, not for
    choosing. How far beside a thing still counts is said in screen pixels (divided by the zoom),
    not in the board's units.

57. **What a gesture makes larger is what lies under the pointer** — a pinch, a wheel, on a
    whiteboard and over a PDF. Where the host says only how much (a touchpad's pinch on the
    desktop), the page remembers where the pointer is. A step that comes in notches (a mouse's
    wheel) is a glide to where it leads, never a jump.
124. **A board of pages keeps its pages in sight** (2026-11-19, Henri: „im Notizbuch finde ich es vor allem nicht intuitiv
    … das Zoom-Verhalten und das Verschieben des Notizbuches, das ist man ganz noch außerhalb des Bildes … damit man als
    Nutzer keinen Grund hat, zu GoodNotes zurückzugehen"). A notebook — and a PDF under a board — moved as freely as the
    endless whiteboard: pulled off the page into nothing, pinched to a speck, opened with a page small in the middle. The
    view has edges where it has pages (`limit`, `inside`, `settle` in `board/view.js`; `edges` in board.js measures the bars'
    room): a pull beyond them is a rubber band and goes back when the hand lets go — and every way a hand lets go says so
    (`rest` in `board/pointer.js`: fingers up, a glide run out, the wheel's steps or a host's pinch stopped). The glide back
    runs on a timer too where no frame is drawn, as the board's other glides do. Checks: `dev/tests/boardview.test.mjs`,
    `BoardTests.testANotebookKeepsItsPagesInSight` (macOS).
    Then (Henri, same evening: „es reagiert zu langsam wenn man sich weg von der Seite bewegt und fühlt sich nicht flüssig
    an"): the way the pages fit whole has no rubber at all — at the page's width the side of every push down made the
    notebook sway —; a glide (the system's, ipad-cast's) that runs into an edge is let go at once, not held out there to its
    last step (`glided` in board/pointer.js: shrinking steps beyond the edge); and nothing asked at every step measures the
    window anew (`size` in board.js is kept per size). WebKit at the cast's size gave 60 frames a second with 200 strokes
    both before and after: what was felt was the sway and the hang, not the drawing.
    And (Henri: „geht teilweise zu weit" … „ich komme oft nicht an Stellen, wo ich hin will"): on a Mac the board added a
    glide of its own after the system's (or ipad-cast's) — the board's wheel coast is for WebKitGTK, which gets no momentum —,
    and took any step over 30 px for a mouse's notch and glided to it, lagging behind a quick finger (WebKit says a notch as
    40 px exactly: `notch`); a pinch where the pages fit across put them in the middle at once, so the place pinched slid
    from under the fingers (66 px a step: `place(…, pan)`); and after a glide's bounce a step back was thrown away too.
    And (2026-11-21, Henri: „wenn man vom Dokument wegscrollt funktioniert das Zurückspringen noch nicht ganz clean.
    manchmal wackelt es mehrmals hin und her"): a glide guessed from its steps is no glide — two of its steps that WebKit
    hands on as one made a hand of it again, the rest of the glide pulled the notebook out again, and the steps' pause
    under a finger that rested let the pages go back from under it. On the Mac the shell says what the hand does as the
    system says it (`FilesWebView.scrollSay`: on the glass, lifted, the glide after it, its end → `mdPhase` on the wheel,
    "mdscrolllift", "mdglideend"); the board holds under a hand until it lifts, and a glide's first step beyond an edge
    lets the board go and ends the glide for the board (`ranOut`). The guess stays only where no host says (WebKitGTK, a
    browser). A glide back already under way is not begun anew (`rest` in board.js). Checks:
    `NotebookScrollTests` (macOS: the cast's and a trackpad's wheels with their phases, through WebKit).
125. **What WebKit on the Mac says of a pointer is not what it is** (2026-11-19, the Pencil over ipad-cast). A tablet's
    events — the system's mouse events of the tablet-point kind, with the pen's pressure and tilt in their own fields —
    reach a page in WKWebView as `pointerType: "mouse"`, `pressure: 0`, no tilt; a finger the cast turns into a click is a
    mouse's too. The shell reads the event's fields and says what it is just before WebKit hands it on
    (`FilesWebView.penSay`, `window.__mdPen`); the shell's script (`__mdTold`, the first of all the page's listeners)
    gives a "mouse" pointer there and then its own kind, pressure and tilt — on the event itself, so whatever asks it later
    sees the same: the whiteboard, and the whole page's ways for a finger (viewer/hand.js, viewer/touch.js). It was on the
    whiteboard's stage alone at first, and on the Mac no finger was ever one for the rest of the page — no bars of tiles,
    no edit menu, no finger's sizes (2026-11-20, Henri: the touch optimizations "wirken in der mdview macos native app
    nicht"). What the cast makes of a finger that is not a press is said too: a finger held and let go is its right click,
    a finger moved its scroll and glide (a wheel said is `pointerType: "touch"`; unsaid, a wheel took the finger away).
    Checks: `BoardTests.testThePencilOfTheCastIsAPen` (made-up tablet events through the web view),
    `CastFingerTests.testACastFingerIsAFingerForTheWholePage` (a tap, a scroll and a hold of the cast's process).
129. **A gesture of the cast's finger is read from what the cast makes of it, not from a touch** (2026-11-21, Henri: „lange
    touch von notizen ordner und so geht nicht, blöcke ziehen zum auswählen auch nicht“). The cast says nothing while a
    finger rests: held still and let go it is a right click at the lift (no press at the finger's coming down), so a hold
    timed from a touch's press never runs out — a finger's right click (`pointerType: "touch"`, button 2) has been held
    already and does at once what the hold does (All Notes' tile chosen: viewer/touch.js). A finger that moves is a
    trackpad's scroll from where it came down; the shell says its beginning and its lift (the first wheel `mdBegan`,
    "mdwheelend": FilesWeb.swift), and the swipe that chooses a block follows a finger made of the wheels' steps
    (active/blocks.js). WebKit holds a gesture's wheels only if its first one was held: the swipe is taken on that first
    one, as BUGS 73 takes the first touchmove; heard on the active mode's element alone, so a held wheel holds nothing else
    of the page. What a timer waits for belongs to the one it was set for (a lift never said ended the next swipe). And a
    menu opened out of sight to be read (the bar's entries, `body[data-ip-proxy]`) is the page's own, never the system's:
    the Mac's NSMenu was shown and held everything until it was shut. Checks: `CastGestureTests` (a hold on a tile in both
    layouts, swipes through WebKit's own wheel events).
58. **A panel lies over the window; it does not push it.** Outline, pages and notes of a PDF, the
    panel at the right: nothing makes room, no page moves or is drawn anew, and what scrolls
    inside it never scrolls the window (`scrollIntoView` does — set the list's `scrollTop`).

59. **A view that comes over another of the same thing begins as that one stood.** The whiteboard
    over a PDF: the pages lie where they lay — both lay them out by one rule (the gap between
    pages grows with the size in both) —, they come up with the pictures the viewer had, never
    bare, and what belongs to the view below goes as the other comes (its card; of its controls in the
    window's toolbar only the pen stays, which ends the drawing) — it goes by fading as the board's bars
    come, not in one frame with nothing yet in its place (`data-pdf-fading`; web `pdfdraw.test.mjs`, #15).
    Going back is the same in every way it is left — the pen, Esc, a tab, a note, the window closed: the
    view below is put where the upper one was, never where it stood before; and a window that only
    loses and gets its focus again (another window clicked, a tap outside) leaves nothing
    (`rig.sh pdfink`).
    What the tabs take of the window's top (`topRoom`) is down to the strip's lower edge, not its height: Velum's
    strip floats below the top, and a board that began at its height lay into it (web `pdfdraw.test.mjs`, #14).
    Where it begins at the tabs' lower edge, what lies under them fades out there as the pages do while they are read (the
    band of `viewer/look.css`, `body[data-tabs]::after`): begun at that line with nothing more, a PDF scrolled and then drawn
    on was cut off at it — an edge between the document and the tabs (#47, Henri: „der übergang zwischen dokument und
    menubar, das ist eine kante“). `rig.sh pdflook` ("scrolled, then drawn on").

60. **A drag is checked with a real pointer.** Made-up drag events (a DataTransfer of the page's
    own, dispatched) are taken whatever they say; the browser's own drag takes a drop only where the
    page said, at the last dragover, it would take it in a way the drag allows (`dropEffect` within
    `effectAllowed`). Whatever is dropped on gets a check through `dev/vptr` (`rig.sh dragreal`,
    `tiledrag`, `railfav`).

### The clipboard

10. **HTML the editor puts on the clipboard is marked as its own** (`data-pm-slice` or
    `data-mdview`). Unmarked, it is read back as foreign HTML, and everything HTML cannot say —
    a picture of svg, a formula, a whiteboard — is dropped; only the text arrives.

### Pages inside a note

11. **A page's line carries the page's id** (`<!-- page: Name #p3 -->` as the editor sees it).
    Whatever rewrites such a line — a menu, Claude — must give the id back, or the page's content
    is orphaned. `carryOut` in `ai.js` restores a missing id by name, then by place.
12. **Claude sees a page as its line only**, not what is in it. Say so wherever it matters.
88. **A page on the clipboard is the page, not its line.** The id in a page's line means something
    in its own note only: copied (`clip.copyText`, `pages.copy`) the line is written out as
    `<!-- page: Name -->` … `<!-- /page -->`; pasted (`pasteData`, `pages.adopt`) such text is pages
    again, each with an id of its own here. Else the page is empty in any other note (#13).

### Changing the note for the user

13. **A change made for the user leaves the caret, the selection and the scroll position alone.**
    No `Selection.near` (it lands on whatever block is next, a picture gets selected), no
    `scrollIntoView` (the note jumps). Bring a change into sight only when it is out of sight,
    and gently.
14. **Several changes for one request are one transaction**: one step of Undo.
69. **What is the note's as a whole is offered in every mode a note is shown in** — its ground and
    width (the panel's Style), its numbers — reading, active, the source, the source beside its
    reading. A mode that cannot do a part of the panel dims that part; it does not take the panel
    away. Written from the source, it is an edit of the source's text (`P.edReplace`: the editor's
    own undo), not a new text put in. A new mode, or a new part of the document's: `dev/tests/docmodes.test.mjs`, `rig.sh docstyle`.
128. **The properties the app writes stand on the file's first line** (2026-11-20, Henri: the panel's Page width "wirkt
    nicht"). Properties are properties only there; a note that began with blank lines got them from the active mode
    under its head (store.js wrote what stood before the first block before every first block), so they were a rule and
    a heading, the width stayed normal, and every next choice made another block under the last. Properties that are the
    first block are written without what stood before them (a comment from there goes below them). The panel's row is as
    tall as the control in it (a finger's 40 px, rule 116). `macos/Tests/MdViewTests/PanelStyleTests.swift`.
91. **The place between two blocks is between blocks only**, never inside a table (#17). ProseMirror's
    own gap cursor stops wherever two "closed" nodes meet and a textblock could go — a table's cells
    are isolating textblocks, so it stopped between every two cells of a row. A node that holds no
    blocks says `allowGapCursor: false` in the schema (`table`, `table_row`); `dev/tests/tablegap.test.mjs`.

### The shell (Rust)

15. **A `const` string is compared by content, never by pointer** — it may be copied wherever it
    is used.
16. **A setting the page uses must be in the shell's list of defaults** (`shell.rs`), or it is
    not kept.
17. **A message from the page that makes the shell read a file names only files the shell
    already knows** (the folder's notes, files picked in the system's own window).
50. **A file a note names is looked up by the one function that knows where such files are**
    (`scan::found`; in the web host `foundIn`, `where`): where the link says, else the base
    folder's `assets`. Whatever takes a path that came out of a note — the file server, a link,
    a whiteboard, a PDF, a copy, a share — asks it and never the disk directly; whatever puts a
    file into a note asks `attachment_dir` where and `way_to` how it is named. A note's place is
    not part of how it names its pictures: it is moved, and its blocks are pasted elsewhere.
69. **Where a `[[link]]` leads is worked out the same in the shell and in the web host**
    (`scan::Resolver`, `resolver` in `core.js`): beside the note, the root (the vault, else the
    folder's, project's or repository's top — never the note's folder alone), then by name below
    the root. A change to one is made in the other, with a test on each side. And "nowhere" is no
    answer for good: a miss on what may not have been all the files looks once more, and the page
    asks once more for a link it was told leads nowhere — once, never in a loop.
18. **A path from Windows is not a path from Linux**: `C:\…`, `/C:/…` in a URL. Whatever builds
    or parses a file address is checked by the Windows probe (`system-probe.yml`), not by eye.
61. **What flickers while nothing of the page changes is WebKit's, and is filmed, not probed.** A
    probe sees the page's state, not the frames the window gets: `rig.sh scrollup` records the
    nested screen (`wf-recorder`) and looks at each frame. The renderer is chosen in `main.rs`
    (`WEBKIT_DISABLE_DMABUF_RENDERER`): before it is changed, that case runs several times —
    the torn frame comes one to four times a film, not in each. Since 2026-10-24 the app draws
    with the GPU (the DMA-BUF renderer on: rule 76) and the rig without it — its nested compositor
    takes the GPU's frames too slowly for a film or a probe to end; the flicker is then looked for
    on Henri's screen.
62. **Without WebKit's DMA-BUF renderer there is no blur.** `backdrop-filter` is drawn on its way
    only: off (rule 61), glass is a pale film the text behind it is read through. What is glass
    takes `--glass` and `--glass-filter` — never a colour and a blur of its own — so that
    `body[data-flat]` makes all of it a ground that covers. `rig.sh glass` looks at the screen; the
    page's computed style says blur either way.
63. **Nothing moves out of sight.** An animation that turns for good (`infinite`) runs only while
    what it stands in is shown — `animation: none` otherwise, as `#busy` and `#history` have it.
    Without the DMA-BUF renderer (rule 61) each of its frames is the page drawn anew, whether it
    can be seen or not. `rig.sh idle` reads what a window at rest costs.
64. **A long hold of the page comes when nothing moves.** Without the DMA-BUF renderer an
    animation stands still while the page works, a spinner as much as a glide: what answers a
    click (a thumb, a fade) runs to its end first, and only then does the heavy work begin. No
    wheel that would turn through it, and nothing page-wide that changes meanwhile (dimming the
    note is the page drawn anew each frame). `rig.sh switchlag`.
65. **What a scroll draws anew at every step is little.** Without the DMA-BUF renderer the whole
    window is painted at each step; a layer of thousands of elements (a PDF's words to select) is
    then put out of sight while the pages move — `visibility`, not `display`, so that nothing is
    laid out again — and built only when the hand rests. Measured on Henri's screen, not only in
    the rig: there the page is drawn at twice its size (`rig.sh pdfscroll`).
69. **What a hand draws is drawn anew where it draws, not across the window.** A canvas cleared
    whole is the window painted anew whole — and, without the DMA-BUF renderer, all that lies under
    it, the PDF's pages too. The stroke under the pen clears and draws only around its end at each
    step (`live` in board.js); all of it only when it begins, ends or the view moves. `rig.sh
    pdflag` measures from the pen's sample to the frame and asks what is cleared;
    `web/test/ipad.test.mjs` asks the same of a pen in the browser.

69. **Nothing is held at the window with `background-attachment: fixed`, and what a scroll paints
    anew is cheap to paint.** A fixed background makes WebKit paint the whole window at every step
    of a scroll even where it could move what it drew (the DMA-BUF renderer): a ground that stays
    with the window is a layer of its own (`position: fixed`, `:root::before`, `viewer/page.css`),
    and what must show the same picture (the strip of tabs) draws it with the window's offset.
    Without the DMA-BUF renderer every step is painted anyway, so what lies in the window must be
    cheap: no blurred shadow and no rounded clip around a large canvas (a PDF's pages), no blend
    mode on an empty layer, no `backdrop-filter` under `data-flat`. Measured, not guessed, at twice
    the size: `rig.sh scrollperf` (frames and CPU while a note on each ground, and a PDF, scroll).
131. **A note's ground is let through by whatever lies over it, in every look** (2026-11-27, #60: "Hintergrund wird nicht
    korrekt angezeigt"). A look that paints the body or a band over the page (`viewer/look.css`, the Velum look, the default)
    says what it does under `data-doc-bg` too: a rule as strong as `page.css`'s and later in the page wins over it, and the
    ground was left in the scrollbar's track only. The ground's picture is set by `background-image`, not in the
    `background` shorthand behind the colour — two pictures there (grid) and the whole declaration is thrown out.
    `web/test/ground.test.mjs`.
75. **No blurred shade on what stands beside a scroll.** A `box-shadow` with a blur is blurred
    anew in every frame the window is painted — without the DMA-BUF renderer every step of a
    scroll; the sidebar's shade, its whole height long, made a note scrolled beside it take half
    as long again per frame, and the sidebar slide in unevenly. What is shown while the page
    scrolls or glides takes its shade as a picture, blurred once and cut in nine (`border-image`,
    the sidebar's `body::before` and the sheets' `::before`); a ring without blur (`0 0 0 0.5px`)
    costs nothing. A rig of its own size and scale: the frames are read at twice the size
    (`MDVIEW_RIG_SCALE=2`, `rig.sh sblag`), where at scale 1 nothing showed.

76. **The window is drawn with the GPU, and what is measured for speed is measured on the desktop.**
    Without WebKit's DMA-BUF renderer every frame is the whole window painted by the processor:
    on Henri's laptop (i5-6200U, 2160×1440 at twice the size) a note on a ground scrolled at 40 to
    65 ms a frame, the sidebar's sheets at 70, a whiteboard moved at 50 — with it all at 17. The
    rig's nested compositor cannot say this (rule 61): its figures are the processor's, and the
    perf cases (`scrollperf`, `boardperf`, `blockperf`, `sbscroll`) are run once on the desktop
    too, on a hidden workspace (an output of its own) with the state of a rig, before a change to
    speed is called done. Rules 62–65, 69 and 75 hold all the same: whoever turns the renderer off
    (`WEBKIT_DISABLE_DMABUF_RENDERER=1`) gets the processor's frames back.
80. **What is replaced is not in the middle of a glide.** An opacity or transform that glides on a
    container whose content is then put in anew (a dim while the next view is built) is cut off a
    few frames in; with the GPU renderer WebKit kept the cut layer's old picture on the screen, under
    what came (the tiles of All Notes, dimmed, behind an empty Whiteboards). Such a state is set at
    once, or the glide is let run to its end before the content changes. A probe sees no fault
    here — the page is right; `explorer.test.mjs` asks that `.ov-body` has no animation while it
    changes.
77. **What a pointer drives is done once a frame, at its last place.** A mouse moves several times
    a frame; work that measures the page (blocks under a rectangle, where a dragged block would
    go, the copy that goes with the pointer moved and measured) done at every move is done four
    times for one picture — a block's drag took 40 ms a frame. A move notes where the pointer is
    and asks for a frame; the frame does the work; a let-go before the frame came does it then,
    from where it was let go. And in the frame: measured first, written after — the rectangle
    drawn before the blocks were measured laid the page out at each measuring. What grows or
    moves over the text while a pointer pulls (the rectangle, the fields of selected blocks, a
    board's dots) is a layer of its own (`will-change: transform`), or each step paints the text
    under it anew. `rig.sh blockperf`, `boardperf`.
98. **What is moved as a picture to save drawing holds more than the window, and is drawn anew before it runs out** (#35,
    Henri: „whiteboards und notebook usw rendern viel zu langsam ihre inhalte“). A board under the hand moves its ink as
    a picture and drew it anew only once the hand rested: a part moved into sight stayed empty, and a zoom blurred, until
    then — on every machine, the fast ones too. The ink's picture reaches past the window by a quarter of it on each side,
    and is drawn anew while the hand goes on, once less than half of that is left beyond the window or it is shown more
    than 8 % from its own size — at most once in three times as long as a drawing takes (board.js: `inkNow`, `slide`).
    `rig.sh boardperf` asks of every frame of a move and a zoom how much of the window has no ink and how far it is sized.
104. **What a choice costs grows with what is chosen, not with every sample of the hand** (#43, Henri: „wenn man viel text
    auswählt z.B. eine halbe seite handschrift im notebook laggt dies extremst“). The lasso around half a page of
    handwriting (600 strokes) worked out what it held at every sample of the pen — WebKitGTK bundles none, four a frame —,
    drew the whole ink anew each time, and made the mark of every chosen stroke anew whenever one more joined: 58,000
    outlines for one loop, 1.5 s of hand took 4.5 s. Moving the choice made every stroke's outline anew at every step. A
    box, a loop and a move are worked out once a frame (rule 77; at the window's edge in the same frame, `sel.run()`); a
    choice changes the frame and the marks, never the ink; a mark is kept as long as its stroke is as it was, and a stroke
    moved keeps its outline, shifted (`moving` in board/select.js). Faint is one group of marks, not each one by itself.
    Check: `web/test/board-pick.test.mjs` (counts what is worked out and drawn per frame).
105. **A picture in a PDF is taken no larger than a page is drawn** (#44, Henri: „gerade gab es einen absturz. ich glaube im
    zusammenhang mit einer laggy pdf in mdview“). pdf.js makes a picture smaller only past what the browser's canvas can
    hold — in WebKit more than a scan at 1200 dpi, 157 million pixels a page, 630 MB as the browser holds it, in the GPU's
    memory: four such pages held 13 GB and the out-of-memory killer took the session down. `canvasMaxAreaInBytes` (16
    million pixels, pdfview.js) sets the size; the vendored worker (vendor/README.md says where it is changed) decodes a
    picture at that size at once, and one of a bit a pixel — a scan — is made smaller in the script before the browser
    decodes any of it: decoded at its own size first, four at once, it was 2.5 GB for a moment. Measured on the desktop
    (the rig draws without the GPU), memory of the whole system while a scan was scrolled and zoomed: 6.5 GB in eight
    seconds before, at most 0.9 GB after, as much as a PDF without pictures. Check: `rig.sh pdfscan` (no picture made for
    the pages larger than 17 million pixels, the page drawn).
106. **A canvas a PDF's page is drawn in is the processor's, not the GPU's** (#45, Henri: „bei jedem scrollen verschwindet
    alles (weiß) und man sieht nichts mehr … was kommt auch nicht wieder teilweise manchmal“). With WebKit's GPU renderer a
    PDF scrolled to its end and back left the window white for more than a second, its pages drawn and in sight — on
    `main` and with a PDF of no pictures alike; without the GPU renderer, or with the canvases the processor's, not. The
    canvases of the pages, the panel's small pages and a PDF's region in a note are made with `willReadFrequently`
    (`paper` in pdfview.js). It happened where the scroll ran into the PDF's end (`overscroll-behavior` there stopped the
    scroll itself). Such a canvas is painted anew whenever its size changes: a pinch that laid the pages out at every step
    was then more than a frame a step (Henri: „das zoomen fühlt sich nicht flüssig an“) — while the size is pulled the pages
    are stretched as a whole by a transform around the place the hand holds (`stretch`), and laid out and drawn at their
    size when it rests, that place kept. Seen only on the desktop, filmed (a touchpad's scroll sent to the window, a
    screenshot every 100 ms: how much of the window has ink) and the pinch's frames counted; in the rig, which draws without
    the GPU, the checks are whose the canvases are and that a pull stretches: `rig.sh pdfscroll`.
84. **What a finger or a pointer moves step by step is never set on the root.** A custom property
    on `<html>` that the page inherits (`@property … inherits: true`) has every element's style
    computed anew when it changes: the block swiped by a finger set its offset there at each step,
    17 ms a step in a long note on an M1, more on a slower machine — the swipe lagged (#8). The
    value goes on the smallest element that holds what reads it (the layer of fields), and an
    element of the editor's own, which ProseMirror would draw anew were its style changed, is moved
    by a Web Animation (`el.animate`, `effect.setKeyframes`), which changes nothing of the DOM. A
    class put on the root once at a turn (`blk-swipe-reached`) is no step. `web/test/ipad.test.mjs`
    asks that the swipe's values are not on the root.
78. **What lies out of sight in a long list is not drawn.** The sidebar's sheets are thousands of
    elements (a note's beginning: formulas, code, tables); a sheet has its size of its own, so it
    takes `content-visibility: auto` with that size, and a scroll paints only the sheets in sight
    (70 → 16 ms a frame). Only where the size is fixed: a row whose height comes from what is
    in it would jump when it comes into sight. `rig.sh sbscroll`.
    `content-visibility` clips what the element holds to its box: a ring, a shade or a tab that
    stands outside it is drawn on the element itself, not on a child (the open note's ring showed
    only at the corners — `explorer.test.mjs`, "wears its ring all round").
79. **What must never scroll is `overflow: clip`, not `hidden`.** A box with `overflow: hidden` is still
    scrolled by a focus, `scrollIntoView` or a tap the browser brings into view, as soon as anything in it
    reaches past its edge — the whiteboard's dots' layer does by one step (rule 77): scrolled by that much,
    every place on the board was taken that far from the hand. `#board` is `clip`
    (`web/test/board-touch.test.mjs`).

66. **A key that comes from outside is no real key for WebKit.** `wtype` (a phone's screen mirror)
    sends every key with the hardware code of Escape (`e.code` is "Escape" for Backspace too); the
    letters arrive as text and work, but for Backspace, Delete, the arrows, Home and End WebKit does
    nothing. A key that is not text and that the page must act on cannot rest on the browser's
    default: `viewer/toolbar.js` (`OUTSIDE`) does these after the editor had its say, where `e.code`
    is not `e.key`. A new key of that kind — a probe with real keys (`rig.sh backspace`) says whether
    it is one.
69. **The note on screen may be renamed while it is written** (a new note named after its title,
    a rename from the sidebar): a save the page sent before it was told is under the old name.
    The host takes it as the note's (`renamed_from`, `messages.rs`: "save") — never drops it as a
    late save of another note, and never writes it as a new file under the old name. A note is
    named for the user only from what was saved; an old note's title is never its name
    (`settle_fresh`: only a note made by New Note, until it is left). And the watcher's news of
    the file under its new name (or of one just made) is the host's own (`own_write`): read anew,
    the page would take what is being typed as saved. `rig.sh newnote`.
70. **Nothing goes to the other side that is not on the disk here** (`sync::durable`, before
    every push): a crash after a push otherwise takes back here what is there already, and the
    next change is a conflict that holds back every later push. **A sync that is stuck says so
    wherever something waits on it** — the share window names the conflict (`sync::stuck`), never
    only "once this is sent". `held_back_by_a_conflict_the_window_says_where`, `share.test.mjs`.

93. **A message a handler file answers is routed to it in `on_message`** (#29, Henri: „im chat: hinzufügen von externen
    datei klappt nicht“). Since the shell was split into files (2026-10-11), `on_message` (shell/messages.rs) hands a
    message to project.rs or claude.rs only by its name in a list; "ai-picked" — the files chosen in the system's window,
    which the shell sends itself — had an arm in claude.rs and no place in the list, so what was chosen never reached the
    chat. A new arm in a handler goes into the list in the same change; messages.rs's test
    (`every_message_of_claude_rs_is_routed_to_it`) holds it for claude.rs.

108. **A picture fills its frame by itself, never as a grid's item of `height: 100%`** (#54, Henri: „vorschau verbuggt“). All
    Notes' tile of a whiteboard was its picture in a frame that is a grid (`place-items: center`, for the sign of a file
    without one); a height of 100% in a row with none of its own was laid out by WebKit as the picture's own height, so on
    Velum Refined's broader sheets the page stood lower by what the sheet is broader, cut off at its foot — on the taller
    sheets of the other looks it hardly showed. `.ov-pic img` is `position: absolute; inset: 0`. Check: `rig.sh ovlook`
    (a whiteboard's picture lies where its frame is, in Refined's look too; a notebook is put among the notes where the
    folder has none).

118. **What marks many places in a copy marks them with elements, not with highlights** (#58, Henri: „laggt extrem bei tippen
    jeder buchstabe kommt mit sekunden langer verzögerung“). Search marked the words in the note at its right as find does, with
    the CSS Custom Highlight API: a letter typed alone was two thousand ranges, and WebKit took 2.3 s to paint each frame — the
    letters came seconds late; a longer note stopped the window. Where the text is a copy of its own (Search's look inside),
    the words get a `<mark>` each (viewer/search.js: `markPeek`), and no more than 400. A highlight stays for the note itself,
    whose text may not be changed, and with few ranges. Check: `dev/rig.sh search` (a letter at a time over a note full of it:
    no frame longer than 600 ms), `dev/tests/search.test.mjs`.

### The page (`viewer.js`, `viewer/*.js`) and the hosts

81. **What the share server does not find, it may forget for a while — never an id it handed
    out for a share on its way, and never a share written down after the list it reads was
    asked for.** The share window shows the link at once and the commit follows: a link opened
    in between must work once GitHub has it, told or not (`handedOut` in `web/lib/share.ts`),
    and a look through every repository that began before the commit does not take the share
    away again (`notedAt`, `syncRepo`). The server's caches are kept in tests only where a test
    says so: `share-soon.test.mjs` runs the server with them as it has them live.

19. **Desktop is `window.__TAURI_INTERNALS__`**, not the absence of something the web host sets
    later. What needs the `claude` command, a folder on disk, or a system dialog is desktop only
    and must not show in the web app.
20. **jsdom has no `matchMedia`, no layout, no clipboard** — guard such calls, and run
    `cd dev && npm test` after touching `viewer.js`, `viewer/*` or `active/*`.
21. **`web/test/contract.test.mjs` reads `window.MdView = { … }` up to the first `};`** — no
    function body with `};` inside that literal.
22. **Nothing but editor fixtures in `dev/tests/fixtures/`**: the typing test walks every file
    there with seeded random edits; one more file changes every edit of the run.
23. **A click made up by a key or a test has no target** — handlers that look at `event.target`
    check that it is an element.
49. **A settings row is there where the host does what it sets**: what only the desktop has (a
    window of the application, a folder on a disk) is in the web host's
    `hide` (`settings-info` in `web/public/host/host.js`), and a value the host was not told is a
    row not shown — never a nought or a placeholder in its place. A new row: decide it for both.
132. **The settings are opened one way, the page's `openSettings`** (2026-11-27, Henri: "settings öffnet sich auf Mac 2
     mal"): a host may show them in a window of its own (`MdHost.settings`). The editor's own Mod-, opened the page's
     dialog while the page's key opened that window — both at once. No second binding and no `A.prefs.open()` from a menu
     or a key. Check: `SettingsTests.testTheKeyWhileWritingOpensOneWindowOnly`.
133. **A ⌘ key that is the Mac's is left alone by the page** (2026-12-02, Henri: "warum beendet sich mdview nicht wenn ich
    cmd + q drücke"). WebKit gives the page a ⌘ key before the menu bar has it. The page took ⌘Q as its Ctrl+Q, "close": the
    window went, the app stayed for its 15 minutes. Check: `WindowTests.testCmdQInThePageIsTheMenus`, which gives the key to
    the window first, then to the menu bar — `NSApp.sendEvent` in a window that is not the key one goes past the page.
56. **In the browser the page comes first, and a file the repository has is never sent again.**
    What is done to a file — moved, renamed, copied, hidden, deleted — changes the host's own
    tree and is told to the page at once (`noteRenamed`, `setFolder`); the commit follows
    behind, and nothing waits for GitHub (only for a commit in flight that holds *that* file:
    `landed`). A file with a blob in the repository goes into a commit by that blob (`links` in
    `host.js`, `commitLinked` in `web/lib/github.ts`) — never fetched to be sent back, whatever
    its size. What is shown as done and then refused for good is put back and said by name
    (`putBack`); what only waits survives a reload (`moved`, beside the drafts).
55. **A feature of the page is built for both hosts, or its absence in the other is said at
    once.** The page is one, and Henri uses it in both places: what is made for the desktop and
    left `"none"` in `web/host/contract.ts` is, to him, a change that "is not active on the
    website". With a new message: either the web host answers it too (and a web test says so),
    or the commit says that the browser does not have it, and why. What the page offers only
    where the host works with files as files is behind one gate, `FILEWORK` (`viewer/base.js`:
    the desktop, or a host that says `MdHost.filework` before the page is there) — never behind
    `__TAURI_INTERNALS__` alone, which is for what a browser cannot do at all (rule 19).

70. **A default that changes reaches everyone who did not choose; a value kept from the old
    default is let go once.** The shell keeps only what differs from the defaults, the browser
    only what was chosen — but a value that was once a choice stays one. Where Henri says the new
    default is for everyone, the old value is taken out once, under a marker (`library_first` in
    `state.json`, `mdview:library-first` in the browser; `sheets_first` and `lists_all` before it) — never at every
    start, or a choice made after it could not be kept. (A test that wants an old default sets the marker too, or the
    value it set is let go: `web/test/read.test.mjs`; the change itself: `library.test.mjs`, `cargo test`.)

86. **What builds a list anew keeps the keyboard where it was** (#11): All Notes' tiles were made
    again when the folder changed (a paste), the focus went with the old tile to the page, and the
    next Ctrl+C, X, V went nowhere. A rebuild finds the element with the same path and focuses it
    (`refresh` in `overview.js`). `explorer.test.mjs` (#11).

87. **`hidden` hides only where no rule gives the element a `display`** (2026-10-30, All Notes' switch: the Home choice,
    hidden while its setting is off, showed all the same — `.ov-opt { display: grid }` — and the thumb, sized for the
    choices that were meant to show, sat across two of them, in every look). An element hidden by the attribute gets
    `[hidden] { display: none }` beside the rule that sets its display. A test checks what shows (`getClientRects()`), not
    the attribute — and a test that fails is a finding about the page before it is a test to change.
    `explorer.test.mjs` (All Notes › Whiteboards: the choices that show). *No issue: opening one was not allowed from here.*

90. **In a folder window `body::before` is the sidebar's card** (its shadow, moved away and `visibility: hidden` while it is
    shut — sidebar.css). The Velum look drew its band under the tabs there, and it never showed: the note's text and the
    active mode's handles ran up into the tabs (Henri, 2026-10-30). A band, a ground or anything else over the page takes
    `body::after` (free but for the iPad's layout) or an element of its own. `rig.sh orail` checks the band in a folder
    window. *No issue: opening one was not allowed from here.*

89. **A custom property is read back as it was written** (2026-10-30, Velum Refined as the look to begin with): the Velum look's
    `--sb-w` is a `calc()` of other properties, `getComputedStyle().getPropertyValue("--sb-w")` gives that text, and
    `parseFloat` made 0 of it — the halves beside the source took the whole window as though no sidebar were pinned
    (`write.test.mjs`, the source beside its reading). A length the script needs is measured from an element sized by it
    (drawer.js: the ruler, its width kept by a ResizeObserver, so a click lays out once), never parsed from the property.

92. **A mark between words of a row aligned on baselines is set on those words' line, not in the row's middle** (#20,
    Henri in the browser: All Notes' way back, `dct › risc-v › cv32e40p`, its chevrons riding high). The Velum look made
    the names of the way back smaller than the title and kept the row on its baseline; the chevron, an icon without a
    baseline, stayed `align-self: center` — the middle of the title's taller line, above the small names. An icon among
    text of another size gets a line of that text's size (an empty letter gives it the baseline) and sits in its middle
    (look.css, `.ov-sep`). `explorer.test.mjs` (#20) measures the chevron against the name's letters.

94. **What hides under All Notes does not hide over a whiteboard opened from it** (#31, Henri: „das KI chatfenster öffnet
    im notebook nicht“). A notebook opened from a folder's window, no note in it, lies over All Notes; the rule that keeps the
    chat out of All Notes (`body[data-overview] #ai-chat { display: none }`, narrow.css) hid it there too — it was open,
    and not to be seen. A rule for All Notes leaves out `:has(#board[data-open])`. `rig.sh board-ai` opens the notebook from
    the folder's window and wants the chat seen (its size), not only open.

95. **A mode kept from a note does not hold where there is no note** (#34, Henri: „das chat funktioniert nicht. man kann
    keine nachrichten verschicken“ — over a notebook). The chat's Edit mode is kept (`mdview:ai-edit`); over a notebook, opened
    from the folder's window, there is no note to change, so the chat refused — its toast under the board, the text left
    in the field, nothing sent. Over a whiteboard the chat draws whatever the mode (ai.js: `say`). A refusal is said where
    it is seen, and leaves nothing as though it went. `rig.sh board-ai` asks with the chat in Edit mode.
111. **A file is named for what it is, not for the ending it shares** (#48, Henri: „Notizbücher werden in der all notes
    ansicht als Whiteboard angezeigt“). A notebook is a whiteboard's file (`*.board.svg`) whose head has paper; All
    Notes went by the ending alone and called it Whiteboard, with the board's sign. What tells two kinds apart that share
    an ending is read where the list is made — the file's head (`scan.rs: is_notebook`; in the browser the first 4 KB
    of each board, once a blob: `host.js: booksNow`) — and every place that names or signs a file asks for it
    (`n.book`), not for the ending. `cargo test` (`a_folder_lists_everything…`), `web/test/notebook.test.mjs`.
112. **A picture that cannot be shown leaves its place to the file's sign** (#49, Henri: „teilweise wird bei der vorschau
    ein fragezeichen angezeigt“). All Notes faded every tile's picture in on `load` and on `error` alike: one that
    failed showed the web view's broken picture, a "?" (Safari draws one, WebKitGTK an icon). Not reproduced with
    Henri's own boards on the desktop (all drew); in the browser a board's file that GitHub does not have yet, or one
    that cannot be read, fails so. An `<img>` that stands for a file — a tile, a sheet in the sidebar — has an `error`
    handler that puts the sign there instead. `web/test/notebook.test.mjs` (a board's file that is no picture).
113. **What a view asks the application for is asked on every way into it** (#55, Henri: „wenn man auf whiteboards
    klickt in der sitenliste lädt es ewig“). All Notes asked for the whiteboards in `open()` and when its own choice
    was clicked; the sidebar's Whiteboards row came in by `showAt()`, which set the choice and drew it — "Looking for
    Whiteboards…", and nothing asked. What a view waits for is asked where the view is set to it, whatever set it, not
    in one of the ways there. `web/test/library.test.mjs` (the Library's rows).
114. **Controls that belong together wrap together** (#56, Henri: „hier ist das ui schlecht angeordnet“). All Notes'
    head, narrower than its wide layout, let the view, the pasteboard and "…" wrap one by one — "…" alone on a line —
    and New stood beside them at half the height of two lines. The view and its two buttons are one group
    (`.ov-acts`, never broken), New stands at the title's right, the choices on a line of their own under it.
    `web/test/library.test.mjs` (the head beside the sidebar at every width, Home among the choices).

122. **What the Mac's bar holds after the sidebar's button stands beside the pinned sidebar, never over its edge.** The
    window's buttons and the bar's first items are together wider than the sidebar; left where the bar puts them, a capsule
    lies half on the card and half beside it (Henri, 2026-11-19: "bug überlappt"). A gap after the sidebar's button reaches
    the card's edge (`MacChrome.sidebar`, `fit`) — measured from where the bar put the gap, and again after the bar laid
    itself out: a width set from the first look is off by what the bar moves afterwards. A new item at the bar's left goes
    after the gap. Check: `ChromeTests.testTheBarsButtonsStandBesideTheSidebar`; a picture: `MDVIEW_SNAP=… ChromeTests/testPictures`.

123. **What fills the window with bars of its own has the window's top to itself on the Mac.** A whiteboard lies over the
    whole window and has its name, its tools and its actions at the top; the system's bar stayed, and its buttons lay on
    the board's capsules, the board's name under the window's three buttons (Henri, 2026-11-19: "bug"). While such a board
    is open (`board-open` with `full`; not a PDF's, which lies under the tabs) the bar is hidden (`MacChrome.update`), and
    the board's name begins after the window's buttons. The same for a dialog that is the whole window (a block's code with what it
    shows, `#dlg[data-canvas]`: the page's `macbar` says `canvas`) — its title lay under the window's buttons, its
    language field under the bar's (the same day). A new thing that fills the window says so the same way. Checks: `ChromeTests.testAWhiteboardHasTheWindowsTop`, `testABlocksDialogHasTheWindowsTop`; a picture:
    `chrome-light-board.png` of `ChromeTests/testPictures`.

126. **In full screen the Mac's bar is a window of its own, with a ground of its own: what runs up behind it out of full
    screen begins under it there.** The system's sidebar card runs up behind the window's buttons, the bar being
    see-through; in full screen the bar lay over the card's top and its round corners (Henri, 2026-11-19: „überlappung
    bug“, the app full screen on the iPad's display). In full screen the card begins under the bar
    (`contentLayoutRect`), the search at its top, and it is laid out again when full screen is entered or left
    (`NativeSidebar.relayout`). And a group row of a source list is drawn the table's whole width, without the rows'
    indent: the folders' heading lay on the card's rim — its text begins where the rows' signs do. Checks:
    `SidebarNativeTests.testInFullScreenTheCardBeginsUnderTheBar`, `testTheFoldersHeadingStandsInLineWithTheRows`.
127. **What lies over the page as the system's goes when the page is covered, with the window's bar.** A whiteboard over
    the whole window has its own bars at the top and the Mac's bar goes meanwhile (`boardFull`, MacChrome); the system's
    sidebar card stayed, over the board, and the button that shuts it was gone with the bar (Henri, 2026-11-20:
    „seitenleiste bleibt offen wenn man whiteboard öffnet und ist nicht wieder schließbar, soll automatisch schließen“).
    The card is out while the board is open and comes back as the page's card stands when it is left (`NativeSidebar.again`
    from board-open). No `gh` on the Mac: not filed as an issue. Check: `SidebarNativeTests.testAWhiteboardTakesTheCardAway`.
    A press "beside" a popup is told by that popup's own attribute, never by a test that also counts another: Go to's
    handler asked `palOpen()`, which is true for Search too, and a click in Search closed it before the row was reached
    (found 2026-12-29). Check: `dev/tests/search.test.mjs` (a press in Search).

### Touch (iPad)

24. **Chromium hands a touch near a small target to that target**: decide by
    `document.elementFromPoint`, not `event.target`.
25. **Under a finger the note is focused only where the finger asked to type** — the keyboard
    comes with the focus and covers half the screen. A tap into the text focuses it by itself;
    the page asks for it (`view.focus({ keyboard: true })`) only for a new line of text put in
    (text, a heading, a list, a quote). Everything else that hands the focus back — a block
    chosen, moved, dropped, a block of another kind put in, a bar's or a menu's action, a dialog
    opened or left, undo — calls `view.focus()`, which under a finger does nothing unless the
    note has the focus already (`core.byFinger()`: what the hand last used — a finger, a mouse,
    the keys —, with no time limit: a drag held for long is still a finger's). A dialog's field
    is not focused as it opens under a finger. A web test goes through each case (`tablet.test.mjs`).
26. **No gliding after two fingers** on the whiteboard; only one finger throws.
27. Verified in Chromium's touch emulation only. Safari on the iPad is checked by Henri.
69. **The iPad's layout is the iPad's alone** (viewer/tablet.js, viewer/tablet.css): every rule of it stands
    under `:root[data-ipad]` inside `@media (min-width: 761px) and (min-height: 600px)` — the desktop, a phone, a
    touch screen that is no iPad and an iPad in Split View look as they did. It lays the page's own parts out
    otherwise (the toolbar, the rail, All Notes) and calls what they do; it adds no second way of doing a thing.
    Chromium's touch emulation has one touch point and its own user agent: a test of the iPad sets five
    (`Emulation.setTouchEmulationEnabled`) and Safari's agent, or the page is no iPad (`web/test/tablet.test.mjs`).
70. **On the iPad a held finger opens no menu** (Henri, 2026-10-20). What a menu offers there is in a bar of tiles
    (viewer/tablet.js), and the bar asks the menu itself for its entries (the file menu, the "/" menu's for blocks) —
    a new entry in the menu is in the bar without a word. A secondary click (a trackpad) still has its menu.
71. **A movement over a movement is one movement**: what stands over a view that zooms away goes with it (a fade as
    long as the zoom, `ease-in-out` — `ease-out` drops at the first frame), what is under it does not come in on its
    own meanwhile, and where the view stood is read when it is touched, before anything else is opened.
73. **A sideways gesture on the note is held from the first move.** Safari on the iPad makes a
    move it is not stopped from at once its own (the note scrolls, the text is selected) and the
    touches after it can no longer be held; Chromium's emulation holds them all the same, so a
    check passing there says nothing of it. What the page takes sideways has `touch-action:
    pan-y` where the finger lands, and the first clearly sideways `touchmove` is prevented while
    the direction is still being decided. A `touchcancel` after the gesture was clearly meant
    still counts.

### Touch on Linux (WebKitGTK)

76. **WebKitGTK is no Safari under a finger, and only a touch screen's touches show what it does** (Henri,
    2026-10-24: the tablet's fingers on the Mac's screen, over mac-cast). It tells of fingers as pointers
    of their own, but says the pointer is a fine one (`pointer: coarse` never holds: what is pressed is
    sized by `<html data-finger>` too, viewer/hand.js), makes up a mouse's pointer events after every tap
    (taken out by hand.js; the click stays), scrolls under a finger with wheels of its own and makes the
    whole window larger under two fingers where the page does not take them. Two fingers on the screen
    are never the host's: a gesture of the window that claims them (`GestureZoom`, host.rs) takes the
    second finger and every move away from the page — only a touchpad's pinch, which has no sequence, is
    claimed. Chromium's touch emulation shows none of this, and made-up DOM events neither: what WebKitGTK
    does is checked in WebKitGTK with a touch screen's touches (`rig.sh gtktouch`, dev/gtktouch); what the
    page does with it, in Chromium under WebKitGTK's name (`web/test/linux-touch.test.mjs`).
    The iPad's bars in the application are said by `<html data-tiles>` (viewer/touch.js: an iPad, or
    the application or WebKitGTK while the hand is a finger in a wide window), never by `data-finger`
    alone: a browser on a touch screen that is no iPad keeps the handle's menu and the held finger's
    (`web/test/ipad.test.mjs`).
    WebKitGTK sends no click after a tap whose pointerdown was prevented: what keeps the note's selection
    that way (the bars, their panels) takes the finger's lift as the click (viewer/touch.js `tapped`) —
    checked in WebKitGTK (`rig.sh gtktouch`, after `rig.sh start`), Chromium shows nothing of it.
    **What the hand is at the moment moves nothing in the window** (Henri, 2026-11-05, on the tablet: "wenn man
    klickt, dann springen die button und das ui komisch rum"). `data-finger` comes with the press itself, before
    the lift that makes the click, and goes with a wheel or a touchpad's press: the look (Velum Refined to the app's,
    the modes in another order) and the rail (top right to bottom right) changed with it, under the finger. What
    only a finger has may come with the hand — the bars, what a held finger does —, what stands in the window is
    chosen once: the look by the settings, the rail's place by the device (`data-ipad`). `rig.sh fingerstill`.
    What a bar's tile does is asked of the selection when it is tapped, not when the bar came: blocks
    are added to a selection without the bar coming again (a swipe on one more). A check of it chooses
    by swipes, not by `MdActive.blocks.select` — that one hands the bar the whole selection at once.

116. **A window laid out for a finger is said by the device, never by the hand** (Henri, 2026-11-09: "mdview noch mehr auf
    touch optimieren im tablet modus"). `<html data-touch>` (viewer/hand.js) holds where `pointer: coarse` does and in
    the application while the desktop is in tablet mode (Velum's settings.json `"tablet"`, read by theme.rs, on `<html>`
    at the start and through `setTheme` when it changes; `MDVIEW_TOUCH=1` for the rig) — and on an iPad, under its own
    layout (69): the rules held there under `pointer: coarse`, and with the iPad left out of `data-touch` it lost them all,
    the note's `pan-y` of 73 with them (#59; `web/test/tablet.test.mjs`). Every rule that sizes for a finger stands under `:where(:root[data-touch])`, not under
    `@media (pointer: coarse)`, which never holds in WebKitGTK (76): `:where` keeps the rules as weak as the media query
    was; what was set on `:root` there is set on `&:root`, or a plain `:root` elsewhere wins over it. JS asks
    `MdHand.touch()`, never `matchMedia("(pointer: coarse)")`. Gestures that begin where the note's own swipe would (the
    sidebar from the left edge, viewer/drawer.js) stop the touch in the capture phase before it reaches the note (73).
    `rig.sh touchmode`.

132. **A movement starts once what it moves is painted** (#72, Henri: opening a note in the tablet layout lagged). The
    first frame after a note is drawn takes long; an animation begun before it came into sight 50 ms along or more — a jump.
    It is made paused and played two frames on (viewer/tablet.js, painted; `web/test/tablet.test.mjs`).
115. **The edit menu under a held finger is the application's own, and only over text that can be edited** (Henri,
    2026-11-09: "the touch edit menu often opens in places where it shouldn't; it should only open in text fields").
    The desktop's edit menu (Velum's henri.keyboard-v3) asked only whether some field had the focus — in mdview the note
    nearly always has it, so a held finger on the sidebar, a tile or the margin opened it too; and the caret WebKit2GTK
    4.1 tells the compositor comes one focus change late, so the desktop cannot ask where the text is. The desktop leaves
    mdview alone (`dev.henri.MdView` in its ownMenu list); mdview opens the menu itself where the finger holds editable
    text — the note's text in the active mode, a field — and nowhere else (viewer/touch.js `textAt`). WebKitGTK makes a
    held finger a mouse's right click where it is (a right button pressed, then `contextmenu`): that press is the
    finger's (`MdHand.heldPress`), or the page takes the hand for a mouse and the menu for a right click's. Its words run
    what the app's own menus run there (active/context.js `clipboard`, `post("pasteclip")`, `A.blocks.selectAll`;
    `editcmd` in a field), so undo and the selection are as after the keys. `rig.sh editmenu` (made-up fingers: on the
    text and a field, its words, what they do, a tap beside it; nothing beside the text, on a code block, in the sidebar,
    in the reading view; a mouse's right click keeps its menu; a picture in each look), `rig.sh gtktouch` (WebKitGTK's
    own long press on a field, a word tapped).

### Releases and installs

28. **The Windows installer is tried before it is released** (`windows-tried` in `build.yml`).
29. **After `bin/mdview-install` the running app is still the old one** until every window is
    closed. Say so; never kill it.
