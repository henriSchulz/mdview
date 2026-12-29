/* mdview active mode — a menu at a point (the app's menu look and behaviour:
 * highlight follows at once, a chosen entry blinks, then acts). An entry may
 * open a second menu beside it, and may have a sign before its name.
 * The menu never takes the focus: the editor keeps it, with its selection as
 * it is, and the keys go to the menu while it is open. */
"use strict";
(() => {
  const A = window.MdActive;
  const { ICON, keys: signs } = window.MdView.core;
  /* Each row's sign (Henri: „überall icons rein“): its own (icon), else the one of its id — the name's key in strings.js,
   * the same entry with the same sign in every menu. Here what only the note's menus hold; the rest is the page's
   * (viewer/base.js: SIGN). A menu draws a column of signs once one row has one, so every row needs its own (BUGS.md 113). */
  let SIGNS = null;
  function signTable() {
    const core = window.MdView.core, UI = core.UI, I = A.slash.icons, size = { small: UI.sizeS, medium: UI.sizeM, large: UI.sizeL };
    return {
      ...Object.fromEntries(core.DECO_COLORS.map((c) => ["color." + c, I.dot(c)])),
      "menu.link": UI.link, "menu.editLink": UI.link, "menu.asPicture": UI.picture, "menu.embedFile": I.image, "menu.embedCode": I.codeBlock,
      "dialog.size": UI.resize, "file.small": size.small, "file.medium": size.medium, "file.large": size.large,
      "size.auto": UI.picture, "size.small": size.small, "size.medium": size.medium, "size.large": size.large, "size.full": UI.sizeFull,
      "menu.format": I.style, "menu.bold": I.format, "menu.italic": I.italic, "menu.strike": I.strike, "menu.code": I.code, "menu.math": I.formula,
      "menu.paragraph": I.text, "menu.text": I.text, "menu.heading": I.heading, "menu.bullet": I.list, "menu.ordered": I.ordered, "menu.task": I.task, "menu.quote": I.quote,
      "menu.insert": UI.plus, "menu.codeBlock": I.codeBlock, "menu.formula": I.formula, "menu.table": I.table, "menu.rule": I.rule, "menu.image": I.image,
      "menu.file": UI.file, "menu.graphic": I.graphic, "menu.board": I.board, "menu.footnote": I.footnote, "slash.columns": I.columns,
      "menu.pageOpen": UI.note, "menu.noteOpen": UI.note, "menu.pageRename": UI.rename, "menu.edit": UI.pencil, "menu.propsEdit": UI.pencil,
      "menu.reload": UI.sync, "menu.docStyle": UI.brush, "menu.pageStyle": I.block, "page.style.row": UI.row, "page.style.card": UI.card, "page.style.sheet": UI.file, "page.style.preview": UI.picture,
      "page.style.widget": UI.widget, "link.style.inline": I.text, "slash.color": I.color, "slash.colorDefault": I.noColor,
      "menu.boardGraphic": I.graphic, "menu.turnLeft": UI.turnLeft, "menu.turnRight": UI.turnRight, "dialog.adjust": UI.crop,
      "menu.caption.add": UI.caption, "menu.caption.remove": UI.caption, "menu.asFile": UI.file, "menu.hideCode": UI.eyeOff, "menu.delete": I.remove,
      // a table's
      "table.row": I.row, "table.column": I.column, "table.wide": I.wide, "table.head": I.color, "table.head.none": I.noColor, "table.head.own": UI.palette,
      "table.caption.edit": UI.caption, "table.delete": I.remove, "table.rowAbove": UI.rowAbove, "table.rowBelow": UI.rowBelow,
      "table.rowUp": I.moveUp, "table.rowDown": I.moveDown, "table.rowDelete": I.remove, "table.colLeft": UI.colLeft, "table.colRight": UI.colRight,
      "table.colMoveLeft": I.left, "table.colMoveRight": I.right, "table.align.left": I.alignL, "table.align.center": I.alignC, "table.align.right": I.alignR,
      "table.colDelete": I.remove,
    };
  }
  const signOf = (item) => item.icon || (SIGNS || (SIGNS = signTable()))[item.id] || window.MdView.core.sign(item.id);
  /* How long the pointer has to rest on something before what belongs to it shows (a block's
   * handle, a table's handles, the grip between columns): the central time for small changes.
   * Moved across the text in passing, the pointer sets nothing off. */
  A.dwell = () => { const v = getComputedStyle(document.documentElement).getPropertyValue("--dur-fast"); return parseFloat(v) * (/ms\s*$/.test(v) ? 1 : 1000) || 160; };
  function panel(id) {
    const el = document.createElement("div");
    el.id = id;
    el.className = "ui-menu surface actmenu";
    el.tabIndex = -1;
    el.setAttribute("role", "menu");
    document.body.appendChild(el);
    return { el, entries: [], hl: -1, bar: [], bhl: -1 };
  }
  const root = panel("actmenu"), sub = panel("actsub");
  let after = null, subOf = -1, subTimer = 0, keys = root; // keys: the panel the arrow keys move in
  let passive = false; // the document still gets the typing (a menu that filters by it, like the "/" menu)
  /* A menu that is searched: what is typed while it is open is the menu's own — shown in a line at
   * its top, and the entries are what is found for it. { find(q) -> items, q, head } */
  let search = null;
  function searchHead() {
    const head = document.createElement("div");
    head.className = "menu-search";
    head.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg><span class="menu-search-q"></span>';
    head.lastChild.dataset.ph = window.MdStrings.t("menu.search");
    return head;
  }
  /* A bar of a few buttons over the entries (the "/" menu's most used: text, two headings, a list, a task, a
   * quote): { label, icon | text, checked, run }. ↑ from the first entry reaches it, ← → move in it, ↓ leaves it. */
  function setBar(i) {
    root.bhl = i;
    root.bar.forEach((b, k) => b.el.classList.toggle("hl", k === i));
  }
  const isOpen = (p = root) => p.el.hasAttribute("data-open");
  const usable = (p, i) => p.entries[i] && !p.entries[i].item.disabled;
  function setHl(p, i) {
    p.hl = i;
    p.entries.forEach((e, k) => e.el.classList.toggle("hl", k === i || (p === root && k === subOf && isOpen(sub))));
  }
  // by the keys: what is highlighted is in sight (a menu longer than its panel)
  const reveal = (p) => { if (p.entries[p.hl]) p.entries[p.hl].el.scrollIntoView({ block: "nearest" }); };
  function step(p, dir, from = p.hl) {
    for (let k = 1; k <= p.entries.length; k++) {
      const i = (from + dir * k + p.entries.length * 2) % p.entries.length;
      if (usable(p, i)) { setHl(p, i); return reveal(p); }
    }
  }
  function fill(p, items, bar = []) {
    p.el.textContent = "";
    p.entries = [];
    p.bar = [];
    p.bhl = -1;
    if (p === root && search) p.el.appendChild(search.head);
    if (p === root && bar.length) {
      const row = document.createElement("div");
      row.className = "menu-bar";
      row.setAttribute("role", "group");
      for (const item of bar) {
        const b = document.createElement("button");
        b.className = "menu-bar-btn" + (item.checked ? " on" : "");
        b.setAttribute("role", "menuitemcheckbox");
        b.setAttribute("aria-checked", String(!!item.checked));
        b.setAttribute("aria-label", item.label);
        b.title = item.label;
        if (item.text) b.innerHTML = "<b></b>", b.firstChild.textContent = item.text; else b.innerHTML = item.icon || "";
        row.appendChild(b);
        p.bar.push({ el: b, item });
      }
      p.el.appendChild(row);
    }
    const icons = items.some((item) => item && signOf(item));
    if (!items.length) { const none = document.createElement("div"); none.className = "menu-empty"; none.textContent = window.MdStrings.t("menu.none"); p.el.appendChild(none); }
    for (const item of items) {
      if (!item) { const rule = document.createElement("div"); rule.className = "menu-rule"; p.el.appendChild(rule); continue; }
      const b = document.createElement("button");
      b.className = "menu-item" + (item.danger ? " danger" : "");
      b.setAttribute("role", item.checked != null ? "menuitemcheckbox" : "menuitem");
      if (item.checked != null) b.setAttribute("aria-checked", String(!!item.checked));
      if (item.items) b.setAttribute("aria-haspopup", "menu");
      b.disabled = !!item.disabled;
      // as a macOS menu: the tick in a column before the label, the shortcut (or the arrow to a menu beside it) behind
      const part = (cls, html) => { const el = document.createElement("span"); el.className = cls; if (html) el.innerHTML = html; return b.appendChild(el); };
      part("menu-check", ICON.check);
      if (icons) part("menu-icon", signOf(item)); // (a column: the names stand in one line)
      part("menu-label").textContent = item.label;
      if (item.key) part("menu-key").textContent = signs(item.key);
      if (item.items) part("menu-more", ICON.chevron);
      p.el.appendChild(b);
      p.entries.push({ el: b, item });
    }
    p.el.classList.toggle("has-checks", items.some((item) => item && item.checked != null));
    setHl(p, -1);
  }
  // above: where its lower edge goes when there is no room below y (so it does not cover what it belongs to)
  function place(p, x, y, origin, above = null) {
    p.el.style.left = p.el.style.top = "0px"; // measured with room: where it stood last may leave it none
    const h = p.el.offsetHeight, up = above != null && y + h > innerHeight - 8 && above - h >= 8;
    p.el.style.setProperty("--origin", up ? origin.replace("top", "bottom") : origin);
    p.el.style.left = Math.max(8, Math.min(x, innerWidth - p.el.offsetWidth - 8)) + "px";
    p.el.style.top = (up ? above - h : Math.max(8, Math.min(y, innerHeight - h - 8))) + "px";
    p.above = up ? above : null;
    p.el.dataset.open = "";
  }
  /* items: { label, key, danger, disabled, checked, run } or { label, items } for a menu beside it,
   * or null for a rule; id: the name's key in strings.js, which gives its sign; icon: a sign of its own. closed: called when the menu goes without a choice.
   * typing: the document keeps the typing, the menu only the keys it is moved by.
   * steady: no taller than a few entries, and as tall as it opens whatever it is filled with later
   * (a menu filtered while one types does not jump under the eyes).
   * find: the menu is searched — find(q) gives the entries for what was typed ("" at first). */
  function open({ x, y, items, bar = [], origin = "top left", closed = null, typing = false, above = null, steady = false, find = null }) {
    // a menu of plain rows, where the host shows menus of its own (the system's, on a Mac: viewer/base.js hostMenu) — this
    // one stays "open" meanwhile, unseen, for those who wait for it to go (the table's handles, the bar)
    if (!bar.length && !find && !typing && !steady) {
      const rowsOf = (list) => list.map((it) => it && { id: it.id || "", label: it.label, key: it.key, on: !it.disabled, check: !!it.checked, danger: !!it.danger,
        svg: signOf(it), ...(it.items ? { sub: rowsOf(it.items) } : {}) });
      const hosted = window.MdPage.hostMenu && window.MdPage.hostMenu(rowsOf(items), x, y);
      if (hosted) {
        close();
        root.el.dataset.hosted = "";
        root.el.dataset.open = "";
        hosted.then((way) => {
          delete root.el.dataset.open;
          delete root.el.dataset.hosted;
          const it = way && (way.length > 1 ? ((items[way[0]] || {}).items || [])[way[1]] : items[way[0]]);
          if (it && !it.disabled && it.run) it.run(); else if (closed) closed();
        });
        return;
      }
    }
    closeSub();
    search = find ? { find, q: "", head: searchHead() } : null;
    if (find) items = find("");
    root.el.classList.toggle("steady", steady);
    root.el.classList.toggle("searched", !!find);
    root.el.style.height = "";
    fill(root, items, bar);
    after = closed;
    passive = typing;
    if (typing) step(root, 1, -1);
    place(root, x, y, origin, above);
    if (steady) root.el.style.height = root.el.offsetHeight + "px";
    root.el.scrollTop = 0;
    keys = root;
  }
  function openSub(i, viaKey) {
    clearTimeout(subTimer);
    if (!isOpen()) return closeSub(); // (its menu is gone, or going)
    if (subOf === i && isOpen(sub)) return;
    const entry = root.entries[i];
    if (!entry || !entry.item.items || entry.item.disabled) return closeSub();
    fill(sub, entry.item.items);
    subOf = i;
    sub.el.style.left = "0px";
    const r = entry.el.getBoundingClientRect(), w = sub.el.offsetWidth;
    const right = r.right + 2 + w <= innerWidth - 8;
    place(sub, right ? r.right + 2 : r.left - 2 - w, r.top - 5, right ? "top left" : "top right");
    setHl(root, i);
    if (viaKey) { step(sub, 1, -1); keys = sub; }
  }
  function closeSub() {
    clearTimeout(subTimer);
    subOf = -1;
    keys = root;
    delete sub.el.dataset.open;
  }
  function close(chosen = false) {
    if (!isOpen()) { closeSub(); return false; }
    closeSub();
    delete root.el.dataset.open;
    const f = after;
    after = null;
    if (!chosen && f) f();
    return true;
  }
  let chosen = false;
  function run(p, i) {
    if (!usable(p, i) || chosen) return;
    const { el: b, item } = p.entries[i];
    if (item.items) return openSub(i, true);
    choose(b, item);
  }
  function choose(b, item) {
    const cs = getComputedStyle(document.documentElement).getPropertyValue("--flash-duration");
    const flash = parseFloat(cs) * (/ms\s*$/.test(cs) ? 1 : 1000) || 70; // blink once, then act — like NSMenu
    b.classList.remove("hl");
    setTimeout(() => b.classList.add("hl"), flash);
    chosen = true; // (one choice per menu: a second click while it blinks does nothing)
    setTimeout(() => { chosen = false; close(true); item.run(); }, flash * 2);
  }
  for (const p of [root, sub]) {
    const at = (e) => p.entries.findIndex((x) => x.el === e.target.closest(".menu-item"));
    p.el.addEventListener("contextmenu", (e) => e.preventDefault());
    p.el.addEventListener("mousedown", (e) => e.preventDefault()); // the focus stays where it is
    p.el.addEventListener("mousemove", (e) => {
      if (!isOpen()) return; // fading out: the pointer may still be over it
      const i = at(e);
      if (i !== p.hl) setHl(p, usable(p, i) ? i : -1);
      if (p === root) { const bi = root.bar.findIndex((x) => x.el === e.target.closest(".menu-bar-btn")); if (bi !== root.bhl) setBar(bi); }
      if (p !== root) return;
      clearTimeout(subTimer);
      if (usable(p, i) && p.entries[i].item.items) subTimer = setTimeout(() => openSub(i, false), 120);
      else if (isOpen(sub)) subTimer = setTimeout(closeSub, 200);
    });
    p.el.addEventListener("mouseleave", (e) => { if (!(p === root && sub.el.contains(e.relatedTarget))) { setHl(p, -1); if (p === root) setBar(-1); } });
    p.el.addEventListener("click", (e) => {
      if (!isOpen()) return;
      const bi = p === root ? root.bar.findIndex((x) => x.el === e.target.closest(".menu-bar-btn")) : -1;
      if (bi >= 0) { if (!chosen) choose(root.bar[bi].el, root.bar[bi].item); } else run(p, at(e));
    });
  }
  // the keys, while a menu is open (before anything else sees them)
  document.addEventListener("keydown", (e) => {
    if (!isOpen()) return;
    const p = keys === sub && isOpen(sub) ? sub : root;
    if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) return;
    // typed on, into the document — but → into the menu beside an entry and ← out of it are the menu's
    const inBar = p === root && root.bhl >= 0;
    const side = (e.key === "ArrowRight" && p === root && usable(p, p.hl) && !!p.entries[p.hl].item.items) || (e.key === "ArrowLeft" && p === sub) || (inBar && /^Arrow(Left|Right)$/.test(e.key));
    if (passive && !side && !/^(Escape|ArrowDown|ArrowUp|Enter|Tab)$/.test(e.key)) return;
    e.stopPropagation();
    e.preventDefault();
    // a menu that is searched: a character is one more of what is looked for
    if (search && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "Backspace" || (e.key.length === 1 && (e.key !== " " || search.q)))) {
      const q = e.key === "Backspace" ? search.q.slice(0, -1) : search.q + e.key;
      if (q === search.q) return;
      search.q = q;
      search.head.lastChild.textContent = q;
      refill(search.find(q.trim().toLowerCase()));
      if (q.trim()) step(root, 1, -1);
      return;
    }
    if (inBar) { // in the bar: ← → between its buttons, ↓ back to the entries, Enter chooses
      const n = root.bar.length;
      if (e.key === "ArrowLeft") setBar(Math.max(0, root.bhl - 1));
      else if (e.key === "ArrowRight") setBar(Math.min(n - 1, root.bhl + 1));
      else if (e.key === "ArrowDown" || e.key === "Home") { setBar(-1); step(root, 1, -1); }
      else if (e.key === "Enter" || e.key === " ") { if (!chosen) choose(root.bar[root.bhl].el, root.bar[root.bhl].item); }
      else if (e.key === "Escape" || e.key === "Tab") close();
      return;
    }
    if (e.key === "ArrowUp" && p === root && root.bar.length) { // up from the first entry: into the bar
      const first = root.entries.findIndex((x, i) => usable(root, i));
      if (root.hl <= first) { setHl(root, -1); setBar(0); return; }
    }
    if (e.key === "Escape") { if (p === sub) { closeSub(); setHl(root, root.hl); } else close(); }
    else if (e.key === "ArrowDown") step(p, 1);
    else if (e.key === "ArrowUp") step(p, -1, p.hl < 0 ? 0 : p.hl);
    else if (e.key === "Home") step(p, 1, -1);
    else if (e.key === "End") step(p, -1, 0);
    else if (e.key === "ArrowRight" && p === root) openSub(p.hl, true);
    else if (e.key === "ArrowLeft" && p === sub) { closeSub(); setHl(root, root.hl); }
    else if (e.key === "Enter" || e.key === " ") run(p, p.hl);
    else if (e.key === "Tab") close();
  }, true);
  /* A menu the document types under: Enter chooses. Where the key itself does not reach the page as
   * Enter (an input method may hand it on as a line break), the line break is the choice — and it
   * never gets into the text while an entry blinks. */
  document.addEventListener("beforeinput", (e) => {
    if (!passive || !/^insert(Paragraph|LineBreak)$/.test(e.inputType) || !(isOpen() || chosen)) return;
    e.preventDefault();
    e.stopPropagation();
    if (!chosen) { const p = keys === sub && isOpen(sub) ? sub : root; run(p, p.hl); }
  }, true);
  window.addEventListener("blur", () => close());
  sub.el.addEventListener("mouseenter", () => { clearTimeout(subTimer); setHl(root, subOf); keys = sub; });
  root.el.addEventListener("mouseenter", () => { keys = root; });
  document.addEventListener("mousedown", (e) => { if ((isOpen() || isOpen(sub)) && !root.el.contains(e.target) && !sub.el.contains(e.target)) close(); }, true);
  // scrolled by the user: the menu goes (the page moving under the caret while one types does not count)
  // (the wheel over the menu itself scrolls the menu — the "/" menu is longer than its panel)
  window.addEventListener("wheel", (e) => { if (!root.el.contains(e.target) && !sub.el.contains(e.target)) close(); }, { passive: true });

  // new entries, the menu where it is (the "/" menu while one types)
  function refill(items, bar = []) {
    if (!isOpen()) return;
    closeSub();
    fill(root, items, bar);
    root.el.scrollTop = 0;
    if (passive) step(root, 1, -1);
    root.el.style.left = Math.max(8, Math.min(parseFloat(root.el.style.left), innerWidth - root.el.offsetWidth - 8)) + "px";
    if (root.above != null) root.el.style.top = root.above - root.el.offsetHeight + "px"; // it stays on the line it stands on
  }
  A.menu = { open, close, refill, signOf, el: root.el, sub: sub.el, get isOpen() { return isOpen(); }, get panel() { return !isOpen() ? null : keys === sub && isOpen(sub) ? "sub" : "root"; } };
})();
