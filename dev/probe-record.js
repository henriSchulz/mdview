/* Development probe (dev/feel-record.sh): a recorder for the app as it is really used. It does
 * nothing but watch — which frames came late, when the page could take nothing (and what was
 * being done just then), and for every block dragged, every pull of the pointer, every run of
 * typing or scrolling: how long, how many frames, the worst of them. What it has is written, half a
 * second after anything new, to MDVIEW_PROBE_OUT/<note>.record.json. Nothing of the note's text is in it. */
(() => {
  if (window.__recording) return; window.__recording = true;
  const r1 = (n) => Math.round(n * 10) / 10;
  const log = [], began = Date.now();
  const note = () => (window.MdView && MdView.core && MdView.core.current && MdView.core.current.name) || "";
  let writing = 0;
  const write = () => { writing = 0; if (window.MdHost) window.MdHost.post(JSON.stringify({ type: "probe", name: "record", text: JSON.stringify({ note: note(), log }) })); };
  const put = (o) => { log.push({ at: r1((Date.now() - began) / 1000), view: document.body.dataset.view || "read", ...o }); if (log.length > 3000) log.splice(1, 500); if (!writing) writing = setTimeout(write, 500); };
  const where = () => ({ window: [innerWidth, innerHeight], pixels: devicePixelRatio, sidebar: document.body.dataset.sidebar || null, nodes: document.getElementsByTagName("*").length, height: document.documentElement.scrollHeight });
  put({ kind: "start", agent: navigator.userAgent, ...where() });

  // what was done lately (the kinds of events of the last moments), for whatever goes wrong then
  const seen = []; // [time, type]
  const lately = (from) => { const c = {}; for (const [t, type] of seen) if (t >= from) c[type] = (c[type] || 0) + 1; return c; };
  const kinds = ["pointerdown", "pointerup", "mousemove", "dragstart", "dragover", "drop", "dragend", "keydown", "input", "wheel", "scroll", "click"];
  let run = null; // what is going on: { kind, t0, frames, worst, late, events, blocked }
  const open = (kind, more) => { close(); run = { kind, t0: performance.now(), frames: 0, worst: 0, late: 0, events: 0, blocked: 0, ...more }; };
  const close = (more) => {
    if (!run) return;
    const secs = (run.last || performance.now()) - run.t0, r = run; run = null;
    if (secs < 250 || r.events < 8) return;
    put({ kind: r.kind, of: r.of, seconds: r1(secs / 1000), events: r.events, eventsPerSecond: Math.round(r.events / (secs / 1000)), frames: r.frames, framesPerSecond: Math.round(r.frames / (secs / 1000)), lateFrames: r.late, worstFrame: r1(r.worst), blocked: r1(r.blocked), ...more });
  };
  const blockAt = (e) => { const el = e.target && e.target.closest ? e.target.closest(".pm > *, .blk-h") : null, d = el && el.pmViewDesc && el.pmViewDesc.node; return d ? d.type.name + (d.attrs && d.attrs.kind ? ":" + d.attrs.kind : "") : el ? el.className.slice(0, 20) : null; };
  let dropAt = 0, quiet = 0;
  const on = (type) => addEventListener(type, (e) => {
    const now = performance.now();
    seen.push([now, type]); if (seen.length > 400) seen.splice(0, 200);
    if (type === "dragstart") open("drag", { of: (e.isTrusted ? "" : "pulled ") + (blockAt(e) || "") });
    else if (type === "dragover" && run && run.kind === "drag") { run.events++; run.last = now; }
    else if (type === "drop" && run && run.kind === "drag") { dropAt = now; const t = now; requestAnimationFrame(() => requestAnimationFrame(() => put({ kind: "drop", toNextFrames: r1(performance.now() - t), ...where() }))); }
    else if (type === "dragend") close();
    else if (type === "pointerdown" && !run) open("press", { of: blockAt(e) });
    else if (type === "mousemove" && run && run.kind === "press") { run.events++; run.last = now; }
    else if (type === "pointerup" && run && run.kind === "press") close();
    else if (type === "mousemove" && !e.buttons && (!run || run.kind === "hover")) { if (!run) open("hover"); run.events++; run.last = now; }
    else if ((type === "keydown" || type === "input") && (!run || run.kind === "typing" || run.kind === "hover")) { if (!run || run.kind !== "typing") open("typing"); run.events++; run.last = now; }
    else if ((type === "wheel" || type === "scroll") && (!run || run.kind === "scroll" || run.kind === "hover")) { if (!run || run.kind !== "scroll") open("scroll"); run.events++; run.last = now; }
    clearTimeout(quiet);
    quiet = setTimeout(() => { if (run && run.kind !== "drag" && run.kind !== "press") close(); }, 700);
  }, { capture: true, passive: true });
  kinds.forEach(on);

  /* What the page itself was doing: the shell's calls into it, the editor's transactions, writing the note back, drawing
   * diagrams and formulas — each timed. A wait that none of them accounts for was the browser's (styles, layout, painting,
   * a picture read) or a handler of the page that is not among these. */
  const work = []; // [end, ms, name]
  const timed = (name, f) => function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { const ms = performance.now() - t; if (ms >= 2) { work.push([performance.now(), ms, name]); if (work.length > 600) work.splice(0, 300); } } };
  const wrap = (obj, key, name) => { const f = obj && obj[key]; if (typeof f !== "function" || f.__timed) return; const g = timed(name, f); g.__timed = true; try { obj[key] = g; } catch (e) {} };
  const hook = () => {
    if (window.MdView) for (const k of Object.keys(MdView)) wrap(MdView, k, "shell→" + k);
    const V = window.MdActive && MdActive.view;
    if (V) { wrap(V, "serialize", "serialize"); if (V.pm) { wrap(V.pm, "updateState", "transaction"); wrap(V.pm, "focus", "focus"); } }
    if (window.mermaid) { wrap(mermaid, "render", "mermaid"); wrap(mermaid, "run", "mermaid"); }
    if (window.katex) { wrap(katex, "render", "katex"); wrap(katex, "renderToString", "katex"); }
    if (window.hljs) { wrap(hljs, "highlight", "highlight"); wrap(hljs, "highlightElement", "highlight"); }
    if (window.MdView && MdView.core) for (const k of ["mdHtml", "mdInto"]) wrap(MdView.core, k, "markdown");
  };
  hook(); setInterval(hook, 1000);
  const did = (from, to) => { const c = {}; for (const [end, ms, name] of work) if (end >= from && end - ms <= to) c[name] = r1((c[name] || 0) + ms); return c; };

  // frames: one that comes late while something is being done is written down, with what was being done
  let lastFrame = 0;
  const tick = (t) => {
    const gap = lastFrame ? t - lastFrame : 0; lastFrame = t;
    if (run && gap) { run.frames++; if (gap > run.worst) run.worst = gap; if (gap > 25) run.late++; }
    if (gap > 50 && !document.hidden && (run || performance.now() - (seen.length ? seen[seen.length - 1][0] : -1e9) < 600)) put({ kind: "late frame", ms: r1(gap), during: run ? run.kind : null, sinceDrop: dropAt && performance.now() - dropAt < 1500 ? r1(performance.now() - dropAt) : undefined, lately: lately(performance.now() - gap - 250), did: did(performance.now() - gap, performance.now()) });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  // the page's own thread: a timer that comes late was kept waiting by scripts, styles, layout or painting
  let lastBeat = performance.now();
  setInterval(() => {
    const now = performance.now(), gap = now - lastBeat; lastBeat = now;
    if (document.hidden || gap < 45) return;
    if (run) run.blocked += gap - 10;
    put({ kind: "blocked", ms: r1(gap - 10), during: run ? run.kind : null, sinceDrop: dropAt && now - dropAt < 1500 ? r1(now - dropAt) : undefined, lately: lately(now - gap - 250), did: did(now - gap, now) });
  }, 10);
})();
