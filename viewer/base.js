/* mdview, the page — its ground: the message to the shell (post), the icons, small helpers.
 * The page inside the web view is viewer/*.js in the order the shell loads them (SCRIPTS in
 * src-tauri/src/shell.rs) and viewer.js last, each a closure of its own. What one file uses of
 * another goes over P (window.MdPage): each file's head names what it takes, its foot what it gives.
 * Where what is: docs/MAP.md. */
"use strict";
(() => {
  const P = (window.MdPage = {});
  // the look the settings chose (prefs "look": "app" | "velum"), on <html> before anything is drawn: viewer/look.css
  document.documentElement.dataset.look = (window.MdPrefs || {}).look === "velum" ? "velum" : "app";
  // state of one file that others read (and set, where a setter is given): P.name is the variable itself
  P.live = (o) => { for (const k in o) Object.defineProperty(P, k, { get: o[k][0], set: o[k][1], enumerable: true }); };

  /* The note's size (Settings › Appearance, --doc-zoom) is CSS `zoom` on the note's column (viewer/page.css). An engine that
   * has zoom as the standard says it (Chromium, Firefox) gives the box of what stands inside it in the window's pixels, as an
   * event gives its place; WebKit — the Mac's, an iPad's Safari, WebKitGTK — gives it in the zoomed column's own: at 125 %
   * every box was at 80 % of its place, and whatever the page lays over the note by it stood off — the fields of chosen
   * blocks, the handle, the block a finger's swipe began on (Henri, 2026-11-21, his picture of the Mac on the iPad's
   * screen). Every layer over the note lies in the window, as the standard has it (BUGS.md 130): where the engine gives a
   * zoomed box in its own pixels — measured once, when a zoom first stands —, a box asked for is given in the window's.
   * (WebKit divides the box's place in the document by the zoom and then takes the window's scroll off it: turned back,
   * the scroll is put on again — z × (box + scroll) − scroll. Without it a box stood higher by a quarter of the way the
   * note was scrolled, at 125 %.) */
  {
    const root = document.documentElement, ZOOMED = "#content:not(.pdf), #active, #editor, .twin-doc, .split-doc";
    const get = Element.prototype.getBoundingClientRect, all = Element.prototype.getClientRects;
    const rget = Range.prototype.getBoundingClientRect, rall = Range.prototype.getClientRects;
    let own = null; // (whether the engine gives a zoomed box in the zoomed element's pixels)
    const measure = () => {
      const o = document.createElement("div"), i = o.appendChild(document.createElement("div"));
      o.style.cssText = "position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;zoom:2";
      i.style.cssText = "width:10px;height:10px";
      root.appendChild(o);
      const w = get.call(i).width;
      o.remove();
      return Math.abs(w - 10) < 1; // (20 in the window's pixels)
    };
    const zoomOf = (node) => {
      if (!root.style.getPropertyValue("--doc-zoom")) return 1; // (100 %: nothing to turn — viewer.js sets it only otherwise)
      const el = node && (node.nodeType === 1 ? node : node.parentElement), c = el && el.closest(ZOOMED);
      if (!c) return 1;
      if (own === null) own = measure();
      return own ? parseFloat(getComputedStyle(c).zoom) || 1 : 1;
    };
    // the zoom something of the note stands in (1 elsewhere): what is moved inside it by a length of its own — a transform —
    // moves by that length times the zoom in the window, in every engine (active/blocks.js: a block swiped)
    P.cssZoom = (node) => {
      const el = node && (node.nodeType === 1 ? node : node.parentElement), c = el && el.closest(ZOOMED);
      return c ? parseFloat(getComputedStyle(c).zoom) || 1 : 1;
    };
    const scaled = (r, z) => new DOMRect(r.x * z + (z - 1) * scrollX, r.y * z + (z - 1) * scrollY, r.width * z, r.height * z);
    const list = (rs, z) => { const a = Array.from(rs, (r) => scaled(r, z)); a.item = (i) => a[i] || null; return a; };
    // (only what the engine has: a page that asks whether a range has boxes is told as before)
    if (get) Element.prototype.getBoundingClientRect = function () { const r = get.call(this), z = zoomOf(this); return z === 1 ? r : scaled(r, z); };
    if (all) Element.prototype.getClientRects = function () { const rs = all.call(this), z = zoomOf(this); return z === 1 ? rs : list(rs, z); };
    if (rget) Range.prototype.getBoundingClientRect = function () { const r = rget.call(this), z = zoomOf(this.commonAncestorContainer); return z === 1 ? r : scaled(r, z); };
    if (rall) Range.prototype.getClientRects = function () { const rs = rall.call(this), z = zoomOf(this.commonAncestorContainer); return z === 1 ? rs : list(rs, z); };
  }

  const NONCE = document.currentScript.nonce;
  const DESKTOP = !!window.__TAURI_INTERNALS__; // the desktop application's window (not a browser, whose host is the web app's)
  // the host works with the folder's files as files — copies them, hides them, takes new ones in, keeps a whiteboard as a file of
  // its own: the application, and a host that says so before the page is there (the web app on a repository: web/lib/page.ts)
  const FILEWORK = DESKTOP || !!(window.MdHost && window.MdHost.filework);
  const ASSETS = document.currentScript.src.replace(/\/viewer\/[^/]*$/, ""); // (this file is in viewer/)
  const content = document.getElementById("content");
  const baseEl = document.querySelector("base");
  // Anything that leaves the file or the window hands over unsaved edits first.
  const LEAVING = new Set(["back", "forward", "open", "reload", "close", "print", "external", "note", "newnote", "quicknote", "folder", "rename", "move", "trash", "tab", "link", "wikilink"]); // (a link followed leaves the note too: what was typed a moment ago is in the file first)
  let leaving = false; // a save because the note, the mode or the window is being left (not the timer's)
  const post = (type, data = {}) => {
    if (LEAVING.has(type)) { leaving = true; window.MdBoard?.leave?.(); P.flushSave(); leaving = false; } // (an open whiteboard is the note's: what is drawn goes first)
    window.MdHost?.post(JSON.stringify({ type, ...data }));
  };
  const T = window.MdStrings.t;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const motionMs = (name, fallback) => {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v.endsWith("ms") ? parseFloat(v) : v.endsWith("s") ? parseFloat(v) * 1000 : fallback;
  };

  // a shortcut as macOS writes it in a menu: "Ctrl+Shift+V" -> "⌃⇧V" (modifiers in Apple's order)
  const KEY_SIGN = { Ctrl: "⌃", Alt: "⌥", Shift: "⇧", Del: "⌦", Enter: "↩", Esc: "⎋", Tab: "⇥" };
  function keys(k) {
    if (!k) return "";
    const parts = k.split("+"), last = parts.pop() || "+";
    return ["Ctrl", "Alt", "Shift"].filter((m) => parts.includes(m)).map((m) => KEY_SIGN[m]).join("") + (KEY_SIGN[last] || last);
  }

  // ------------------------------------------------------------ icons
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const SVG_ICON = {
    list: svg('<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    para: svg('<path d="M4 6h16M4 10.5h16M4 15h16M4 19.5h10"/>'), // (a paragraph: Search's rows)
    pencil: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
    source: svg('<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>'),
    book: svg('<path d="M12 6.5C10.5 5 8 4.5 4 4.5v13c4 0 6.5.5 8 2 1.5-1.5 4-2 8-2v-13c-4 0-6.5.5-8 2ZM12 6.5v13"/>'),
    up: svg('<path d="m18 15-6-6-6 6"/>'),
    down: svg('<path d="m6 9 6 6 6-6"/>'),
    x: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
    chevron: svg('<path d="m9 18 6-6-6-6"/>'),
    back: svg('<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>'),
    forward: svg('<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>'),
    sidebar: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>'),
    panel: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M15 4v16"/>'),
    split: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M12 4v16"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    palette: svg('<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.9 0-.5-.2-.9-.5-1.2-.3-.3-.5-.8-.5-1.2 0-1 .8-1.8 1.800-1.800H17a4 4 0 0 0 4-4c0-4.400-4-7.900-9-7.900z"/><path d="M7.500 12h.01M9.500 8h.01M14.500 7.500h.01"/>'),
    title: svg('<path d="M5 7V5h14v2M12 5v14M9 19h6"/>'),
    folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>'),
    info: svg('<circle cx="12" cy="12" r="9.5"/><path d="M12 16v-4.5M12 8h.01"/>'),
    alert: svg('<circle cx="12" cy="12" r="9.5"/><path d="M12 7.5V12M12 16h.01"/>'),
    flame: svg('<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>'),
    check: svg('<path d="M20 6 9 17l-5-5"/>'),
    help: svg('<circle cx="12" cy="12" r="9.5"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>'),
    warn: svg('<path d="m21.7 18-8-14a2 2 0 0 0-3.5 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3Z"/><path d="M12 9v4M12 17h.01"/>'),
    zap: svg('<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>'),
    bug: svg('<rect x="8" y="6" width="8" height="14" rx="4"/><path d="M19 7l-3 2M5 7l3 2M19 13h-3M5 13h3M19 19l-3-2M5 19l3-2M12 20v-9M9.5 3.5 12 6l2.5-2.5"/>'),
    quote: svg('<path d="M10 11H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6c0 2.5-1.5 4-4 5M19 11h-4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6c0 2.5-1.5 4-4 5"/>'),
    clip: svg('<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>'),
    todo: svg('<circle cx="12" cy="12" r="9.5"/><path d="m8.5 12 2.5 2.5 4.5-5"/>'),
    // menus
    note: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'),
    folderPlus: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M12 10.5v5M9.5 13h5"/>'),
    external: svg('<path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4"/>'),
    apps: svg('<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>'),
    reveal: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V11"/><path d="M3 7v10a2 2 0 0 0 2 2h6"/><circle cx="16.5" cy="16" r="3"/><path d="m21 20.5-2.3-2.3"/>'),
    rename: svg('<path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17Z"/><path d="M14.5 7.5l3 3"/>'),
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>'),
    slides: svg('<path d="M2 3h20"/><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"/><path d="m7 21 5-5 5 5"/>'), // (a presentation: PowerPoint, Impress)
    pdf: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5"/><path d="M8.5 17.5c2-1.5 3.6-4.6 3.6-6.6 0-1.2-1.6-1.2-1.6 0 0 2.2 2.6 5 5 5 1.2 0 1.2-1.4 0-1.4-2 0-5 1.2-7 3Z"/>'),
    picture: svg('<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.5"/><path d="m5 17.5 4.5-4 3 2.5 3-3 4 4"/>'),
    file: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5"/>'),
    board: svg('<rect x="3" y="4.5" width="18" height="13" rx="2"/><path d="M7 13c1.6-3.4 3-3.4 4.2-.6s2.6 1.6 4.8-2.6M9 21l1.2-3.5M15 21l-1.2-3.5"/>'),
    sync: svg('<path d="M20 11a8 8 0 0 0-14.3-4.4L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14.3 4.4L20 15.5M20 20v-4.5h-4.5"/>'), // (Sync Now: viewer/tabs.js, viewer/tablet.js)
    notebook: svg('<rect x="5.5" y="3" width="14" height="18" rx="2"/><path d="M3.5 7.5h4M3.5 12h4M3.5 16.5h4M10.5 8h5.5M10.5 11.5h5.5"/>'), // (a notebook of pages: board/paper.js)
    copy: svg('<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>'),
    cut: svg('<circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/><path d="M8.2 15.7 18 4M15.8 15.7 6 4"/>'),
    eyeOff: svg('<path d="M3 3l18 18M10.6 6.2A9.6 9.6 0 0 1 12 6c5.5 0 9 6 9 6a15 15 0 0 1-2.6 3.3M6.3 7.8A15.4 15.4 0 0 0 3 12s3.5 6 9 6a8.8 8.8 0 0 0 3.6-.8M9.9 10a3 3 0 0 0 4.1 4.1"/>'),
    eye: svg('<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6Z"/><circle cx="12" cy="12" r="3"/>'),
    trash: svg('<path d="M4 7h16M10 4h4M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M10 11v6M14 11v6"/>'),
    updown: svg('<path d="m8 9 4-4 4 4M8 15l4 4 4-4"/>'),
    // the settings' groups
    sigma: svg('<path d="M18 6V5H6l6 7-6 7h12v-1"/>'),
    home: svg('<path d="m3.5 10.5 8.5-7 8.5 7"/><path d="M5.5 9v10.5h4.75V14h3.5v5.5h4.75V9"/>'),
    history: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
    share: svg('<path d="M12 15V3.5M8 7l4-4 4 4"/><path d="M7.5 11H6a1.5 1.5 0 0 0-1.5 1.5v6A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-6A1.5 1.5 0 0 0 18 11h-1.5"/>'),
    spark: svg('<path d="M12 3l1.9 5.6a2 2 0 0 0 1.3 1.3L21 12l-5.8 2.1a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.6a2 2 0 0 0-1.3-1.3L3 12l5.8-2.1a2 2 0 0 0 1.3-1.3Z"/>'),
    // the rows of the menus (sign, below)
    pastePlain: svg('<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M8.5 11.5h7M8.5 15.5h4.5"/>'),
    select: svg('<rect x="4" y="4" width="16" height="16" rx="3" stroke-dasharray="3 3.4"/>'),
    link: svg('<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>'),
    zoom: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/>'),
    resize: svg('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>'),
    sizeS: svg('<rect x="8" y="8" width="8" height="8" rx="1.5"/>'),
    sizeM: svg('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
    sizeL: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/>'),
    sizeFull: svg('<path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"/>'),
    turnLeft: svg('<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5"/>'),
    turnRight: svg('<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>'),
    crop: svg('<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>'),
    caption: svg('<rect x="3.5" y="4" width="17" height="11" rx="2"/><path d="M7 19.5h10"/>'),
    duplicate: svg('<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2M14 11v6M11 14h6"/>'),
    front: svg('<rect x="8" y="8" width="8" height="8" rx="2"/><path d="M10 4.5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h.5M14 19.5v.5a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2h-.5"/>'),
    toBack: svg('<rect x="14" y="14" width="8" height="8" rx="2"/><rect x="2" y="2" width="8" height="8" rx="2"/><path d="M7 14v1a2 2 0 0 0 2 2h1M14 7h1a2 2 0 0 1 2 2v1"/>'),
    group: svg('<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><rect x="7" y="7" width="7" height="5" rx="1"/><rect x="10" y="12" width="7" height="5" rx="1"/>'),
    ungroup: svg('<rect x="4" y="4" width="9" height="6" rx="1"/><rect x="11" y="14" width="9" height="6" rx="1"/>'),
    lock: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
    unlock: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.9-.9"/>'),
    brush: svg('<path d="m14.5 9.5 5-5a2 2 0 0 1 2.8 2.8l-5 5M9 12.5a3 3 0 0 0-3 3c0 1.7-1 2.5-3 3.5 3 1.5 7 .5 8.5-1a3 3 0 0 0-2.5-5.5ZM10.5 11l3 3"/>'),
    connect: svg('<circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="5.5" r="2.5"/><path d="m7.3 16.7 9.4-9.4"/>'),
    chat: svg('<path d="M21 12a8.5 8.5 0 0 1-12.4 7.6L3.5 21l1.4-5A8.5 8.5 0 1 1 21 12Z"/>'),
    pageBefore: svg('<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M12 2.5v5M9.5 5h5"/>'),
    pageAfter: svg('<rect x="5" y="3" width="14" height="11" rx="2"/><path d="M12 16.5v5M9.5 19h5"/>'),
    row: svg('<rect x="3" y="8" width="18" height="8" rx="2.5"/><path d="M7 12h6"/>'),
    card: svg('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 14h8M8 17h5"/>'),
    widget: svg('<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M8 9h4M8 15h8"/>'),
    rowAbove: svg('<rect x="3" y="12" width="18" height="8" rx="2"/><path d="M12 2.5v6M9 5.5h6"/>'),
    rowBelow: svg('<rect x="3" y="4" width="18" height="8" rx="2"/><path d="M12 15.5v6M9 18.5h6"/>'),
    colLeft: svg('<rect x="12" y="3" width="8" height="18" rx="2"/><path d="M2.5 12h6M5.5 9v6"/>'),
    colRight: svg('<rect x="4" y="3" width="8" height="18" rx="2"/><path d="M15.5 12h6M18.5 9v6"/>'),
  };
  // The app's own signs — toolbar, sidebar, menus, the tiles — are SF Symbols where the machine has
  // that font (mdview.py says so: body[data-sf]): set as text, they are drawn with the text's
  // hinting and stand sharp on a screen of ordinary resolution, where a 24-unit drawing scaled to
  // 16 px does not. Only code points are written here; without the font the drawings above stay.
  // (The glyph is CSS content, not text: a row's text stays its name.)
  // What stands in the document (callouts) and in the "/" menu keeps the drawings.
  const SF = {
    list: 0x1002f2, search: 0x1002ab, pencil: 0x10020a, source: 0x100246, book: 0x10025a, up: 0x100187, down: 0x100188,
    x: 0x100184, chevron: 0x10018a, sidebar: 0x1003da, panel: 0x1003db, split: 0x1003e0, plus: 0x10017c, title: 0x100151, folder: 0x100215,
    note: 0x10023f, folderPlus: 0x100219, external: 0x100114, apps: 0x1001f7, reveal: 0x1002ab, rename: 0x10016b,
    gear: 0x1008cb, pdf: 0x100245, picture: 0x1003c5, file: 0x100237, trash: 0x100211,
    info: 0x100174, sigma: 0x10016d, spark: 0x1001bf, updown: 0x10018f, home: 0x10039e, history: 0x10042b,
  };
  const ICON = !document.body.hasAttribute("data-sf") ? SVG_ICON
    : Object.fromEntries(Object.entries(SVG_ICON).map(([k, v]) => [k, SF[k] ? `<span class="sf" aria-hidden="true" data-g="${String.fromCodePoint(SF[k])}"></span>` : v]));
  /* Every row of a menu has its sign (Henri: „überall icons rein“; a menu draws a column of signs once one row has one,
   * docs/BUGS.md 113). A row names its sign by the key of its name (strings.js); the same entry has the same sign in
   * every menu. The active mode adds the signs of what only the note's menus hold (active/menu.js). */
  const SIGN = {
    "menu.cut": "cut", "Cut": "cut", "menu.copy": "copy", "Copy": "copy", "menu.copyMarkdown": "copy", "menu.paste": "clip", "Paste": "clip",
    "menu.pastePlain": "pastePlain", "menu.selectAll": "select", "Select All": "select",
    "menu.openLink": "external", "Copy Link": "link", "Copy Image": "picture", "Go to PDF": "pdf", "menu.openPdf": "pdf",
    "Show Large": "zoom", "menu.showLarge": "zoom", "menu.propsHide": "eyeOff", "menu.propsShow": "eye",
    "menu.outlineHide": "eyeOff", "menu.outlineShow": "eye", "prefs.open": "gear",
    "menu.delete": "trash", "ai.transform": "spark", "ai.toBoard": "board",
    // a whiteboard's (board/select.js: context; board.js: pageRows)
    "board.duplicate": "duplicate", "board.front": "front", "board.toBack": "toBack", "board.link": "connect",
    "board.group": "group", "board.ungroup": "ungroup", "board.lock": "lock", "board.unlock": "unlock",
    "board.copyStyle": "brush", "board.pasteStyle": "brush", "board.improve": "spark", "board.claude": "chat",
    "board.delete": "trash", "board.page.before": "pageBefore", "board.page.after": "pageAfter", "board.page.duplicate": "duplicate", "board.page.delete": "trash",
  };
  const sign = (key) => ICON[SIGN[key]] || "";
  // Code in languages the bundle has under another name, or not at all. SystemVerilog is what
  // highlight.js calls verilog (its grammar has SystemVerilog's words). A filelist — the .f file
  // a simulator or a synthesis tool is handed: one source or option a line — is its own.
  if (window.hljs) {
    hljs.registerAliases(["systemverilog", "sysverilog", "svh", "vh"], { languageName: "verilog" });
    hljs.registerLanguage("filelist", (h) => ({
      name: "Filelist",
      aliases: ["f", "flist", "vf", "vc"],
      contains: [
        h.COMMENT("//", "$"), h.COMMENT("#", "$"), h.C_BLOCK_COMMENT_MODE, h.QUOTE_STRING_MODE,
        { className: "variable", begin: /\$\{[^}\n]+\}|\$\([^)\n]+\)|\$[A-Za-z_]\w*/ }, // $VAR, ${VAR}, $(VAR)
        { className: "keyword", begin: /^[ \t]*\+[A-Za-z_][\w-]*\+?/, relevance: 10 },        // +incdir+, +define+, +libext+
        { className: "built_in", begin: /^[ \t]*-{1,2}[A-Za-z][\w-]*/ },                       // -f, -F, -v, -y, -sv, --top
        { className: "number", begin: /=[^\s+]+/ },                                            // what a define is set to
      ],
    }));
  }
  // an address that names a file beside the note (not a note, not a place in this one, not elsewhere)
  const fileHref = (href) => !!href && !/^[a-z][a-z0-9+.-]*:|^#|^\/\//i.test(href) && /\.[A-Za-z0-9]{1,8}(?:[?#].*)?$/.test(href) && !/\.(md|markdown|mdown)(?:[?#].*)?$/i.test(href);
  const fileSize = (title) => (/^(small|large)$/i.test(String(title || "").trim()) ? String(title).trim().toLowerCase() : "");
  const fileExt = (href) => (/\.([A-Za-z0-9]{1,8})(?:[?#].*)?$/.exec(String(href || "")) || [, ""])[1].toUpperCase();
  const PDF_COLORS = { yellow: "#ffd000", red: "#ea5252", green: "#5ec269", blue: "#4a9cf0", purple: "#bb61e5" }; // (as in pdfview.js)
  const DECO_COLORS = ["red", "orange", "yellow", "green", "cyan", "blue", "magenta"]; // (the theme's --c-…)
  const CALLOUT_ALIAS = {
    summary: "abstract", tldr: "abstract", hint: "tip", check: "success", done: "success",
    help: "question", faq: "question", attention: "warning", caution: "danger",
    fail: "failure", missing: "failure", error: "danger", cite: "quote",
  };
  // the callouts' signs as badges (the card style, viewer/blocks.css): a filled disc in the callout's colour, the sign in white,
  // drawn on the badge's own 20-unit grid — so a 20 px badge is drawn at its size, not a 24-unit drawing shrunk to 12 px
  const badge = (inner) => `<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="currentColor"/>${inner}</svg>`;
  const CALLOUT_BADGE = {
    note: badge('<path fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M6.4 13.6l.5-2.2 5.5-5.5a1.25 1.25 0 0 1 1.8 1.8l-5.5 5.5z"/>'),
    info: badge('<circle fill="#fff" cx="10" cy="6.3" r="1.15"/><path fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M10 9.2v5"/>'),
    todo: badge('<path fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M6.3 10.2l2.5 2.5 4.9-5.2"/>'),
    abstract: badge('<path fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M6.6 7h6.8M6.6 10h6.8M6.6 13h4.2"/>'),
    tip: badge('<path fill="#fff" d="M10 4.6l1.45 3.3 3.6.35-2.75 2.4.8 3.55L10 12.35l-3.1 1.85.8-3.55-2.75-2.4 3.6-.35z"/>'),
    success: badge('<path fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M6.3 10.2l2.5 2.5 4.9-5.2"/>'),
    question: badge('<path fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M7.7 7.7a2.35 2.35 0 1 1 3.3 2.15c-.6.3-1 .75-1 1.4v.35"/><circle fill="#fff" cx="10" cy="14.3" r="1.1"/>'),
    warning: badge('<path fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M10 5.6v5.2"/><circle fill="#fff" cx="10" cy="14" r="1.15"/>'),
    failure: badge('<path fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M7.2 7.2l5.6 5.6M12.8 7.2l-5.6 5.6"/>'),
    danger: badge('<path fill="#fff" d="M11 4.4L6.6 11h3.1l-1 4.6 4.6-6.8h-3.1z"/>'),
    bug: badge('<path fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M8.1 8.6h3.8v3.3a1.9 1.9 0 0 1-3.8 0zM6.4 10.2h1.7M11.9 10.2h1.7M6.7 13.2h1.5M11.8 13.2h1.5M8.7 6.6l1.3 1 1.3-1"/>'),
    example: badge('<path fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M8.3 7h5M8.3 10h5M8.3 13h5"/><circle fill="#fff" cx="6.4" cy="7" r=".9"/><circle fill="#fff" cx="6.4" cy="10" r=".9"/><circle fill="#fff" cx="6.4" cy="13" r=".9"/>'),
    quote: badge('<path fill="#fff" d="M6.1 13.6c0-2.6.95-4.45 2.8-5.5l.55.85c-.95.65-1.45 1.45-1.55 2.5h1.45v2.15zm5.1 0c0-2.6.95-4.45 2.8-5.5l.55.85c-.95.65-1.45 1.45-1.55 2.5h1.45v2.15z"/>'),
    important: badge('<path fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M10 5.6v5.2"/><circle fill="#fff" cx="10" cy="14" r="1.15"/>'),
  };
  const CALLOUT_ICON = {
    note: SVG_ICON.pencil, info: SVG_ICON.info, todo: SVG_ICON.todo, abstract: SVG_ICON.clip, tip: SVG_ICON.flame,
    success: SVG_ICON.check, question: SVG_ICON.help, warning: SVG_ICON.warn, failure: SVG_ICON.x,
    danger: SVG_ICON.zap, bug: SVG_ICON.bug, example: SVG_ICON.list, quote: SVG_ICON.quote, important: SVG_ICON.alert,
  };

  /* The formulas' fonts are fetched at once, before the first note is drawn. Left to the page they
   * arrive one by one after it is on screen, and each arrival lays a note with many formulas out
   * anew — seven or eight pauses of 100 to 350 ms in the first second and a half. */
  if (document.fonts && document.fonts.load) {
    for (const face of ["1em KaTeX_Main", "bold 1em KaTeX_Main", "italic 1em KaTeX_Main", "italic 1em KaTeX_Math", "italic bold 1em KaTeX_Math",
      "1em KaTeX_Size1", "1em KaTeX_Size2", "1em KaTeX_Size3", "1em KaTeX_Size4", "1em KaTeX_AMS", "1em KaTeX_Caligraphic", "1em KaTeX_Script"]) document.fonts.load(face).catch(() => {});
  }

  // ------------------------------------------------------------ helpers
  const slugify = (s) => String(s).trim().toLowerCase()
    .replace(/<[^>]*>/g, "")
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s+/g, "-");
  const inlineText = (children = []) => children.map((c) => {
    if (c.type === "text" || c.type === "code_inline" || c.type === "math_inline") return c.content;
    if (c.type === "wikilink") return c.meta.alias || c.meta.target;
    if (c.type === "tag") return "#" + c.content;
    if (c.type === "emoji") return c.content;
    return "";
  }).join("");

  // the modes in which the source editor holds the note: the source alone, and the source beside its reading (viewer/twin.js)
  const inSource = (m = P.mode) => m === "edit" || m === "split";

  /* A menu the host shows as the system's own (the macOS shell: MdHost.menu, an NSMenu — its menus look and move as every
   * other application's there). rows: { label (text), key ("Ctrl+X", as keys() takes it), on (can be chosen), check, danger,
   * svg (the row's sign as drawn here), id (what the row is: a command, a key of strings.js — the host may have a sign of
   * its own for it), sub: [rows] } or null for a rule; x, y: the point of the window it is asked at
   * (a right click: where the system puts its menu for it), at: the rect of a button it hangs from ({ x, y, w, h, right }).
   * The answer: the way to the row chosen ([i], or [i, j] in a row's sub), null for none. Where the host has no menus of its
   * own: null at once, and the page draws its own. While it is open, hostMenuOpen() holds (what closes on its own waits). */
  const signNames = new Map();
  for (const [k, v] of Object.entries(ICON)) if (!signNames.has(v)) signNames.set(v, k);
  let hostMenuOpen = false;
  const textOf = (html) => { const d = document.createElement("div"); d.innerHTML = String(html || ""); return d.textContent.trim(); };
  function hostMenu(rows, x, y, at = null) {
    if (!(window.MdHost && MdHost.menu)) return null;
    const out = (r) => (r ? { id: r.id || "", label: r.label != null ? String(r.label) : "", key: r.key || "", on: r.on !== false, check: !!r.check, danger: !!r.danger,
      sign: r.sign || signNames.get(r.svg) || "", svg: r.svg || "", ...(r.sub ? { sub: r.sub.map(out) } : {}) } : null);
    hostMenuOpen = true;
    return Promise.resolve().then(() => MdHost.menu({ x: Math.round(x), y: Math.round(y), at, rows: rows.map(out) }))
      .catch(() => null).then((v) => { hostMenuOpen = false; return Array.isArray(v) && v.length ? v : null; });
  }

  // what the page's other files use of this one
  Object.assign(P, { NONCE, DESKTOP, FILEWORK, ASSETS, content, baseEl, post, T, esc, motionMs, keys, svg, SVG_ICON,
    ICON, SIGN, sign, fileHref, fileSize, fileExt, PDF_COLORS, DECO_COLORS, CALLOUT_ALIAS, CALLOUT_ICON, CALLOUT_BADGE, slugify,
    inlineText, inSource, hostMenu, hostMenuOpen: () => hostMenuOpen, textOf });
  // … and what changes while the page runs (set from elsewhere where a second function is given)
  P.live({
    leaving: [() => leaving, (v) => { leaving = v; }],
  });
})();
