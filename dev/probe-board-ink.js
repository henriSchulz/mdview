/* Development probe (dev/rig.sh board-ink): the ink a stroke begun now would have, told to the shell for a screen that draws
 * ahead (board.js: inkSay, src-tauri/src/shell/ink.rs). A board is made from the "/" menu; at each step the board is changed
 * (a tool, a colour, a width, the zoom, a pen seen, Draw with Finger, the web view's zoom, the board shut) and what the file
 * is to say then is written as "<note>.ink<n>.json" — the rig copies the file the shell wrote beside it and compares. A real
 * pointer (dev/vptr) put where the compositor has the window's corner and a bit: the page sees it there, so the page's
 * pixels begin where the window does. The board's changes are made-up events; nothing here needs a held button. */
(async () => {
  const out = (name, o) => window.MdHost.post(JSON.stringify({ type: "probe", name, text: JSON.stringify(o) }));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, ms = 6000) => { for (let t = 0; t < ms; t += 50) { try { if (f()) return true; } catch (_e) { /* not yet */ } await sleep(50); } return false; };
  const o = { steps: [] };
  const ok = (name, cond, detail) => o.steps.push((cond ? "ok   " : "FAIL ") + name + (cond ? "" : "  " + JSON.stringify(detail)));
  // every word of the page to the shell about the ink, and when
  const said = [], post = window.MdHost.post;
  window.MdHost.post = (m) => { try { const j = JSON.parse(m); if (j.type === "board-ink") said.push({ at: performance.now(), r: j }); } catch (_e) { /* (not ours) */ } return post.call(window.MdHost, m); };
  let n = 0, zoom = 1;
  const hex = (c) => { const x = document.createElement("canvas").getContext("2d"); x.fillStyle = c; return x.fillStyle; };
  /* What the file is to say now: wanted (the page's pixels), and the web view's zoom it is to be multiplied by. */
  const expect = async (name, want) => {
    await sleep(350);
    const el = document.getElementById("board"); // (a tray changing size: what it is to say is measured once the tray stands, as the board measures it)
    await Promise.all(el.getAnimations({ subtree: true }).filter((an) => Number.isFinite(an.effect?.getComputedTiming().endTime)).map((an) => an.finished.catch(() => null)));
    const w = { ...want }; if (typeof w.rect === "function") w.rect = w.rect();
    if (w.on) w.fingerWidth = w.tool === "pen" ? w.width * (0.35 + 1.3 * 0.3) : w.width; // (a finger has no pressure in WebKitGTK: the board takes 0.3, and only the pen follows it)
    n++; out("ink" + n, { name, want: w, zoom }); await sleep(700);
  };
  if (window.__inkTwo) { // (two windows: the one of m5.md has a board with the pen in hand, the other none — rig.sh puts the pointer over each)
    try {
      await sleep(1200);
      if (/m5\.md$/.test((MdView.core.current || {}).path || "")) {
        MdView.setMode("active");
        for (let i = 0; i < 300 && !(window.MdActive && MdActive.view && MdActive.view.pm && document.body.dataset.view === "active"); i++) await sleep(10);
        await sleep(300);
        const view = MdActive.view.pm;
        MdActive.view.focus();
        view.dispatch(view.state.tr.insert(view.state.doc.content.size, MdActive.schema.nodes.paragraph.create()));
        view.dispatch(view.state.tr.setSelection(PM.state.TextSelection.create(view.state.doc, view.state.doc.content.size - 1)));
        for (const ch of "/whiteb") { view.dispatch(view.state.tr.insertText(ch)); await sleep(30); }
        await sleep(300);
        view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
        await until(() => MdBoard.state && MdBoard.state() && document.getElementById("board").hasAttribute("data-ready"));
        await sleep(600);
        document.querySelector('#board [data-kind="pen"]').click();
        await sleep(800);
      }
      out("two", { path: (MdView.core.current || {}).path, board: !!(window.MdBoard && MdBoard.shown) });
    } catch (e) { out("two", { error: String(e) }); }
    return;
  }
  try {
    localStorage.removeItem("mdview:board-tools:tray");
    await document.fonts.ready;
    await sleep(700);
    MdView.setMode("active");
    for (let i = 0; i < 300 && !(window.MdActive && MdActive.view && MdActive.view.pm && document.body.dataset.view === "active"); i++) await sleep(10);
    await sleep(300);
    const A = MdActive, V = A.view, view = V.pm;
    V.focus();
    view.dispatch(view.state.tr.insert(view.state.doc.content.size, A.schema.nodes.paragraph.create()).scrollIntoView());
    view.dispatch(view.state.tr.setSelection(PM.state.TextSelection.create(view.state.doc, view.state.doc.content.size - 1)));
    for (const ch of "/whiteb") { view.dispatch(view.state.tr.insertText(ch)); await sleep(30); }
    await sleep(300);
    view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    const st = () => MdBoard.state && MdBoard.state(), el = () => document.getElementById("board");
    ok("the board opens", await until(() => st() && el().hasAttribute("data-ready")), st());
    await sleep(900);
    const key = (k, more = {}) => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...more }));
    const stage = el().querySelector(".bd-stage");
    const ev = (type, x, y, more = {}) => stage.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 9, pointerType: "mouse", isPrimary: true, button: 0, buttons: type === "pointerup" ? 0 : 1, pressure: type === "pointerup" ? 0 : 0.5, ...more }));
    const z = () => st().view.z;
    const fg = () => hex(getComputedStyle(el()).getPropertyValue("--fg").trim());
    /* Where a stroke can begin, worked out here from the bars as they stand (the tray at the right edge, as a board begins):
     * below the bars at the top, above those at the foot, left of the tray. */
    const free = () => {
      const r = (s) => el().querySelector(s).getBoundingClientRect(), s = r(".bd-stage");
      const top = Math.max(r(".bd-title").bottom, r(".bd-insert").bottom, r(".bd-actions").bottom), foot = Math.min(r(".bd-zoom").top, r(".bd-viewbar").top), right = r(".bd-palette").left;
      return [s.left, top, right - s.left, foot - top];
    };

    await expect("a board, the lasso in hand", { on: false });
    ok("the lasso: nothing that draws", !(said.length && said[said.length - 1].r.on), said.slice(-1));

    el().querySelector('[data-kind="pen"]').click();
    await sleep(600);
    ok("the pen in hand: the tray at the right edge", st().kind === "pen" && st().palette === "right", [st().kind, st().palette]);
    await expect("the pen", { on: true, tool: "pen", color: fg(), alpha: 1, width: 3 * z(), rect: free, pen: true, finger: true });

    key("f");
    await expect("F: the fineliner", { on: true, tool: "mono", color: fg(), alpha: 1, width: 2 * z(), rect: free, pen: true, finger: true });

    el().querySelector('.bd-well[data-ink="#1f6fe5"]').click();
    await expect("… in blue", { on: true, tool: "mono", color: "#1f6fe5", alpha: 1, width: 2 * z(), rect: free, pen: true, finger: true });

    el().querySelector(".bd-size-now").click();
    await sleep(300);
    el().querySelector('.bd-pop [data-w="5"]').click();
    const range = el().querySelector(".bd-pop input[type=range]");
    range.value = "50"; range.dispatchEvent(new Event("input", { bubbles: true }));
    key("Escape");
    await expect("… broader, and half seen through", { on: true, tool: "mono", color: "#1f6fe5", alpha: 0.5, width: 5 * z(), rect: free, pen: true, finger: true });

    key("m");
    await expect("M: the marker", { on: true, tool: "marker", color: "#f2b90f", alpha: 0.4, width: 14 * z(), rect: free, pen: true, finger: true });

    key("b");
    const o9 = 0.9, pencil = (2 * (1 - (1 - 0.5 * o9) * (1 - 0.6 * o9)) + 0.75 * 0.5 * o9) / 2.75;
    await expect("B: the pencil (its line twice: whole at half, in dashes at six tenths)", { on: true, tool: "pencil", color: fg(), alpha: pencil, width: 2.5 * z(), rect: free, pen: true, finger: true });

    // the zoom: the menu's 200 %, then a touchpad's pinch of many small steps
    el().querySelector('[data-do="zoom"]').click();
    await sleep(300);
    el().querySelector('.bd-vpop [data-zoom="2"]').click();
    await sleep(200);
    ok("the zoom's menu: 200 %", Math.abs(z() - 2) < 0.001, z());
    await expect("the board at 200 %: the pencil twice as broad", { on: true, tool: "pencil", color: fg(), alpha: pencil, width: 2.5 * 2, rect: free, pen: true, finger: true });
    const before = said.length, t0 = performance.now();
    for (let i = 0; i < 40; i++) { stage.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX: 400, clientY: 300, deltaY: -3, ctrlKey: true })); await sleep(8); }
    const t1 = performance.now();
    await sleep(500);
    const during = said.slice(before), span = t1 - t0 + 200;
    ok(`a pinch of 40 steps in ${Math.round(t1 - t0)} ms: the width told at most every 30 ms (${during.length} times)`, during.length >= 1 && during.length <= Math.ceil(span / 30) + 2 && during.every((d, i) => i === 0 || d.at - during[i - 1].at >= 29), during.map((d) => [Math.round(d.at - t0), d.r.width]));
    ok("… the last one the width at the zoom it came to", during.length && Math.abs(during[during.length - 1].r.width - 2.5 * z()) < 0.011, [during.slice(-1), z()]);
    await expect("the zoom the pinch came to", { on: true, tool: "pencil", color: fg(), alpha: pencil, width: 2.5 * z(), rect: free, pen: true, finger: true });

    // a stroke: nothing is told while it is drawn; a pen seen: a finger moves the board from now on
    key("p");
    await sleep(400);
    let mark = said.length;
    const items = st().items, inked = () => { const c = el().querySelector(".bd-ink"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) k++; return k; };
    ev("pointerdown", 300, 300);
    for (let i = 1; i < 40; i++) { ev("pointermove", 300 + i * 6, 300 + Math.sin(i / 4) * 30); await sleep(8); }
    const inStroke = said.length - mark;
    ev("pointerup", 534, 300);
    await sleep(400);
    ok("a stroke with a mouse: nothing told while it is drawn, nothing after (nothing changed)", inStroke === 0 && said.length === mark, [inStroke, said.slice(mark)]);
    ok("… and the stroke is on the board, drawn (telling draws nothing in its place)", st().items === items + 1 && inked() > 300, [st().items, items, inked()]);
    mark = said.length;
    const pen = { pointerType: "pen", pointerId: 11 };
    ev("pointerdown", 300, 400, pen);
    for (let i = 1; i < 30; i++) { ev("pointermove", 300 + i * 6, 400 + Math.sin(i / 4) * 30, pen); await sleep(8); }
    const inPen = said.length - mark;
    ev("pointerup", 474, 400, pen);
    await sleep(400);
    ok("a stroke with a pen: nothing told while it is drawn; after it, once: a finger draws no more", inPen === 0 && said.length === mark + 1 && said[said.length - 1].r.finger === false, [inPen, said.slice(mark)]);
    ok("… the board's own rule says so", st().pens.seen && !st().pens.finger, st().pens);
    await expect("the pen, a pen seen", { on: true, tool: "pen", color: fg(), alpha: 1, width: 3 * z(), rect: free, pen: true, finger: false });

    // a finger's tap chose a thing while the pen was in hand: the pen goes on beside it, a finger moves it
    MdBoard.put("sticky");
    await sleep(300);
    key("Escape"); // (its text is not typed now)
    await sleep(200);
    el().querySelector('[data-kind="pen"]').click();
    await sleep(400);
    const sticky = el().querySelector(".bd-world [data-id]");
    const sr = sticky && sticky.getBoundingClientRect();
    if (sr) { const tap = { pointerType: "touch", pointerId: 21 }; ev("pointerdown", sr.left + sr.width / 2, sr.top + sr.height / 2, tap); await sleep(60); ev("pointerup", sr.left + sr.width / 2, sr.top + sr.height / 2, tap); }
    await sleep(400);
    ok("a finger's tap on a sticky note with the pen in hand: it is chosen, the pen stays in hand", st().kind === "lasso" && st().back === "pen", [st().kind, st().back, !!sr]);
    await expect("… the pen draws beside it, a finger does not", { on: true, tool: "pen", color: fg(), alpha: 1, width: 3 * z(), rect: free, pen: true, finger: false });
    el().querySelector('[data-kind="pen"]').click();
    await sleep(400);

    el().querySelector('[data-do="more"]').click();
    await sleep(300);
    el().querySelector('.bd-vpop [data-m="finger"]').click();
    await sleep(200);
    ok("More › Draw with Finger: on", st().pens.finger, st().pens);
    key("Escape");
    await expect("Draw with Finger", { on: true, tool: "pen", color: fg(), alpha: 1, width: 3 * z(), rect: free, pen: true, finger: true });

    key("e");
    await expect("E: the eraser", { on: false });
    el().querySelector('[data-kind="text"]').click();
    await expect("the text tool", { on: false });
    el().querySelector('[data-kind="shape"]').click();
    await expect("the shapes", { on: false });
    key("p");
    await expect("P: the pen again", { on: true, tool: "pen", color: fg(), alpha: 1, width: 3 * z(), rect: free, pen: true, finger: true });

    // the web view larger (the rig's own: the app has one size): the window's pixels are the page's times that
    window.MdHost.post(JSON.stringify({ type: "zoom", step: 2 }));
    zoom = 1.2;
    await sleep(800);
    await expect("the web view at 120 %", { on: true, tool: "pen", color: fg(), alpha: 1, width: 3 * z(), rect: free, pen: true, finger: true });
    window.MdHost.post(JSON.stringify({ type: "zoom" }));
    zoom = 1;
    await sleep(800);

    // a real pointer where the compositor has the window's corner and (300, 200): the page sees it at (300, 200)
    let seen = null;
    const look = (e) => { seen = [e.clientX, e.clientY]; };
    addEventListener("pointermove", look, true);
    out("plan1", { at: [300, 200] });
    await until(() => seen && Math.abs(seen[0] - 300) < 3 && Math.abs(seen[1] - 200) < 3, 5000);
    removeEventListener("pointermove", look, true);
    ok("a real pointer at the window's corner + (300, 200), as the compositor has the window: the page sees it at (300, 200)", seen && Math.abs(seen[0] - 300) <= 1 && Math.abs(seen[1] - 200) <= 1, seen);
    o.pointer = seen;

    el().querySelector('[data-do="back"]').click();
    await until(() => !st());
    await sleep(500);
    await expect("the board shut", { on: false });
    o.said = said.length;
  } catch (e) {
    o.error = String((e && e.stack) || e);
  }
  out("board-ink", o);
})();
