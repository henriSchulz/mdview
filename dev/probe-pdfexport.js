/* Development probe (dev/rig.sh pdfexport): Export as PDF… — the note on screen from the menu beside it (in the source
 * editor: what goes into the file is the reading view, as printing has it), then another note from its row in the sidebar
 * (opened first). The file is where MDVIEW_SAVE_AS says; the rig reads what is in it. */
(async () => {
  if (window.__probed) return; window.__probed = true;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const o = { steps: [] };
  const ok = (name, cond, detail) => o.steps.push((cond ? "ok   " : "FAIL ") + name + (cond ? "" : "  " + JSON.stringify(detail)));
  const report = (name, data) => window.MdHost.post(JSON.stringify({ type: "probe", name, text: JSON.stringify(data) }));
  const toastSays = async (re) => { for (let i = 0; i < 200; i++) { const t = document.getElementById("toast"); if (t && t.hasAttribute("data-open") && re.test(t.textContent)) return t.textContent; await sleep(50); } return document.getElementById("toast")?.textContent || ""; };
  const ctx = (el, x, y) => el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y }));
  try {
    // (a folder opens on All Notes: the first note by name is opened)
    for (let i = 0; i < 200 && !(MdView.core.folder && MdView.core.folder.tree); i++) await sleep(50);
    const notes = MdView.core.folder.tree.notes.filter((n) => /\.md$/i.test(n.path)).sort((a, b) => a.name.localeCompare(b.name));
    const [first, second] = notes;
    if (!(MdView.core.current && MdView.core.current.path === first.path)) {
      window.MdHost.post(JSON.stringify({ type: "note", path: first.path }));
      for (let i = 0; i < 200 && !(MdView.core.current && MdView.core.current.path === first.path); i++) await sleep(50);
    }
    await document.fonts.ready; await sleep(1200);
    // 1. the note on screen, in the source editor, from the menu beside it
    MdView.setMode("edit");
    for (let i = 0; i < 200 && document.body.dataset.view !== "edit"; i++) await sleep(10);
    await sleep(400);
    const menu = document.getElementById("textmenu");
    const item = (m, name) => [...m.querySelectorAll(".menu-item:not([hidden])")].find((b) => b.querySelector(".menu-label").textContent === name);
    const c = document.getElementById("editor").getBoundingClientRect();
    ctx(document.body, Math.min(innerWidth - 4, c.right + 2), c.top + 160); await sleep(400);
    const own = item(menu, "Export as PDF…");
    ok("beside the note: Export as PDF… in its menu, with its sign", !!own && !own.disabled && !!own.querySelector(".menu-icon svg, .menu-icon .sf"), [...menu.querySelectorAll(".menu-label")].map((s) => s.textContent));
    own?.click();
    const said = await toastSays(/^Exported/);
    ok("… chosen: the file is written, and the toast says so", /^Exported “.*\.pdf”$/.test(said), said);
    ok("… the source editor is still there", document.body.dataset.view === "edit", document.body.dataset.view);
    report("one", { note: first.path });
    await sleep(2500); // (the rig keeps this file before the next is written over it)
    // 2. another note, from its row in the sidebar: opened, then exported
    const cm = document.getElementById("ctxmenu");
    const row = (path) => [...document.querySelectorAll("#sidebar .sb-item")].find((el) => el.dataset.key === path);
    const pdfRow = [...document.querySelectorAll("#sidebar .sb-item")].find((el) => /\.pdf$/i.test(el.dataset.key || ""));
    if (pdfRow) { ctx(pdfRow.querySelector(".sb-row"), 60, 200); await sleep(400); ok("a PDF's row has no Export as PDF…", !item(cm, "Export as PDF…"), [...cm.querySelectorAll(".menu-item:not([hidden]) .menu-label")].map((s) => s.textContent)); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); await sleep(300); }
    const r2 = row(second.path);
    ctx(r2.querySelector(".sb-row"), 60, 160); await sleep(400);
    const entry = item(cm, "Export as PDF…");
    ok("a note's row in the sidebar: Export as PDF…", !!entry, [...cm.querySelectorAll(".menu-item:not([hidden]) .menu-label")].map((s) => s.textContent));
    entry?.click();
    const said2 = await toastSays(/^Exported/);
    ok("… chosen for a note not on screen: it is opened, and exported", MdView.core.current && MdView.core.current.path === second.path && /^Exported/.test(said2), [MdView.core.current && MdView.core.current.path, said2]);
    o.second = second.path;
  } catch (e) { o.error = String(e && e.stack || e); }
  report("pdfexport", o);
})();
