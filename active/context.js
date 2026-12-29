/* mdview active mode — the context menu, and the commands it shares with the
 * formatting bar: what a selection is (bold, a heading, a list …) and what
 * can be put in at the caret. */
"use strict";
(() => {
  const A = window.MdActive, T = window.MdStrings.t;
  const { Plugin, PluginKey, TextSelection, NodeSelection, Selection } = PM.state;
  const C = PM.commands;
  const N = A.schema.nodes, M = A.schema.marks;
  const { copy, follow } = window.MdView.core;
  const post = (type, data = {}) => window.MdHost?.post(JSON.stringify({ type, ...data }));

  // ------------------------------------------------------------ what the selection is
  function markActive(state, type) {
    const { from, to, empty, $from } = state.selection;
    return empty ? !!type.isInSet(state.storedMarks || $from.marks()) : state.doc.rangeHasMark(from, to, type);
  }
  // the kind of block the selection starts in: "text", "h1"…"h6", "bullet", "ordered", "task", plus quote
  function blockKind(state) {
    const { $from } = state.selection;
    const item = A.edit.itemAt($from), list = A.edit.ancestor($from, (n) => /_list$/.test(n.type.name));
    const q = A.edit.ancestor($from, (n) => n.type === N.blockquote), quote = !!q;
    let kind = $from.parent.type === N.heading ? "h" + $from.parent.attrs.level : "text";
    if (item && list) kind = item.node.attrs.task != null ? "task" : list.node.type === N.ordered_list ? "ordered" : "bullet";
    return { kind, quote, deco: q ? (q.node.attrs.callout ? "callout" : q.node.attrs.deco || "quote") : null, color: q ? q.node.attrs.color : null,
      align: ($from.parent.type === N.paragraph || $from.parent.type === N.heading) && $from.parent.attrs.align || null,
      callout: q && q.node.attrs.callout ? q.node.attrs.callout.toLowerCase() : null, fold: q && q.node.attrs.callout ? q.node.attrs.fold : null, cell: !!A.tableui.cellAt($from), textblock: $from.parent.isTextblock };
  }
  /* A quote around what the caret is in. In a list that is the list as a whole (a quote around one
   * item's text alone would stand inside the item); else the blocks the selection reaches. */
  const wrapQuote = (attrs) => (state, dispatch) => {
    const list = A.edit.ancestor(state.selection.$from, (n) => /_list$/.test(n.type.name));
    if (!list) return C.wrapIn(N.blockquote, attrs)(state, dispatch);
    const range = state.doc.resolve(list.pos).blockRange(state.doc.resolve(list.pos + list.node.nodeSize));
    if (!range || !PM.transform.findWrapping(range, N.blockquote, attrs)) return false;
    if (dispatch) dispatch(state.tr.wrap(range, [{ type: N.blockquote, attrs }]));
    return true;
  };
  // the quote around the caret goes — it alone: all that is in it stays as it is
  const unwrapQuote = (state, dispatch) => {
    const q = A.edit.ancestor(state.selection.$from, (n) => n.type === N.blockquote);
    if (!q) return false;
    const $q = state.doc.resolve(q.pos);
    if (!$q.parent.canReplace($q.index(), $q.index() + 1, q.node.content)) return C.lift(state, dispatch);
    if (dispatch) { // (the caret stays in the text it is in: one step further out)
      const { anchor, head } = state.selection, tr = state.tr.replaceWith(q.pos, q.pos + q.node.nodeSize, q.node.content);
      dispatch(tr.setSelection(PM.state.TextSelection.between(tr.doc.resolve(anchor - 1), tr.doc.resolve(head - 1))));
    }
    return true;
  };
  const toggleQuote = (state, dispatch) => (A.edit.ancestor(state.selection.$from, (n) => n.type === N.blockquote) ? unwrapQuote(state, dispatch) : wrapQuote(null)(state, dispatch));
  /* A decoration around the block: a quote (deco null), a tinted block, a focus bar — in a colour.
   * In a quote already, that quote becomes it. */
  /* Where the text stands in its line — null (left), "center", "right": the paragraphs and headings the selection reaches, or
   * the blocks selected as wholes. */
  const setAlign = (align) => (state, dispatch) => {
    const r = A.blocks.selection(state), from = r ? r.from : state.selection.from, to = r ? r.to : state.selection.to, tr = state.tr;
    let any = false;
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.type !== N.paragraph && node.type !== N.heading) return true;
      any = true;
      if ((node.attrs.align || null) !== (align || null)) tr.setNodeMarkup(pos, null, { ...node.attrs, align: align || null });
      return false;
    });
    if (!any) return false;
    if (dispatch) dispatch(tr.setMeta("step", true).scrollIntoView());
    return true;
  };
  const setDeco = (deco, color = null) => (state, dispatch) => {
    const q = A.edit.ancestor(state.selection.$from, (n) => n.type === N.blockquote);
    if (!q) return wrapQuote({ deco, color: deco ? color : null })(state, dispatch);
    if (dispatch) dispatch(state.tr.setNodeMarkup(q.pos, null, { ...q.node.attrs, deco, color: deco ? color : null, callout: null, title: null, fold: null }));
    return true;
  };
  // a callout around the block (an info, a warning …); a quote or a callout that is there becomes it, its title stays
  const setCallout = (type) => (state, dispatch) => {
    const q = A.edit.ancestor(state.selection.$from, (n) => n.type === N.blockquote);
    if (!q) return wrapQuote({ callout: type })(state, dispatch);
    if (dispatch) dispatch(state.tr.setNodeMarkup(q.pos, null, { ...q.node.attrs, deco: null, color: null, callout: type }));
    return true;
  };
  // the callout around the block folds ("-": folded at first, "+": open) or does not (null)
  const setFold = (fold) => (state, dispatch) => {
    const q = A.edit.ancestor(state.selection.$from, (n) => n.type === N.blockquote && !!n.attrs.callout);
    if (!q) return false;
    if (dispatch) dispatch(state.tr.setNodeMarkup(q.pos, null, { ...q.node.attrs, fold }));
    return true;
  };
  // out of a list first, then the command (a heading does not sit in a list item by choice)
  const E = () => A.edit.commands;
  const PARAGRAPH = {
    text: (s, d) => E().setParagraph(s, d),
    h1: (s, d) => E().setHeading(1)(s, d), h2: (s, d) => E().setHeading(2)(s, d), h3: (s, d) => E().setHeading(3)(s, d),
    h4: (s, d) => E().setHeading(4)(s, d), h5: (s, d) => E().setHeading(5)(s, d), h6: (s, d) => E().setHeading(6)(s, d),
    bullet: (s, d) => E().toggleList(N.bullet_list)(s, d),
    ordered: (s, d) => E().toggleList(N.ordered_list)(s, d),
    task: (s, d) => E().toggleTaskList(s, d),
    quote: toggleQuote,
  };
  const MARKS = { strong: "Mod-b", em: "Mod-i", s: "Shift-Mod-x", code: "Mod-`" };
  const run = (view, command) => { if (!view.hasFocus()) view.focus(); return command(view.state, (tr) => view.dispatch(tr.setMeta("step", true)), view); };
  const toggle = (view, mark) => run(view, A.edit.keys[MARKS[mark]]);

  // the selected text as a formula
  function toMath(view) {
    const { from, to, empty, $from, $to } = view.state.selection;
    if (empty || !$from.sameParent($to) || !$from.parent.isTextblock) return false;
    const text = view.state.doc.textBetween(from, to).trim();
    if (!text) return false;
    const made = A.islands.blocksOf("$" + text + "$", A.view.store)[0];
    let atom = null;
    if (made) made.descendants((n) => { if (n.type === N.iatom && n.attrs.kind === "math") atom = n; });
    if (!atom) return false;
    view.dispatch(view.state.tr.replaceWith(from, to, atom).scrollIntoView().setMeta("step", true));
    view.focus();
    return true;
  }

  // ------------------------------------------------------------ putting something in
  /* A block at the caret: in place of an empty paragraph, else below the block the caret is in.
   * at: a place between two blocks instead (something dropped there). -> its position */
  function putBlock(view, node, caretIn, at = null) {
    const state = view.state, { $from } = state.selection;
    const tr = state.tr;
    let pos;
    const $at = at != null ? state.doc.resolve(at) : null;
    if ($at && $at.parent.type === N.column && A.columns.blank($at.parent)) { // dropped into a column with nothing in it: its empty line makes way
      pos = $at.start();
      tr.replaceWith(pos, $at.end(), node);
    } else if (at != null) {
      pos = at;
      tr.insert(pos, node);
    } else if ($from.parent.type === N.paragraph && !$from.parent.content.size && $from.node(-1).canReplaceWith($from.index(-1), $from.indexAfter(-1), node.type)) {
      pos = $from.before();
      tr.replaceWith(pos, $from.after(), node);
    } else {
      // below the block the caret is in (inside a list item or a quote: there), else below the whole block
      const here = $from.depth > 1 && $from.node(-1).canReplaceWith($from.indexAfter(-1), $from.indexAfter(-1), node.type);
      pos = here ? $from.after() : $from.depth ? $from.after(1) : $from.pos;
      tr.insert(pos, node);
    }
    if (caretIn) tr.setSelection(Selection.near(tr.doc.resolve(pos + 1), 1));
    else if (NodeSelection.isSelectable(node)) tr.setSelection(NodeSelection.create(tr.doc, pos));
    view.dispatch(tr.scrollIntoView().setMeta("step", true));
    // (a line to type in — text, a heading, a list, a quote — is asked for to be typed in: under a finger the keyboard comes;
    // a block of another kind — a formula, code, a table, a picture, a callout — is typed in only once the finger goes into it)
    const typed = caretIn && (/^(paragraph|heading|bullet_list|ordered_list|blockquote)$/.test(node.type.name)) && !(node.type.name === "blockquote" && node.attrs && node.attrs.callout);
    view.focus(typed ? { keyboard: true } : undefined);
    return pos;
  }
  const island = (raw, kind) => A.islands.blocksOf(raw, A.view.store).find((n) => n.type === N.island) || N.island.create({ kind, raw });
  const INSERT = {
    graphic(view) { setTimeout(() => A.graphic.open(view), 0); }, // a figure drawn by Claude (graphic.js)
    // a whiteboard drawn clean by Claude: its picture is the reference, the figure stands under it as its SVG
    boardGraphic(view, pos, node) { const img = view.nodeDOM(pos)?.querySelector?.("img"); if (img) setTimeout(() => A.graphic.open(view, { img, at: pos + node.nodeSize }), 0); },
    svg(view, svg, at) { const max = view.state.doc.content.size; return putBlock(view, island("```svg\n" + String(svg).trim() + "\n```", "code"), false, Math.min(at, max)); },
    code(view, at) { const pos = putBlock(view, island("```\n```", "code"), false, at); setTimeout(() => A.islands.open(view, pos, true), 0); },
    // a page of the note's own: its line here, and the page opened to be named and written
    page(view, at) {
      const id = window.MdView.core.pages.fresh();
      putBlock(view, island(`<!-- page: ${T("page.untitled")} #${id} -->`, "html"), false, at);
      setTimeout(() => window.MdView.core.pages.open(id), 0);
    },
    // a whiteboard: the host makes its file where the note's pictures go, its picture stands here and the board is opened (viewer.js)
    board(view, at) { view.focus(); window.MdView.core.board.make((markup) => putBlock(view, island(markup, "paragraph"), false, at)); },
    math(view, at) { const pos = putBlock(view, island("$$\n\n$$", "math"), false, at); setTimeout(() => A.islands.open(view, pos, true), 0); },
    // (rows, cols: how many of each, the head row counted — as the panel's field of squares says)
    table(view, at, rows = 3, cols = 2) {
      const row = (header) => N.table_row.create(null, Array.from({ length: Math.max(1, cols) }, () => N.table_cell.create({ header })));
      putBlock(view, N.table.create(null, [row(true), ...Array.from({ length: Math.max(1, rows - 1) }, () => row(false))]), true, at);
    },
    // (markup: how its line is written, which is its look — "***" three dots, "___" heavy, "- - -" dotted)
    rule(view, at, markup = null) {
      const pos = putBlock(view, N.horizontal_rule.create(markup ? { markup } : null), false, at);
      const tr = view.state.tr, after = pos + 1;
      if (after >= tr.doc.content.size) tr.insert(after, N.paragraph.create());
      view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(Math.min(after + 1, tr.doc.content.size)), 1)));
    },
    footnote(view) { run(view, A.notes.insert); },
    // a picture, or any file: chosen in the system's own window for files — what is chosen is kept
    // beside the note and stands at the caret (as a file dropped on the note does). No form to fill
    // in first: a picture's address and size are its menu's, afterwards.
    image(view) { view.focus(); post("pickfiles", { kind: "image", path: (window.MdView.core.current || {}).path }); },
    file(view) { view.focus(); post("pickfiles", { kind: "file", path: (window.MdView.core.current || {}).path }); },
  };

  // ------------------------------------------------------------ the menu
  const item = (key, runIt, more) => ({ id: key, label: T(key), run: runIt, ...more }); // (id: its sign, active/menu.js)
  function clipboard(view, what) {
    view.focus();
    if (document.execCommand(what)) return;
    // not allowed by the page: the Markdown by hand
    const sel = view.state.selection;
    copy(A.clip.copyText(view.state, sel.content()));
    if (what === "cut") view.dispatch(view.state.tr.deleteSelection().scrollIntoView());
  }
  function textItems(view, pos) {
    const state = view.state, { empty } = state.selection, b = blockKind(state);
    const link = A.link.linkAt(state, pos);
    const go = (command) => () => run(view, command);
    const para = (kind, key, more) => item(key, go(PARAGRAPH[kind]), { checked: kind === "quote" ? b.quote : b.kind === kind, ...more });
    const items = [
      // Claude asked to work on the block the caret is in, or on the blocks the selection reaches (ai.js)
      ...(window.MdView.core.ai.on() ? [item("ai.transform", () => window.MdView.core.ai.transform(view), { label: T("ai.transform") + "…" }), item("ai.toBoard", () => window.MdView.core.ai.toBoard(view)), null] : []),
      item("menu.cut", () => clipboard(view, "cut"), { key: "Ctrl+X", disabled: empty }),
      item("menu.copy", () => clipboard(view, "copy"), { key: "Ctrl+C", disabled: empty }),
      item("menu.paste", () => { view.focus(); post("pasteclip"); }, { key: "Ctrl+V" }),
      item("menu.pastePlain", () => { view.focus(); post("pastetext"); }, { key: "Ctrl+Shift+V" }),
      item("menu.selectAll", () => A.blocks.selectAll(view)), // (the note's blocks, as wholes)
      item("menu.reload", () => window.MdPage.reload(), { key: "Ctrl+R" }),
      null,
    ];
    if (link) items.push(item("menu.openLink", () => follow(link.mark.attrs.href)));
    // a file block of a file that can be shown in the note itself
    const file = fileBlockAt(state.selection.$from.parent);
    if (file) {
      const size = fileSizeOf(state.selection.$from.parent);
      items.push({ id: "dialog.size", label: T("dialog.size"), items: [["small", "file.small"], ["", "file.medium"], ["large", "file.large"]].map(([v, key]) => item(key, () => setFileSize(view, v), { checked: size === v })) });
    }
    // (a picture's file: "Show as Picture", the way back from "Show as File")
    if (file && EMBEDS.test(file.split(/[?#]/)[0])) items.push(item(PICTURE.test(file.split(/[?#]/)[0]) ? "menu.asPicture" : "menu.embedFile", () => embedFile(view)));
    else if (file && window.MdView.core.codeLang(file) != null) items.push(item("menu.embedCode", () => embedFile(view))); // (a file of text: as the code it is)
    items.push(item(link ? "menu.editLink" : "menu.link", () => { view.focus(); A.link.edit(view); }, { key: "Ctrl+K", disabled: !b.textblock }), null);
    items.push({ id: "menu.format", label: T("menu.format"), disabled: !b.textblock, items: [
      item("menu.bold", () => toggle(view, "strong"), { key: "Ctrl+B", checked: markActive(state, M.strong) }),
      item("menu.italic", () => toggle(view, "em"), { key: "Ctrl+I", checked: markActive(state, M.em) }),
      item("menu.strike", () => toggle(view, "s"), { key: "Ctrl+Shift+X", checked: markActive(state, M.s) }),
      item("menu.code", () => toggle(view, "code"), { key: "Ctrl+`", checked: markActive(state, M.code) }),
      null,
      item("menu.math", () => toMath(view), { disabled: empty }),
    ] });
    if (!b.cell) {
      items.push({ id: "menu.paragraph", label: T("menu.paragraph"), items: [
        para("text", "menu.text"),
        ...[1, 2, 3, 4, 5, 6].map((n) => item("menu.heading", go(PARAGRAPH["h" + n]), { label: T("menu.heading", n), checked: b.kind === "h" + n })),
        null,
        para("bullet", "menu.bullet"), para("ordered", "menu.ordered"), para("task", "menu.task"), para("quote", "menu.quote"),
      ] });
      items.push({ id: "menu.insert", label: T("menu.insert"), items: [
        item("menu.codeBlock", () => INSERT.code(view)), item("menu.formula", () => INSERT.math(view)),
        item("menu.table", () => INSERT.table(view)), item("menu.rule", () => INSERT.rule(view)),
        item("menu.image", () => INSERT.image(view)),
        item("menu.file", () => INSERT.file(view)),
        ...(window.MdView.core.ai.on() ? [item("menu.graphic", () => INSERT.graphic(view))] : []),
        item("menu.board", () => INSERT.board(view)),
        item("menu.footnote", () => INSERT.footnote(view), { key: "Ctrl+Alt+F" }),
      ] });
    } else {
      const cell = A.tableui.cellAt(state.selection.$from);
      items.push(null, { id: "table.row", label: T("table.row"), items: A.tableui.rowItems(view, cell) }, { id: "table.column", label: T("table.column"), items: A.tableui.colItems(view, cell) },
        item("table.wide", () => A.tableui.wide(view, cell), { checked: !!cell.table.attrs.wide }),
        { id: "table.head", label: T("table.head"), items: A.tableui.headItems(view, cell) },
        ...A.tableui.captionItems(view, cell),
        item("table.delete", () => A.tableui.change(view, cell.tablePos, A.tableui.ops.remove()), { danger: true }));
    }
    // in a column: what can be done with the columns (the "/" menu's entries for them)
    if (A.columns.at(state)) {
      const group = A.slash.entries(view).find((e) => e && e.key === "slash.columns");
      if (group) items.push(null, { id: "slash.columns", label: T("slash.columns"), items: group.items.map((e) => e && { id: e.key, icon: e.icon, label: e.label || T(e.key, e.n), run: () => e.act(view), disabled: e.disabled, danger: e.danger }) });
    }
    // (settings the page's way: a host with a settings window of its own shows that one)
    items.push(null, item("menu.docStyle", () => A.panel.style(), { label: T("menu.docStyle") + "…" }), item("prefs.open", () => (window.MdPage?.openSettings ? MdPage.openSettings() : A.prefs.open()), { key: "Ctrl+," }));
    return items;
  }
  /* A link in the text made a block of its own (style: a row, a card): it goes out of the text and
   * stands under the block it stood in — a paragraph that held nothing else is the block itself. In
   * a list or a table: under the whole of it (a link there is a line of text). */
  function linkBlock(view, pos, node, style) {
    const state = view.state, $p = state.doc.resolve(pos), par = $p.parent;
    let d = $p.depth;
    while (d > 1 && !["column", "blockquote"].includes($p.node(d - 1).type.name)) d--;
    const row = island(window.MdView.core.pages.link.mark(node.attrs.raw.slice(2, -2), { style, color: "" }), "linkrow");
    const start = $p.before(d), end = $p.after(d), tr = state.tr;
    let at = start;
    if (d === $p.depth && par.type === N.paragraph && par.childCount === 1) tr.replaceWith(start, end, row);
    else {
      tr.insert(end, row);
      // (the space that stood before it does not stay behind, doubled or at the line's end)
      const off = $p.parentOffset, ch = (a) => (a < 0 || a >= par.content.size ? "" : par.textBetween(a, a + 1, null, "\ufffc"));
      let from = pos, to = pos + node.nodeSize;
      if (ch(off - 1) === " " && (ch(off + 1) === " " || off + 1 >= par.content.size)) from--;
      else if (off === 0 && ch(off + 1) === " ") to++;
      tr.delete(from, to);
      at = end - (to - from);
    }
    view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, at)).scrollIntoView().setMeta("step", true));
    view.focus();
  }
  function nodeItems(view, pos, node) {
    const raw = node.type === N.image ? A.clip.markdownOf(view.state, new PM.model.Slice(PM.model.Fragment.from(node), 0, 0)) : node.attrs.raw;
    const editable = !(node.type === N.island && node.attrs.virtual);
    // a picture, an embedded picture or PDF page: how large it shows, and — a PDF — which part of the page
    const pic = editable ? A.islands.picture(view, pos, node) : null;
    // a page of the note, its line: opened, and how the line looks — a row, a card, a sheet, a preview, a widget, in a colour
    const P = window.MdView.core.pages;
    if (node.type === N.island && node.attrs.kind === "html" && P.isRow(raw)) {
      const look = P.lookOf(raw), set = (to) => () => { A.islands.replace(view, pos, P.withLook(raw, to)); view.focus(); }, whole = P.markdownOf(raw);
      return [
        item("menu.pageOpen", () => A.islands.open(view, pos), { key: "↩" }),
        // its name, changed from where its line stands (inside the page it is typed at the page's head)
        item("menu.pageRename", () => {
          const dom = view.nodeDOM(pos), r = dom && dom.getBoundingClientRect ? dom.getBoundingClientRect() : { left: 100, right: 100, top: 100, bottom: 120 };
          A.dialog.fields({
            rect: r, label: T("menu.pageRename"),
            fields: [{ key: "name", label: T("page.name"), value: P.titleOf(raw) }],
            apply(v) { const next = P.rename(raw, v.name); if (next !== raw) A.islands.replace(view, pos, next); view.focus(); },
            cancel() { view.focus(); },
          });
        }, { label: T("menu.pageRename") + "…" }),
        null,
        { id: "menu.pageStyle", label: T("menu.pageStyle"), items: P.STYLES.map((s) => item("page.style." + s, set({ style: s }), { checked: look.style === s })) },
        { id: "slash.color", label: T("slash.color"), items: [item("slash.colorDefault", set({ color: "" }), { checked: !look.color }), ...window.MdView.core.DECO_COLORS.map((c) => item("color." + c, set({ color: c }), { checked: look.color === c }))] },
        null,
        item("menu.cut", () => { copy(whole); view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize)); view.focus(); }, { key: "Ctrl+X" }),
        item("menu.copyMarkdown", () => { copy(whole); view.focus(); }, { key: "Ctrl+C" }),
        null,
        item("menu.delete", () => { view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize)); view.focus(); }, { danger: true, key: "⌫" }),
      ];
    }
    // a link to a note: in the text, or a block of its own that looks as a page's line does — a row, a card
    const L = P.link, linkStyle = (now, set) => ({ id: "menu.pageStyle", label: T("menu.pageStyle"), items: ["inline", ...L.STYLES].map((s) => item(s === "inline" ? "link.style.inline" : "page.style." + s, () => set(s), { checked: now === s })) });
    if (node.type === N.island && L.isRow(raw)) {
      const inner = L.innerOf(raw), look = L.lookOf(raw), put = (md) => { A.islands.replace(view, pos, md); view.focus(); };
      return [
        item("menu.noteOpen", () => A.islands.open(view, pos), { key: "↩" }),
        // the note it names and what it says, changed from where it stands
        item("menu.edit", () => {
          const dom = view.nodeDOM(pos), r = dom && dom.getBoundingClientRect ? dom.getBoundingClientRect() : { left: 100, right: 100, top: 100, bottom: 120 };
          const [target, ...alias] = inner.split("|");
          A.dialog.fields({
            rect: r, label: T("dialog.wikilink"),
            fields: [{ key: "target", label: T("dialog.note"), value: target }, { key: "alias", label: T("link.text"), value: alias.join("|") }],
            apply(v) { const t = v.target.trim(), next = t ? L.mark(t + (v.alias.trim() ? "|" + v.alias.trim() : ""), look) : ""; if (next !== raw) A.islands.replace(view, pos, next); view.focus(); },
            cancel() { view.focus(); },
          });
        }),
        null,
        linkStyle(look.style, (s) => put(s === "inline" ? `[[${inner}]]` : L.mark(inner, { ...look, style: s }))),
        { id: "slash.color", label: T("slash.color"), items: [item("slash.colorDefault", () => put(L.mark(inner, { ...look, color: "" })), { checked: !look.color }), ...window.MdView.core.DECO_COLORS.map((c) => item("color." + c, () => put(L.mark(inner, { ...look, color: c })), { checked: look.color === c }))] },
        null,
        item("menu.cut", () => { copy(raw); view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize)); view.focus(); }, { key: "Ctrl+X" }),
        item("menu.copyMarkdown", () => { copy(raw); view.focus(); }, { key: "Ctrl+C" }),
        null,
        item("menu.delete", () => { view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize)); view.focus(); }, { danger: true, key: "⌫" }),
      ];
    }
    const wiki = node.type === N.iatom && node.attrs.kind === "wikilink";
    // a diagram or a drawing (a fence of Mermaid or SVG): large, as a picture is by a double click
    const sizes = (now, set) => ({ id: "dialog.size", label: T("dialog.size"), items: [["small", "file.small"], ["", "file.medium"], ["large", "file.large"]].map(([v, key]) => item(key, () => set(v), { checked: now === v })) });
    const cap = editable ? A.islands.caption(view, pos, node) : null; // a picture, a code block, a formula: a caption under it
    const fc = editable ? A.islands.fileCode(view, pos, node) : null; // a file shown as code: put away like a code block, its card as large
    const dom = node.type === N.island ? view.nodeDOM(pos) : null, figure = dom && dom.querySelector ? window.MdView.core.zoomFigureAt(dom.querySelector(".mermaid-block > svg, .svg-block > svg")) : null;
    return [
      ...(window.MdView.core.ai.on() && editable && node.type === N.island && node.attrs.kind !== "frontmatter" ? [item("ai.transform", () => window.MdView.core.ai.transform(view, { from: pos, to: pos + node.nodeSize }), { label: T("ai.transform") + "…" }), null] : []),
      item(node.type === N.island && node.attrs.kind === "frontmatter" ? "menu.propsEdit" : "menu.edit", () => A.islands.open(view, pos), { key: "↩", disabled: !editable }),
      ...(figure ? [item("menu.showLarge", () => window.MdView.core.zoomFigure(figure))] : []),
      // a whiteboard: drawn clean by Claude (the desktop application runs the claude command; a browser has none)
      ...(editable && node.type === N.island && /\.board\.svg/i.test(String(raw)) && window.MdView.core.ai.on() ? [item("menu.boardGraphic", () => INSERT.boardGraphic(view, pos, node))] : []),
      ...(wiki ? [linkStyle("inline", (s) => { if (s !== "inline") linkBlock(view, pos, node, s); })] : []),
      ...(pic ? [null, { id: "dialog.size", label: T("dialog.size"), items: pic.sizes.map(([v, label, key]) => item(key || "dialog.size", () => pic.setSize(v), { label, checked: v === pic.size })) },
        ...(pic.turnBy ? [item("menu.turnLeft", () => pic.turnBy(-90)), item("menu.turnRight", () => pic.turnBy(90))] : []),
        ...(pic.pdf ? [item("dialog.adjust", () => A.islands.adjust(view, pos), { label: T("dialog.adjust") + "…" })] : []),
        ...(pic.target ? [item("menu.openPdf", () => post("wikilink", { target: pic.target, tab: "own" }), { key: "Ctrl+Click" })] : [])] : []),
      ...(cap ? [null, cap.has ? item("menu.caption.remove", cap.remove) : item("menu.caption.add", cap.add)] : []),
      ...(embedded(node) ? [item("menu.asFile", () => asFile(view, pos, node))] : []),
      ...(fc ? [item("menu.hideCode", fc.toggle, { checked: fc.hidden }), ...(fc.hidden ? [sizes(fc.size, fc.setSize)] : [])] : []),
      ...(node.type === N.island && node.attrs.kind === "code" && !A.islands.parseCode(String(node.attrs.raw || "")).indented ? [item("menu.hideCode", () => A.islands.toggleHidden(view, pos), { checked: A.islands.codeIsHidden(node) }),
        ...(A.islands.codeIsHidden(node) ? [sizes(A.islands.codeSize(node), (v) => A.islands.setCodeSize(view, pos, v))] : [])] : []),
      null,
      item("menu.cut", () => { copy(raw); view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize)); view.focus(); }, { key: "Ctrl+X" }),
      item("menu.copyMarkdown", () => { copy(raw); view.focus(); }, { key: "Ctrl+C" }),
      null,
      item("menu.delete", () => { view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize)); view.focus(); }, { danger: true, key: "⌫" }),
    ];
  }

  /* File blocks (viewer.js: a paragraph that is only a link to a file beside the note): marked here
   * too, so they look the same while they are edited. */
  const fileBlockAt = (node) => {
    if (node.type !== N.paragraph || node.childCount !== 1 || !node.firstChild.isText) return null;
    const link = node.firstChild.marks.find((m) => m.type === M.link);
    return link && window.MdView.core.fileHref(link.attrs.href) ? link.attrs.href : null;
  };
  // how large a file block is drawn: "small", "large", or "" (medium) — it stands where the link has its title
  const fileSizeOf = (node) => window.MdView.core.fileSize((node.firstChild.marks.find((m) => m.type === M.link) || { attrs: {} }).attrs.title);
  function setFileSize(view, size) {
    const { $from } = view.state.selection, node = $from.parent;
    if (!fileBlockAt(node)) return;
    const from = $from.start(), to = $from.end(), link = node.firstChild.marks.find((m) => m.type === M.link);
    view.dispatch(view.state.tr.removeMark(from, to, M.link).addMark(from, to, M.link.create({ ...link.attrs, title: size || null })).setMeta("step", true));
    view.focus();
  }
  let marked = { doc: null, set: null };
  function fileBlocks(state) {
    if (marked.doc === state.doc) return marked.set;
    const out = [];
    state.doc.descendants((node, pos) => {
      if (node.type === N.paragraph) {
        const href = fileBlockAt(node);
        if (href) { const size = fileSizeOf(node); out.push(PM.view.Decoration.node(pos, pos + node.nodeSize, { class: "file-block" + (size ? " file-" + size : ""), "data-ext": window.MdView.core.fileExt(href) })); }
        return false;
      }
      return !node.isAtom;
    });
    marked = { doc: state.doc, set: out.length ? PM.view.DecorationSet.create(state.doc, out) : null };
    return marked.set;
  }
  // what a file can be shown as in the note itself: a picture, a PDF's page, a player
  const EMBEDS = /\.(png|jpe?g|gif|webp|svg|avif|bmp|pdf|mp3|wav|ogg|m4a|flac|opus|mp4|webm|mov|ogv|mkv)$/i, PICTURE = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;
  const unquoted = (href) => { try { return decodeURIComponent(href); } catch { return href; } };
  // a file block → the file shown in the note
  function embedFile(view) {
    const { $from } = view.state.selection, href = fileBlockAt($from.parent);
    if (!href || $from.depth < 1) return;
    const made = A.clip.blocksOf(view.state, PICTURE.test(href) ? `![](${href})` : `![[${unquoted(href)}]]`);
    if (!made.length) return;
    view.dispatch(view.state.tr.replaceWith($from.before(), $from.after(), made).setMeta("step", true).scrollIntoView());
    view.focus();
  }
  // a picture, or a file shown in the note → a file block that names it
  // the way from the note's folder to a file (both as the application names them)
  const wayTo = (path) => {
    const cur = window.MdView.core.current, from = cur && cur.path ? String(cur.path).split("/").slice(0, -1) : null, to = String(path).split("/");
    if (!from) return null;
    let i = 0;
    while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++;
    return [...from.slice(i).map(() => ".."), ...to.slice(i)].join("/");
  };
  const embedded = (node) => {
    if (node.type === N.image) return fileHrefOf(node.attrs.src);
    if (node.type !== N.island) return null;
    const raw = String(node.attrs.raw || "");
    // a Markdown picture alone in its paragraph (a block of its own here)
    const pic = /^\s*!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)\s*$/.exec(raw);
    if (pic) return fileHrefOf(pic[1]);
    const m = /^!\[\[([^\]|#\n]+)(?:[#|][^\]\n]*)?\]\]\s*$/.exec(raw);
    if (!m || !(EMBEDS.test(m[1]) || window.MdView.core.codeLang(m[1]) != null)) return null;
    // (a name alone may lie anywhere in the folder — a vault finds it: the file's link is the way there from the note,
    // or it would name a file that is not beside the note, and the picture made of it again would be none)
    const links = (A.view.store && A.view.store.env.links) || {}, info = links[m[1].trim()], way = info && info.path ? wayTo(info.path) : null;
    return (way || m[1]).split("/").map(encodeURIComponent).join("/");
  };
  const fileHrefOf = (src) => (src && window.MdView.core.fileHref(src) ? src : null);
  function asFile(view, pos, node) {
    const href = embedded(node);
    if (!href) return;
    const name = unquoted(href).split("/").pop(), text = view.state.schema.text(name, [M.link.create({ href })]);
    const tr = view.state.tr;
    if (node.isInline) tr.replaceWith(pos, pos + node.nodeSize, text); else tr.replaceWith(pos, pos + node.nodeSize, N.paragraph.create(null, text));
    view.dispatch(tr.setMeta("step", true).scrollIntoView());
    view.focus();
  }

  const plugin = new Plugin({
    key: new PluginKey("context"),
    props: {
      decorations: fileBlocks,
      // the menu key, Shift+F10: the menu at the caret
      handleKeyDown(view, e) {
        if (!(e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) || !view.editable) return false;
        e.preventDefault();
        const sel = view.state.selection, c = view.coordsAtPos(sel.to, -1);
        const node = sel.node && sel.node.isAtom ? sel.node : null;
        A.menu.open({ x: c.left, y: c.bottom + 4, above: c.top - 4, items: node ? nodeItems(view, sel.from, node) : textItems(view, sel.from), closed: () => view.focus() });
        return true;
      },
      handleDOMEvents: {
        contextmenu(view, e) {
          if (!view.editable || e.target.closest?.(".pm") !== view.dom) return false;
          e.preventDefault();
          A.tableui.hide();
          const at = view.posAtCoords({ left: e.clientX, top: e.clientY });
          if (!at) return true;
          // an island, a formula, a picture: the thing itself
          const inside = at.inside >= 0 ? view.state.doc.nodeAt(at.inside) : null;
          const atomDom = e.target.closest?.(".isl, .ia, .im");
          let node = inside && inside.isAtom && !inside.isText && inside.type !== N.hard_break ? inside : null, pos = at.inside;
          if (!node && atomDom && atomDom.closest(".pm") === view.dom) {
            pos = view.posAtDOM(atomDom, 0);
            const $p = view.state.doc.resolve(pos);
            node = [$p.nodeAfter, $p.nodeBefore].find((n) => n && n.isAtom && !n.isText) || null;
            if (node && node === $p.nodeBefore && node !== $p.nodeAfter) pos -= node.nodeSize;
          }
          if (node && (node.type === N.hidden || (node.type === N.island && node.attrs.virtual))) return true;
          let items;
          // on blocks that are selected as wholes: what can be done with them, together
          const blocks = A.blocks.selection(view.state), picked = A.blocks.picked(view.state);
          if (blocks && (picked.length ? picked.some((x) => at.pos >= x.pos && at.pos <= x.pos + x.node.nodeSize) : at.pos >= blocks.from && at.pos <= blocks.to)) {
            A.menu.open({ x: e.clientX, y: e.clientY, items: A.blocks.menuItems(view), closed: () => view.focus() });
            return true;
          }
          if (node) {
            if (NodeSelection.isSelectable(node)) view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
            items = nodeItems(view, pos, node);
          } else {
            const { from, to } = view.state.selection;
            if (at.pos < from || at.pos > to) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos))));
            items = textItems(view, at.pos);
          }
          A.menu.open({ x: e.clientX, y: e.clientY, items, closed: () => view.focus() });
          return true;
        },
      },
    },
  });

  A.context = { plugin, markActive, blockKind, toggle, toMath, run, setAlign, setDeco, setCallout, setFold, putBlock, island, PARAGRAPH, INSERT, textItems, nodeItems, clipboard };
})();
