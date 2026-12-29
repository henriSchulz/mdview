/* mdview, the page — Search: every note of the folder, as a whole or by its blocks (Henri, 2026-11-11: "eine globale
 * Suchfunktion, sowohl einzelne Blöcke oder Dokument"; he chose proposal 2 of dev/search-lab.html, Spotlight with a look
 * inside). A panel in the middle of the room beside the sidebar: the field, All · Notes · Blocks (Tab), the results at the
 * left in two lines, at the right the note itself, scrolled to what was found, the words marked. ↑ ↓ go through them without
 * opening anything; Enter (a click) opens the note there, Ctrl+Enter in a new tab, Esc closes. It is Go to in a folder window
 * on the desktop (Ctrl+K, the island's search): the browser and a window of one note keep Go to (viewer/chrome.js).
 *
 * The shell finds the notes that have every word and hands over their text (search.rs: the page may not read files); here
 * each is taken apart into the blocks the reading view draws — a heading, a paragraph, an item of a list, a task, code, a
 * formula, a quote or callout, a table — with the line it begins at, so that a block found is the block shown, and the note
 * opens at it (`^line=`, viewer/render.js: scrollToFragment). */
"use strict";
(() => {
  const P = window.MdPage;
  const { DESKTOP, post, T, esc, ICON, SVG_ICON } = P; // viewer/base.js
  const { md } = P; // viewer/markdown.js
  const { stripFrontmatter, stripComments } = P; // viewer/prep.js
  const { scrollToFragment } = P; // viewer/render.js
  const { matching, matchButtons, matchWatch, matchKey, setMatch, hitsIn } = P; // viewer/chrome.js

  const box = document.createElement("div");
  box.id = "search";
  box.className = "ui-popover surface";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", T("Search"));
  box.innerHTML = `<div class="sr-field">${ICON.search}<input type="text" spellcheck="false" autocomplete="off" placeholder="${esc(T("Search all notes"))}">` + matchButtons() +
    `<div class="sr-seg" role="tablist">${[["all", "All"], ["notes", "Notes"], ["blocks", "Blocks"], ["ai", "AI"]].map(([v, l]) => `<button type="button" role="tab" data-scope="${v}">${esc(T(l))}<i></i></button>`).join("")}</div></div>` +
    `<div class="sr-body"><div class="sr-list" role="listbox"></div><div class="sr-peek"><div class="sr-doc"></div><div class="sr-foot"><span class="sr-where"></span><button type="button" class="sr-go">${esc(T("Open in note"))}</button><span class="sr-keys">↵ ${esc(T("open"))} · ⌃↵ ${esc(T("open in new tab"))} · ⇥ ${esc(T("All, Notes, Blocks, AI"))}</span></div></div></div>`;
  document.body.appendChild(box);
  const input = box.querySelector("input"), list = box.querySelector(".sr-list"), peek = box.querySelector(".sr-doc"), where = box.querySelector(".sr-where");

  const S = { scope: "all", q: "", seq: 0, asked: 0, got: null, items: [], hl: 0, shown: "" };
  const shown = () => box.hasAttribute("data-open");
  // where it is: a folder window on the desktop, and the web app (its host answers "search" too)
  const here = () => (DESKTOP || !!window.MdWeb) && !!P.folder && !P.folder.quick;
  const aiHere = () => !DESKTOP || (window.MdPrefs || {}).aiOn !== false;

  // ---------------------------------------------------------------- what is asked, and the notes' blocks
  // the words asked for, as typed: split at spaces, what stands in "quotes" one word (search.rs: words)
  const wordsOf = (q) => String(q).split('"').flatMap((part, i) => (i % 2 ? [part.trim()] : part.split(/\s+/))).filter(Boolean);
  const count = (hay, words) => words.reduce((a, w) => a + hitsIn(hay, w).length, 0);
  const has = (hay, w) => hitsIn(hay, w).length > 0;
  const hasAll = (hay, words) => words.every((w) => has(hay, w));
  // the places of the words in a text: [from, to], in order
  const places = (text, words) => words.flatMap((w) => hitsIn(text, w).map((i) => [i, i + w.length])).sort((a, b) => a[0] - b[0]);

  // A block's words as they read: the Markdown's marks taken off (a row's two lines)
  function plain(src, kind) {
    let s = src;
    if (kind === "code") s = s.replace(/^\s*(```|~~~).*$/gm, "");
    else if (kind === "math") s = s.replace(/^\s*\$\$\s*$/gm, "");
    else s = s.replace(/^\s{0,3}(#{1,6}\s+|>\s?(\[![^\]]*\][+-]?\s*)?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/gm, "")
      .replace(/^\s*(\|\s*)?:?-{2,}:?(\s*\|\s*:?-{2,}:?)*\s*\|?\s*$/gm, "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, "").replace(/(\*\*|__|~~|==)/g, "").replace(/(^|[^\w*])[*_](?=\S)([^*_]+?)[*_](?!\w)/g, "$1$2").replace(/`/g, "").replace(/\|/g, " ");
    return s.replace(/\s+/g, " ").trim();
  }
  // A note taken apart as the reading view draws it: [{ kind, line, src, text, low, head }] (kept while its text stays)
  const parts = new Map();
  function blocksOf(path, text) {
    const kept = parts.get(path);
    if (kept && kept.text === text) return kept.blocks;
    const fm = stripFrontmatter(text.replace(/\r\n?/g, "\n")), body = stripComments(fm.body), lines = body.split("\n"), blocks = [];
    let toks = [];
    try { toks = md.parse(body, { lineOffset: 0, links: {}, outline: [], depth: 1 }); } catch (e) { toks = []; }
    let head = "";
    const add = (t, kind, done) => {
      if (!t.map) return;
      const src = lines.slice(t.map[0], t.map[1]).join("\n"), words = plain(src, kind);
      if (!words) return;
      blocks.push({ kind, done, src, line: t.map[0] + fm.offset, text: words, hay: kind === "code" ? src : words, head: kind === "heading" ? "" : head });
      if (kind === "heading") head = words;
    };
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.level !== 0 || t.nesting === -1) continue;
      if (t.type === "bullet_list_open" || t.type === "ordered_list_open") {
        // every item of a list is a block of its own (with what is under it)
        const end = t.type.replace("_open", "_close");
        for (i++; i < toks.length && !(toks[i].level === 0 && toks[i].type === end); i++) {
          const x = toks[i];
          if (x.type !== "list_item_open" || x.level !== 1 || !x.map) continue;
          const first = lines[x.map[0]] || "", task = /^\s*([-*+]|\d+[.)])\s+\[([ xX])\]/.exec(first);
          add(x, task ? "task" : "item", task ? task[2] !== " " : undefined);
        }
      } else if (t.type === "heading_open") add(t, "heading");
      else if (t.type === "paragraph_open") add(t, "text");
      else if (t.type === "fence" || t.type === "code_block") add(t, "code");
      else if (t.type === "math_block") add(t, "math");
      else if (t.type === "blockquote_open") add(t, /^\s*>\s*\[!/.test(lines[t.map ? t.map[0] : 0] || "") ? "callout" : "quote");
      else if (t.type === "table_open") add(t, "table");
      else if (t.block && t.map && t.type !== "hr" && t.type !== "front_matter") add(t, "text");
    }
    parts.set(path, { text, blocks });
    return blocks;
  }
  const SIGNS = { note: "note", heading: "title", text: "para", item: "list", task: "todo", code: "source", math: "sigma", quote: "quote", callout: "info", table: "row" };
  const sign = (k) => (k === "spark" ? SVG_ICON.spark : ICON[SIGNS[k] || k] || ICON.note);

  // the folder's notes, as the sidebar has them (a name, where it lies, when it was opened)
  function folderNotes() {
    const out = new Map(), root = P.folder ? P.folder.root + "/" : "";
    const walk = (n) => { if (!n) return; for (const x of n.notes || []) if (!x.pdf) out.set(x.path, { path: x.path, name: String(x.title || x.name || "").replace(/\.(md|markdown|mdown)$/i, ""), dir: x.path.startsWith(root) ? x.path.slice(root.length).replace(/\/?[^/]*$/, "") : "", opened: x.opened || 0, mtime: x.mtime || 0 }); for (const d of n.dirs || []) walk(d); };
    walk(P.folder && (P.folder.all || P.folder.tree));
    return out;
  }
  const nameOf = (path) => path.replace(/^.*\//, "").replace(/\.(md|markdown|mdown)$/i, "");

  // ---------------------------------------------------------------- the words marked
  function mark(text, words) {
    let out = "", at = 0;
    for (const [a, b] of places(text, words)) { if (a < at) continue; out += esc(text.slice(at, a)) + "<mark>" + esc(text.slice(a, b)) + "</mark>"; at = b; }
    return out + esc(text.slice(at));
  }
  // a line cut so that the first word found shows near its beginning
  function snippet(text, words, lead = 24) {
    const found = places(text, words), first = found.length ? found[0][0] : Infinity;
    if (!isFinite(first) || first <= lead) return mark(text.slice(0, 400), words);
    const sp = text.lastIndexOf(" ", first - lead);
    return sp < 0 ? mark(text.slice(0, 400), words) : "…" + mark(text.slice(sp + 1, sp + 400), words);
  }
  // … and in the note at the right: a <mark> round each, in that copy of the note (#58: as a highlight of the CSS Custom Highlight
  // API — find's way — a letter typed alone was thousands of ranges, and WebKit took seconds to paint each frame; elements are
  // painted as text is). No more than MARKS, the first in the note.
  const MARKS = 400;
  function markPeek(words) {
    const found = [];
    const walker = document.createTreeWalker(peek, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest(".katex, style, script, svg, mark") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    let left = MARKS;
    for (let n = walker.nextNode(); n && left > 0; n = walker.nextNode()) {
      const r = places(n.data, words);
      if (!r.length) continue;
      const parts = [];
      let at = 0;
      for (const [a, b] of r) { if (a < at || left <= 0) continue; parts.push(n.data.slice(at, a), [n.data.slice(a, b)]); at = b; left--; }
      parts.push(n.data.slice(at));
      found.push([n, parts]);
    }
    for (const [n, parts] of found) { // (written after the walk: a node replaced under the walker would end it)
      const frag = document.createDocumentFragment();
      for (const p of parts) { if (Array.isArray(p)) { const m = document.createElement("mark"); m.textContent = p[0]; frag.appendChild(m); } else if (p) frag.appendChild(document.createTextNode(p)); }
      n.replaceWith(frag);
    }
  }

  // ---------------------------------------------------------------- the results
  function build() {
    const raw = input.value.trim(), words = wordsOf(raw), notes = folderNotes(), items = [];
    const head = (t) => items.push({ kind: "head", text: t });
    let nNotes = 0, nBlocks = 0;
    if (S.scope === "ai") buildAi(raw, notes, items, head);
    else if (!words.length) {
      head(T("Recent"));
      [...notes.values()].sort((a, b) => b.opened - a.opened || b.mtime - a.mtime).slice(0, 10)
        .forEach((n) => items.push({ kind: "note", path: n.path, name: n.name, top: esc(n.name), sub: esc(n.dir || P.folder.name), line: -1 }));
    } else if (S.got) {
      const found = [], blocks = [];
      for (const n of S.got.notes) {
        const info = notes.get(n.path) || { name: nameOf(n.path), dir: "" };
        const own = info.name.toLowerCase(), titled = (b) => b.kind === "heading" && b.text.toLowerCase() === own; // (the note's name as its first heading: the note, not a block of it)
        const all = blocksOf(n.path, n.text), mine = all.filter((b) => !titled(b) && hasAll(b.hay, words));
        const inName = words.filter((w) => has(info.name, w)).length;
        const any = mine[0] || all.find((b) => words.some((w) => has(b.hay, w)));
        found.push({ kind: "note", path: n.path, name: info.name, line: any ? any.line : -1, text: n.text, top: mark(info.name, words),
          sub: inName || !any ? esc([info.dir, T(count(n.text, words) === 1 ? "1 match" : "{0} matches", count(n.text, words))].filter(Boolean).join(" · ")) : snippet(any.text, words, 12) });
        for (const b of mine) blocks.push({ kind: b.kind, path: n.path, name: info.name, line: b.line, text: n.text, done: b.done, score: count(b.hay, words) + (b.kind === "heading" ? 3 : 0) + (inName ? 1 : 0), mtime: n.mtime,
          top: esc(info.name) + (b.head && b.head.toLowerCase() !== own ? ` <span class="sr-head">› ${esc(b.head)}</span>` : ""), sub: snippet(b.text, words, 16) });
      }
      blocks.sort((a, b) => b.score - a.score || b.mtime - a.mtime || a.line - b.line);
      nNotes = S.got.found; nBlocks = blocks.length;
      if (S.scope !== "blocks" && found.length) { head(T("Notes")); items.push(...found.slice(0, S.scope === "all" ? 5 : found.length)); }
      if (S.scope !== "notes" && blocks.length) { head(T("Blocks")); items.push(...blocks.slice(0, 200)); }
      if (S.scope === "all") {
        head(T("Commands"));
        items.push({ kind: "cmd", icon: "plus", top: esc(T("New Note “{0}”", raw)), run: () => { close(); P.openNewNote(); } });
        if (P.current) items.push({ kind: "cmd", icon: "search", top: esc(T("Find “{0}” in this note", raw)), run: () => { close(); P.openFind(); P.findInput.value = raw; P.runFind(raw, true); } });
        if (aiHere()) items.push({ kind: "cmd", icon: "spark", top: esc(T("Search with AI: “{0}”", raw)), run: () => { setScope("ai"); askAi(); } });
        if (document.body.hasAttribute("data-ai")) items.push({ kind: "cmd", icon: "spark", top: esc(T("Ask the assistant about “{0}”", raw)), run: () => { close(); document.getElementById("ai-bubble")?.click(); } });
      }
    }
    S.items = items;
    const counts = { notes: words.length && S.got ? nNotes : "", blocks: words.length && S.got ? nBlocks : "" };
    for (const b of box.querySelectorAll(".sr-seg button")) { b.setAttribute("aria-selected", String(b.dataset.scope === S.scope)); b.querySelector("i").textContent = S.scope === "ai" ? "" : counts[b.dataset.scope] ?? ""; }
    let html = "";
    items.forEach((it, i) => {
      if (it.kind === "head") { html += it.html || `<div class="sr-h">${esc(it.text)}</div>`; return; }
      if (it.card) { html += cardHtml(it, i); return; }
      const s = it.kind === "cmd" ? sign(it.icon) : sign(it.kind === "task" && it.done ? "todo" : it.kind);
      html += `<div class="sr-row${it.kind === "cmd" ? " cmd" : ""}${it.ask ? " sr-ask" : ""}${it.ask && S.ai && S.ai.state === "asking" ? " busy" : ""}" role="option" data-i="${i}">${s}<b>${it.top}</b>${it.sub != null ? `<small>${it.sub}</small>` : ""}</div>`;
    });
    if (S.scope !== "ai" && words.length && S.got && !items.some((it) => it.kind !== "head" && it.kind !== "cmd")) // (nothing, or only notes where the words stand apart, and Blocks chosen)
      html = `<div class="sr-none">${esc(S.got.notes.length ? T("No single block has all of “{0}”", raw) : T("No note has “{0}”", raw))}</div>` + html;
    list.innerHTML = html;
    if (S.scope === "ai" && needsKey()) keyForm();
    for (const b of box.querySelectorAll(".sr-seg button[data-scope=ai]")) b.hidden = !aiHere();
    box.toggleAttribute("data-ai-scope", S.scope === "ai"); // (no capitals, no whole words there: viewer/chrome.css)
    input.placeholder = T(S.scope === "ai" ? "Ask a question…" : "Search all notes");
    const first = items.findIndex((it) => it.kind !== "head");
    pick(first < 0 ? -1 : first, true);
  }

  // ---------------------------------------------------------------- the AI search (#71; viewer/rank.js)
  /* The folder's notes are all read once (the shell's "search" with all), the blocks that could answer are chosen by their
   * words as the question is typed, and Enter shows them to a model, which names those that answer: nothing is written
   * anew, what is listed is the notes' own blocks. */
  const webKey = () => { try { return localStorage.getItem("mdview:gemini-key") || ""; } catch (e) { return ""; } };
  const needsKey = () => !DESKTOP && !webKey();
  let everything = null, everyAsked = 0;
  const loadAll = () => { if (!everything && !everyAsked) { everyAsked = ++S.seq; post("search", { q: "", id: everyAsked, all: true }); } };
  const noteList = (notes) => (everything || []).map((n) => ({ path: n.path, text: n.text, name: (notes.get(n.path) || { name: nameOf(n.path) }).name, blocks: blocksOf(n.path, n.text) }));
  /* An answer is a card: the block itself, drawn as the note draws it, and faintly the line before and after it in its
   * section. (A heading alone says nothing: what stands under it comes along.) */
  function blockRow(f, n) {
    const b = f.block, under = b.kind === "heading" ? f.note.blocks[f.i + 1] : null;
    const beside = (i) => { const x = f.note.blocks[i]; return x && x.kind !== "heading" && x.head === b.head && b.kind !== "heading" ? x.text.slice(0, 160) : ""; };
    return { kind: b.kind, path: f.note.path, name: f.note.name, line: b.line, text: f.note.text,
      card: { n, head: b.head, src: under ? b.src + "\n\n" + under.src : b.src, before: beside(f.i - 1), after: beside(f.i + 1) } };
  }
  function cardHtml(it, i) {
    const c = it.card, faint = (t) => (t ? `<p class="sr-beside">${esc(t)}</p>` : "");
    return `<div class="sr-row sr-card" role="option" data-i="${i}"><div class="sr-top">${c.n ? `<i>${c.n}</i>` : ""}<b>${esc(it.name)}</b>` +
      (c.head && c.head.toLowerCase() !== it.name.toLowerCase() ? `<span class="sr-head">› ${esc(c.head)}</span>` : "") +
      `<button type="button" class="sr-open">${esc(T("Open in note"))} ↵</button></div>` +
      faint(c.before) + `<div class="sr-block">${P.previewOf(it.path, c.src, { whole: true }).html}</div>` + faint(c.after) + `</div>`;
  }
  /* The model's words, drawn as a block of a note is (code, formulas, tables, callouts, figures) — but it is not the
   * reader's own note: a passage could ask the model for HTML that fetches or leads away. So: nothing that loads, runs or
   * styles the page. (Cleaned in a template, where nothing is fetched.) */
  function answerHtml(path, text) {
    const box = document.createElement("template");
    box.innerHTML = P.previewOf(path, text, { whole: true }).html;
    for (const x of box.content.querySelectorAll("img, picture, source, style, link, meta, base, object, embed, frame, form, button, foreignObject, animate, set, input:not([type=checkbox])")) x.remove();
    for (const x of box.content.querySelectorAll("*")) {
      for (const at of [...x.attributes]) {
        const name = at.name.toLowerCase(), value = at.value.toLowerCase();
        if (/^on|^(src|srcset|href|xlink:href|poster|background|action|formaction)$/.test(name) || /url\((?!\s*['"]?#)|image-set\(/.test(value) || (name === "style" && value.includes("\\"))) x.removeAttribute(at.name);
      }
    }
    return box.innerHTML;
  }
  const hello = (title, text) => `<div class="sr-hello">${SVG_ICON.spark}<b>${esc(title)}</b><span>${esc(text)}</span></div>`;
  function buildAi(raw, notes, items, head) {
    if (needsKey()) return;
    loadAll();
    const a = S.ai && S.ai.q === raw ? S.ai : null;
    if (!raw) return items.push({ kind: "head", html: hello(T("Ask a question about your notes"), T("A short answer, and below it the passages of your notes it comes from.")) });
    if (!everything) return head(T("Reading the notes…"));
    if (a && a.state === "done") {
      if (a.answer) items.push({ kind: "head", html: `<div class="sr-answer"><div class="sr-top">${SVG_ICON.spark}<span>${esc(T("AI"))}</span></div><div class="sr-block">${answerHtml(a.picks[0].note.path, a.answer)}</div></div>` });
      head(a.picks.length ? T("From your notes") : T("No passage answers that"));
      items.push(...a.picks.map((f, k) => blockRow(f, k + 1)));
      return;
    }
    if (a && a.state === "error") head(a.error);
    const busy = a && a.state === "asking";
    items.push({ kind: "cmd", ask: true, icon: "spark", top: esc(busy ? T("Searching…") : T("Ask: ↵")), run: askAi });
    const near = busy && a.found ? a.found.slice(0, 8) : P.rank.rank(noteList(notes), raw, { most: 8 });
    if (near.length) head(T("Closest by their words"));
    items.push(...near.map((f) => blockRow(f, 0)));
  }
  // the model: on the desktop the shell asks (Gemini with a key, else claude); in the browser Gemini, with the reader's key
  const waiting = new Map();
  let askSeq = 0, abort = null;
  function model(prompt) {
    if (DESKTOP) return new Promise((resolve, reject) => { const id = "find:" + ++askSeq; waiting.set(id, { resolve, reject }); post("ai-ask", { id, channel: "find", prompt }); });
    abort = new AbortController();
    return fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent", {
      method: "POST", signal: abort.signal, headers: { "Content-Type": "application/json", "x-goog-api-key": webKey() },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0, maxOutputTokens: 1500, thinkingConfig: { thinkingLevel: "minimal" } } }),
    }).then(async (res) => {
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error("Gemini: " + String((data.error || {}).message || res.status).slice(0, 160));
      return (((data.candidates || [])[0] || {}).content || { parts: [] }).parts.map((p) => p.text || "").join("");
    });
  }
  function answered(id, text, error) {
    const w = waiting.get(id);
    if (!w) return;
    waiting.delete(id);
    if (text == null) w.reject(new Error(error || "no answer")); else w.resolve(text);
  }
  function stopAsking() {
    if (abort) abort.abort();
    if (waiting.size) { waiting.clear(); post("ai-stop", { channel: "find" }); }
    S.ai = null;
  }
  async function askAi() {
    const q = input.value.trim();
    if (!q || needsKey() || !everything || (S.ai && S.ai.q === q && S.ai.state === "asking")) return;
    stopAsking();
    const a = (S.ai = { q, state: "asking" });
    const draw = () => { if (shown() && S.ai === a && S.scope === "ai" && input.value.trim() === q) build(); };
    draw();
    try {
      const notes = noteList(folderNotes());
      const extra = P.rank.wordsIn(await model(P.rank.wordsPrompt(q)));
      if (S.ai !== a) return;
      a.found = P.rank.rank(notes, q, { extra });
      draw();
      Object.assign(a, a.found.length ? P.rank.replyIn(await model(P.rank.pickPrompt(q, a.found)), a.found) : { picks: [], answer: "" });
      a.state = "done";
    } catch (e) { a.state = "error"; a.error = String(e.message || e); }
    draw();
  }
  // the browser without a key: asked for in the panel, kept in this browser and sent to nobody but Google
  function keyForm() {
    list.innerHTML = `<form class="sr-key"><p>${esc(T("The AI search in the browser needs your own Gemini API key. It is kept in this browser only; your question and the passages chosen for it are sent to Google."))}</p>` +
      `<a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a>` +
      `<input type="password" autocomplete="off" placeholder="${esc(T("Gemini API key"))}"><button type="submit">${esc(T("Save"))}</button></form>`;
    const form = list.querySelector("form"), field = form.querySelector("input");
    field.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") close(); });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      try { localStorage.setItem("mdview:gemini-key", field.value.trim()); } catch (x) { /* (not allowed: not kept) */ }
      build(); input.focus({ preventScroll: true });
    });
  }

  // the row chosen, and the note it is in at the right
  let peekTimer = 0;
  function pick(i, fresh = false) {
    S.hl = i;
    for (const r of list.querySelectorAll(".sr-row")) r.classList.toggle("hl", Number(r.dataset.i) === i);
    const row = list.querySelector(".sr-row.hl");
    if (row && !fresh) row.scrollIntoView({ block: "nearest" });
    else if (fresh) list.scrollTop = 0;
    cancelAnimationFrame(peekTimer);
    peekTimer = requestAnimationFrame(() => show(S.items[i]));
  }
  function show(it) {
    if (!it || it.kind === "cmd" || it.kind === "head" || it.card) { peek.innerHTML = ""; where.textContent = ""; S.shown = ""; box.classList.toggle("sr-empty", true); return; }
    box.classList.remove("sr-empty");
    const text = it.text ?? reads.get(it.path);
    if (text == null) { ask(it.path); peek.innerHTML = ""; S.shown = ""; return; }
    const key = [it.path, input.value, matching.exact, matching.word, S.scope === "ai"].join("\n");
    if (S.shown !== key) {
      peek.innerHTML = P.previewOf(it.path, text, { whole: true, lines: true }).html || `<p class="sr-none">${esc(T("Empty"))}</p>`;
      S.shown = key;
      // (a question is no words looked for: marked, its "how" and "the" lit up all over — the block found is outlined)
      if (S.scope !== "ai") markPeek(wordsOf(input.value));
    }
    const rel = it.path.startsWith(P.folder.root + "/") ? it.path.slice(P.folder.root.length + 1) : it.path;
    where.textContent = rel.replace(/\.(md|markdown|mdown)$/i, "").split("/").join(" › ");
    for (const x of peek.querySelectorAll(".sr-at")) x.classList.remove("sr-at");
    let at = null;
    if (it.line >= 0) for (const x of peek.querySelectorAll("[data-line]")) { if (Number(x.dataset.line) <= it.line) at = x; else break; }
    if (at && it.kind !== "note") at.classList.add("sr-at");
    peek.scrollTop = 0;
    if (at) peek.scrollTop = Math.max(0, at.getBoundingClientRect().top - peek.getBoundingClientRect().top - peek.clientHeight * 0.28);
  }
  // a note without a search's text (the recent ones): read by the shell, once (note-read)
  const reads = new Map();
  let readSeq = 0;
  function ask(path) { if (reads.has(path)) return; reads.set(path, null); post("note-read", { path, id: "search:" + ++readSeq + ":" + path }); }
  function read(id, data) {
    const path = String(id).replace(/^search:\d+:/, "");
    reads.set(path, data && typeof data.text === "string" ? data.text : "");
    const it = S.items[S.hl];
    if (shown() && it && it.path === path) show(it);
  }

  // ---------------------------------------------------------------- asking the shell, and what it says
  let askTimer = 0;
  function search() {
    clearTimeout(askTimer);
    const raw = input.value.trim();
    if (S.ai && S.ai.q !== raw) stopAsking();
    if (S.scope === "ai") { askTimer = setTimeout(build, 90); return; }
    if (!wordsOf(raw).length) { S.got = null; build(); return; }
    askTimer = setTimeout(() => { S.asked = ++S.seq; S.askedQ = raw; post("search", { q: raw, id: S.asked, exact: matching.exact, word: matching.word }); }, 90);
  }
  function got(id, data) {
    if (id === everyAsked && everyAsked) {
      everyAsked = 0; everything = data && Array.isArray(data.notes) ? data.notes : [];
      if (shown() && S.scope === "ai") build();
      return;
    }
    if (id !== S.asked || !shown()) return; // (an answer to a question asked before the last one)
    S.got = data && Array.isArray(data.notes) ? data : { notes: [], found: 0 };
    S.got.q = S.askedQ;
    build();
  }

  // ---------------------------------------------------------------- opening, and the keys
  function open(it, tab) {
    if (!it || it.kind === "head") return;
    if (it.kind === "cmd") return it.run();
    close();
    const cur = P.current && (P.current.real || P.current.path);
    const fragment = it.line >= 0 ? "^line=" + it.line : "";
    if (!tab && cur && (cur === it.path || (P.current.path === it.path))) {
      // the note on screen: only the way to the place
      if (it.line < 0) return;
      if (P.inSource()) P.goToLine(it.line); else scrollToFragment(fragment, true);
      return;
    }
    post("note", { path: it.path, tab, fragment });
  }
  function move(d) {
    const n = S.items.length;
    if (!n) return;
    let i = S.hl;
    for (let k = 0; k < n; k++) { i = (i + d + n) % n; if (S.items[i].kind !== "head") break; }
    pick(i);
  }
  function setScope(v) {
    S.scope = v;
    // (what was typed while AI was chosen was not asked of the shell)
    if (v !== "ai" && input.value.trim() && (!S.got || S.got.q !== input.value.trim())) search();
    build(); input.focus({ preventScroll: true });
  }
  const scopes = () => (aiHere() ? ["all", "notes", "blocks", "ai"] : ["all", "notes", "blocks"]);
  input.addEventListener("input", search);
  input.addEventListener("keydown", (e) => {
    e.stopPropagation(); // (the note's keys stay the note's: BUGS.md rule 1)
    if (matchKey(e)) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); move(e.key === "ArrowDown" ? 1 : -1); }
    else if (e.key === "Enter") { e.preventDefault(); open(S.items[S.hl], e.ctrlKey || e.metaKey); }
    else if (e.key === "Tab") { e.preventDefault(); const all = scopes(); setScope(all[(all.indexOf(S.scope) + (e.shiftKey ? all.length - 1 : 1)) % all.length]); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
  });
  matchWatch.push(() => { if (shown()) { S.shown = ""; search(); } });
  box.querySelector(".sr-field").addEventListener("mousedown", (e) => { const b = e.target.closest && e.target.closest("[data-match]"); if (b) { e.preventDefault(); setMatch(b.dataset.match); input.focus({ preventScroll: true }); } });
  box.querySelector(".sr-go").addEventListener("click", (e) => open(S.items[S.hl], e.ctrlKey || e.metaKey));
  box.querySelector(".sr-seg").addEventListener("mousedown", (e) => { const b = e.target.closest && e.target.closest("button"); if (b) { e.preventDefault(); setScope(b.dataset.scope); } });
  // the pointer moved over a row chooses it (not a row that came under a pointer at rest, as the list scrolls)
  list.addEventListener("mousemove", (e) => { if (!e.movementX && !e.movementY) return; const r = e.target.closest && e.target.closest(".sr-row"); if (r && Number(r.dataset.i) !== S.hl) pick(Number(r.dataset.i)); });
  list.addEventListener("mousedown", (e) => { if (!(e.target.closest && e.target.closest(".sr-answer"))) e.preventDefault(); }); // (the field keeps the keys; the answer's text may be chosen and copied)
  list.addEventListener("click", (e) => { const r = e.target.closest && e.target.closest(".sr-row"); if (r) open(S.items[Number(r.dataset.i)], e.ctrlKey || e.metaKey); });
  // the wheel over it is its own (BUGS.md rule 2)
  box.addEventListener("wheel", (e) => {
    const sc = e.target.closest && e.target.closest(".sr-list, .sr-doc");
    if (!sc || sc.scrollHeight <= sc.clientHeight) e.preventDefault();
  }, { passive: false });
  // a press beside it closes it, and does nothing else (as a menu)
  document.addEventListener("mousedown", (e) => {
    if (!shown() || box.contains(e.target) || (e.target.closest && e.target.closest('[data-act="palette"], [data-act="find"], #pal-btn'))) return;
    close(); e.preventDefault(); e.stopPropagation();
  }, true);

  function openSearch() {
    if (P.closeFind) P.closeFind(false);
    box.dataset.open = "";
    input.value = ""; S.got = null; S.scope = "all"; S.shown = ""; reads.clear(); everything = null; everyAsked = 0; S.ai = null;
    build();
    input.focus({ preventScroll: true });
    post("search", { q: "", id: -1 }); // (the shell reads the notes now, not at the first key; its answer is nothing to draw)
  }
  function close() {
    if (!shown()) return false;
    delete box.dataset.open;
    stopAsking();
    clearTimeout(askTimer); cancelAnimationFrame(peekTimer);
    peek.innerHTML = ""; list.innerHTML = ""; S.shown = "";
    return true;
  }

  Object.assign(P, { searchBlocks: blocksOf, searchHere: here, searchShown: shown, openSearch, closeSearch: close, searchGot: got, searchRead: read, searchAnswered: answered });
})();
