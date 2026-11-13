/* Development probe (dev/rig.sh feel FILE…): how the note feels under the hand — not how long one
 * transaction takes (probe-typing.js), but how long the page is busy and how evenly frames come
 * while the pointer moves over the note, while it is scrolled, while the caret walks and while one
 * types, and what happens in the quiet second after typing (saving, the outline, the lists).
 * `busy` is the time the page's thread could not take anything else, per step; `frames` are the
 * gaps between frames. Works on a copy of the file. */
(async () => {
  if (window.__probed) return; window.__probed = true;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const r1 = (n) => Math.round(n * 10) / 10;
  const stats = (times) => { const t = [...times].sort((a, b) => a - b); return t.length ? { median: r1(t[t.length >> 1]), p95: r1(t[Math.floor(t.length * 0.95)]), max: r1(t[t.length - 1]) } : null; };
  /* What the page's thread is kept from: a message to itself comes back at once when nothing is going on; the time it is late is
   * time spent in scripts, styles, layout and painting. */
  const meter = () => {
    const ch = new MessageChannel(), gaps = [], frames = [];
    let on = true, last = performance.now(), lastFrame = 0;
    ch.port1.onmessage = () => { const now = performance.now(); if (now - last > 2) gaps.push(now - last); last = now; if (on) ch.port2.postMessage(0); };
    ch.port2.postMessage(0);
    const tick = (t) => { if (!on) return; if (lastFrame) frames.push(t - lastFrame); lastFrame = t; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    return (steps) => {
      on = false;
      const busy = gaps.reduce((a, b) => a + b, 0);
      return { busyPerStep: r1(busy / steps), longest: r1(Math.max(0, ...gaps)), frames: stats(frames), late: frames.filter((f) => f > 25).length + "/" + frames.length };
    };
  };
  const o = {};
  const run = async (name, steps, each, pause) => {
    const done = meter(), own = [];
    for (let i = 0; i < steps; i++) { const t = performance.now(); await each(i); own.push(performance.now() - t); if (pause) await sleep(pause); else await frame(); }
    await frame();
    o[name] = { ...done(steps), handlers: stats(own) };
  };
  try {
    await document.fonts.ready;
    await sleep(1500);
    o.file = MdView.core.current.name;
    o.nodes = document.getElementsByTagName("*").length;
    o.sidebar = document.body.dataset.sidebar || null; o.window = [innerWidth, innerHeight];
    const move = (x, y) => { const el = document.elementFromPoint(x, y) || document.body; el.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window })); el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window })); };
    const col = () => { const r = (document.querySelector('.pm[contenteditable="true"]') || document.getElementById("content")).getBoundingClientRect(); return [r.left, r.width]; };
    const sweep = async (name) => {
      window.scrollTo(0, 0); await sleep(200);
      const [left, width] = col(), h = innerHeight;
      // down the text, down the margin beside it (where the handle is), and across
      await run(name, 180, (i) => { const k = i % 60; move(i < 60 ? left + width * 0.4 : i < 120 ? left - 24 : left - 40 + (width + 80) * (k / 60), i < 120 ? 90 + (h - 140) * (k / 60) : h * 0.5); });
    };
    const scroll = async (name) => {
      window.scrollTo(0, 0); await sleep(200);
      const far = Math.max(0, document.documentElement.scrollHeight - innerHeight);
      o[name + "Height"] = far;
      await run(name, 150, (i) => { const k = i < 75 ? i / 75 : (150 - i) / 75; window.scrollTo(0, Math.round(far * k)); void document.body.offsetHeight; });
    };
    // --- the reading view
    await sweep("readPointer");
    await scroll("readScroll");
    // --- the active mode
    let t = performance.now();
    MdView.setMode("active");
    for (let i = 0; i < 2000 && !(window.MdActive && MdActive.view && MdActive.view.pm && document.body.dataset.view === "active"); i++) await sleep(10);
    o.firstActiveMs = r1(performance.now() - t);
    await sleep(1500);
    const V = MdActive.view, view = V.pm;
    o.blocks = view.state.doc.childCount;
    o.activeNodes = document.getElementsByTagName("*").length;
    await sweep("activePointer");
    await scroll("activeScroll");
    /* A block moved by its handle: taken, carried down the note and back up (the line that shows where it would go follows),
     * let go two blocks further down; then the quiet after it. The first block of text and the first block that is a thing. */
    const dragOf = async (name, el) => {
      window.scrollTo(0, 0); await sleep(200);
      el.scrollIntoView({ block: "center" }); await sleep(200);
      const r = el.getBoundingClientRect(), x = r.left + Math.min(60, r.width / 2), y0 = r.top + Math.min(12, r.height / 2);
      move(x, y0); await sleep(120);
      const h = document.querySelector(".blk-h"), dt = new DataTransfer();
      const ev = (type, target, cx, cy) => target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: cx, clientY: cy, dataTransfer: dt }));
      let t = performance.now();
      ev("dragstart", h, x, y0);
      o[name + "StartMs"] = r1(performance.now() - t);
      if (!h.hasAttribute("data-dragging")) { o[name] = "not taken"; return; }
      const top = 80, bottom = innerHeight - 80;
      await run(name, 120, (i) => { const k = i < 60 ? i / 60 : (120 - i) / 60, y = top + (bottom - top) * k; ev("dragover", document.elementFromPoint(x, y) || document.body, x + (i % 7) * 3, y); });
      const kids = [...view.dom.children].filter((c) => c.pmViewDesc && c.getBoundingClientRect().height), at = kids.indexOf(kids.find((c) => c === el || c.contains(el)));
      const to = kids[Math.min(kids.length - 1, at + 2)] || kids[0], tr = to.getBoundingClientRect(), ty = Math.min(innerHeight - 20, tr.bottom - 3);
      ev("dragover", document.elementFromPoint(x, ty) || document.body, x, ty);
      const before = V.serialize(false);
      const done = meter();
      t = performance.now();
      ev("drop", document.elementFromPoint(x, ty) || document.body, x, ty); ev("dragend", h, x, ty);
      void view.dom.offsetHeight;
      o[name + "DropMs"] = r1(performance.now() - t);
      await sleep(1500);
      o[name + "After"] = done(1);
      o[name + "Moved"] = V.serialize(false) !== before;
    };
    {
      const blocks = [...view.dom.querySelectorAll("p, h1, h2, h3, li")].filter((b) => b.pmViewDesc && b.textContent.trim().length > 3 && !b.closest(".isl"));
      const things = [...view.dom.children].filter((c) => c.pmViewDesc && c.pmViewDesc.node && c.pmViewDesc.node.type.name === "island");
      if (blocks.length) await dragOf("dragText", blocks[Math.min(1, blocks.length - 1)]);
      if (things.length) await dragOf("dragThing", things[0]);
      await sleep(300);
    }
    /* The same with the real pointer (the shell sends it, probe-pointer): what only a real pointer sets off — what is under it
     * changes its look, the browser's own handling of a press that is pulled — is in these figures and not in those above. */
    const real = (kind, x, y, held) => window.MdHost.post(JSON.stringify({ type: "probe-pointer", kind, x: Math.round(x), y: Math.round(y), held: !!held }));
    {
      window.scrollTo(0, 0); await sleep(200);
      const [left, width] = col(), h = innerHeight;
      await run("realPointer", 180, (i) => { const k = i % 60; real("move", i < 60 ? left + width * 0.4 : i < 120 ? left - 24 : left - 40 + (width + 80) * (k / 60), i < 120 ? 90 + (h - 140) * (k / 60) : h * 0.5); });
      const things = [...view.dom.children].filter((c) => c.pmViewDesc && c.pmViewDesc.node && c.pmViewDesc.node.type.name === "island" && c.getBoundingClientRect().height > 30);
      if (things.length) {
        const el = things[0];
        el.scrollIntoView({ block: "start" }); window.scrollBy(0, -90); await sleep(300);
        const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y0 = r.top + Math.min(30, r.height / 2), before = V.serialize(false);
        real("move", x, y0); await sleep(150);
        real("down", x, y0); await sleep(120);
        const top = 100, bottom = innerHeight - 100;
        await run("realDrag", 120, (i) => { const k = i < 60 ? i / 60 : (120 - i) / 60; real("move", x + (i % 7) * 3, Math.max(y0 + 8, top) + (bottom - Math.max(y0 + 8, top)) * k, true); });
        o.realDragTaken = document.querySelector(".blk-h").hasAttribute("data-dragging");
        const done = meter();
        real("move", x, bottom, true); await sleep(60);
        real("up", x, bottom);
        await sleep(1500);
        o.realDragAfter = done(1);
        o.realDragMoved = V.serialize(false) !== before;
      }
    }
    // the caret, from one block of text to the next and back
    const spots = [];
    view.state.doc.descendants((n, pos) => { if (n.isTextblock && n.content.size > 0) spots.push(pos + 1 + Math.min(3, n.content.size)); return !n.isTextblock; });
    V.focus();
    await sleep(300);
    if (spots.length) await run("caret", 80, (i) => { const at = spots[(i < 40 ? i : 80 - i) % spots.length]; view.dispatch(view.state.tr.setSelection(PM.state.TextSelection.create(view.state.doc, at)).scrollIntoView()); void view.dom.offsetHeight; });
    // typing, as fast as one writes; then the quiet after it
    const long = spots.filter((p) => view.state.doc.resolve(p).parent.content.size > 20);
    const at = (long.length ? long : spots)[(long.length ? long : spots).length >> 1];
    if (at != null) {
      view.dispatch(view.state.tr.setSelection(PM.state.TextSelection.create(view.state.doc, at)).scrollIntoView());
      await sleep(400);
      const text = "The quick brown fox jumps over the lazy dog and keeps on typing. ";
      await run("typing", text.length, (i) => {
        const { from, to } = view.state.selection, ch = text[i];
        if (!view.someProp("handleTextInput", (f) => f(view, from, to, ch))) view.dispatch(view.state.tr.insertText(ch, from, to).scrollIntoView());
        void view.dom.offsetHeight;
      }, 70);
      await run("afterTyping", 1, () => sleep(2500));
      await sweep("activePointerAfter");
    }
  } catch (e) { o.error = String(e && (e.message + "\n" + e.stack) || e); }
  window.MdHost.post(JSON.stringify({ type: "probe", name: "feel", text: JSON.stringify(o) }));
})();
