/* Development probe (dev/rig.sh columns): columns in the active mode — made from the / menu's
 * entries, typed in, their gap pulled (the real pointer), blocks dragged beside a block and
 * beside a column, a column emptied by a drag going away. */
(async () => {
  const out = (name, x) => window.MdHost.post(JSON.stringify({ type: "probe", name, text: JSON.stringify(x) }));
  const post = (type, data = {}) => window.MdHost.post(JSON.stringify({ type, ...data }));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const o = { steps: [] };
  const ok = (name, cond, detail) => o.steps.push((cond ? "ok   " : "FAIL ") + name + (cond ? "" : "  " + JSON.stringify(detail)));
  try {
    await document.fonts.ready; await sleep(700);
    MdView.setMode("active");
    for (let i = 0; i < 300 && !(window.MdActive && MdActive.view && MdActive.view.pm && document.body.dataset.view === "active"); i++) await sleep(10);
    await sleep(300);
    const A = MdActive, view = A.view.pm, { TextSelection } = PM.state;
    const md = () => A.view.serialize(false);
    const at = (text) => { let f = -1; view.state.doc.descendants((n, p) => { if (f < 0 && n.isText && n.text.includes(text)) f = p + n.text.indexOf(text) + text.length; }); return f; };
    const caret = (text) => { view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at(text)))); view.focus(); };
    const entry = (key, n) => A.slash.entries(view).find((e) => e && e.key === "slash.columns").items.find((e) => e && e.key === key && (n == null || e.n === n));
    const para = (text) => [...view.dom.querySelectorAll("p")].find((p) => p.textContent.startsWith(text));
    const shape = () => { const s = []; view.state.doc.forEach((n) => s.push(n.type.name === "columns" ? "(" + n.content.content.map((c) => c.content.content.map((b) => b.textContent.split(" ")[0] || "-").join("+")).join(" | ") + ")" : n.textContent.split(" ")[0])); return s.join(" "); };
    const undo = () => view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true }));
    const original = md();
    A.view.focus();

    // --- made of a block
    caret("Alpha");
    entry("columns.n", 2).act(view);
    await sleep(200);
    let cols = [...view.dom.querySelectorAll(".cols > .col")];
    ok("2 Columns: the block is the first of two, side by side", shape() === "Columns (Alpha | -) Beta Gamma Delta" && cols.length === 2 && Math.abs(cols[0].getBoundingClientRect().top - cols[1].getBoundingClientRect().top) < 1 && cols[1].getBoundingClientRect().left > cols[0].getBoundingClientRect().right, shape());
    ok("… alike in width, the caret still in its text", Math.abs(cols[0].getBoundingClientRect().width - cols[1].getBoundingClientRect().width) < 1 && view.state.selection.$from.parent.textContent.startsWith("Alpha"));
    ok("a column with nothing in it shows where it is", getComputedStyle(cols[1]).backgroundColor !== getComputedStyle(cols[0]).backgroundColor, getComputedStyle(cols[1]).backgroundColor);
    view.dispatch(view.state.tr.setSelection(PM.state.Selection.near(view.state.doc.resolve(view.posAtDOM(cols[1], 0)), 1)));
    view.dispatch(view.state.tr.insertText("Right side."));
    await sleep(100);
    ok("typed into the second", md().includes("<!-- columns -->\n\nAlpha paragraph.\n\n<!-- column -->\n\nRight side.\n\n<!-- /columns -->"), md());

    // --- the gap is pulled (the real pointer)
    cols = [...view.dom.querySelectorAll(".cols > .col")];
    const a = cols[0].getBoundingClientRect(), b = cols[1].getBoundingClientRect(), gx = a.right + 7, gy = a.top + 8; // (the gap's left part: right of it, at a first line, is the next column's handle)
    const grip = document.querySelector(".col-grip");
    post("probe-pointer", { kind: "move", x: gx, y: gy }); await sleep(250);
    ok("the pointer in the gap: a grip there, as tall as the row", grip.hasAttribute("data-on") && Math.abs(grip.getBoundingClientRect().left - a.right) < 2 && Math.abs(grip.getBoundingClientRect().right - b.left) < 2 && Math.abs(grip.getBoundingClientRect().height - view.dom.querySelector(".cols").getBoundingClientRect().height) < 2, [grip.hasAttribute("data-on"), grip.getBoundingClientRect().left, a.right]);
    // (a block's handle shown before: it must not stay behind where its block was)
    const rp = para("Right side").getBoundingClientRect(), hb = document.querySelector(".blk-h");
    post("probe-pointer", { kind: "move", x: rp.left + 30, y: rp.top + 10 }); await sleep(400);
    const hadHandle = hb.hasAttribute("data-on") && A.blocks.over() === para("Right side");
    post("probe-pointer", { kind: "move", x: gx, y: gy }); await sleep(300);
    post("probe-pointer", { kind: "down", x: gx, y: gy }); await sleep(80);
    post("probe-pointer", { kind: "move", x: gx + 40, y: gy, held: true }); await sleep(80);
    post("probe-pointer", { kind: "move", x: gx + 90, y: gy, held: true }); await sleep(150);
    cols = [...view.dom.querySelectorAll(".cols > .col")];
    const wa = cols[0].getBoundingClientRect().width, wb = cols[1].getBoundingClientRect().width;
    ok("the handle of a block does not stay behind where the block was", hadHandle && (!hb.hasAttribute("data-on") || Math.abs(hb.getBoundingClientRect().right - para("Right side").getBoundingClientRect().left + 2) < 3), [hadHandle, hb.hasAttribute("data-on"), hb.getBoundingClientRect().left, para("Right side").getBoundingClientRect().left]);
    ok("pulled: the columns follow at once, the file not yet", wa > a.width + 70 && wb < b.width - 70 && !/columns \d/.test(md()), [wa, a.width, wb, b.width]);
    post("probe-pointer", { kind: "up", x: gx + 90, y: gy }); await sleep(250);
    const m = /<!-- columns ([\d.]+):([\d.]+) -->/.exec(md());
    ok("let go: the widths are in the file, as shares of a hundred", !!m && Math.abs(+m[1] + +m[2] - 100) < 0.11 && +m[1] > 55, md().slice(0, 60));
    ok("… and the columns stay exactly as wide", Math.abs([...view.dom.querySelectorAll(".cols > .col")][0].getBoundingClientRect().width - wa) < 1, [[...view.dom.querySelectorAll(".cols > .col")][0].getBoundingClientRect().width, wa]);
    // pressed and let go where it was: nothing changes — the widths least of all
    post("probe-pointer", { kind: "move", x: gx + 90, y: gy }); await sleep(250);
    post("probe-pointer", { kind: "down", x: gx + 90, y: gy }); await sleep(80);
    post("probe-pointer", { kind: "move", x: gx + 91, y: gy, held: true }); await sleep(80);
    post("probe-pointer", { kind: "up", x: gx + 91, y: gy }); await sleep(250);
    ok("the grip pressed and hardly moved: the columns keep their widths", Math.abs([...view.dom.querySelectorAll(".cols > .col")][0].getBoundingClientRect().width - wa) < 3 && /<!-- columns [\d.]+:[\d.]+ -->/.test(md()), [[...view.dom.querySelectorAll(".cols > .col")][0].getBoundingClientRect().width, wa]);
    post("probe-pointer", { kind: "move", x: gx + 90, y: gy }); await sleep(250);
    grip.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
    await sleep(200);
    ok("a double click on the grip makes them alike again", md().includes("<!-- columns -->") && Math.abs([...view.dom.querySelectorAll(".cols > .col")][0].getBoundingClientRect().width - a.width) < 2, md().slice(0, 60));
    post("probe-pointer", { kind: "move", x: gx + 300, y: gy + 300 }); await sleep(300);

    // --- blocks dragged to the side (drag events made up, sent to what lies under the pointer)
    const h = document.querySelector(".blk-h"), line = document.querySelector(".blk-line");
    const drag = async (what, x, y) => {
      para(what).dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: para(what).getBoundingClientRect().left + 20, clientY: para(what).getBoundingClientRect().top + 6 }));
      await sleep(320); // (the handle comes when the pointer has rested on the block a moment)
      const dt = new DataTransfer(), hr = h.getBoundingClientRect();
      h.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, clientX: hr.left + 9, clientY: hr.top + 9, dataTransfer: dt }));
      // (held there for a few moves of the pointer: what the editor makes of them — nothing, the mark is not the note's)
      let tx = 0; const us = view.updateState; view.updateState = function (st) { tx++; return us.call(this, st); };
      for (let i = 0; i < 4; i++) { (document.elementFromPoint(x, y) || document.body).dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, clientX: x + (i % 2), clientY: y, dataTransfer: dt })); await sleep(25); }
      view.updateState = us;
      const lr = line.getBoundingClientRect(), dg = A.blocks.dragging(), shown = { tx, on: line.hasAttribute("data-on"), w: lr.width, h: lr.height, x: lr.left, over: A.blocks.over() && A.blocks.over().textContent.slice(0, 8), drag: dg && [dg.from, dg.to], under: (document.elementFromPoint(x, y) || {}).tagName, col: !!document.querySelector(".col-drop[data-on]") };
      (document.elementFromPoint(x, y) || document.body).dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
      h.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
      await sleep(250);
      return shown;
    };
    let t = para("Delta").getBoundingClientRect();
    let s = await drag("Gamma", t.right - 12, t.top + 6);
    ok("a block dragged to the right end of another: the two are a row", shape() === "Columns (Alpha | Right) Beta (Delta | Gamma)", shape());
    ok("… a line down its side showed where", s.on && s.h > 12 && s.w <= 3 && s.x > t.right, s);
    t = para("Beta").getBoundingClientRect();
    s = await drag("Gamma", view.dom.getBoundingClientRect().left + 8, t.top + 6);
    ok("to the very left of a block: before it — and the row it left is no row with one column", shape() === "Columns (Alpha | Right) (Gamma | Beta) Delta", shape());
    cols = [...view.dom.querySelectorAll(".cols")][0].querySelectorAll(".col");
    t = cols[1].getBoundingClientRect();
    s = await drag("Delta", t.right - 6, t.top + 6);
    ok("to the edge of a column: a new column of that row", shape() === "Columns (Alpha | Right | Delta) (Gamma | Beta)", shape());
    t = para("Alpha").getBoundingClientRect();
    s = await drag("Delta", t.left + 60, t.bottom - 2);
    ok("into a column, below a block of it: the column it left goes", shape() === "Columns (Alpha+Delta | Right) (Gamma | Beta)" && s.w > 40, [shape(), s]);
    para("Delta").dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: para("Delta").getBoundingClientRect().left + 20, clientY: para("Delta").getBoundingClientRect().top + 6 }));
    await sleep(200);
    ok("a block in a column has its own handle", h.hasAttribute("data-on") && A.blocks.over() === para("Delta") && h.getBoundingClientRect().height < 30, A.blocks.over() && A.blocks.over().textContent);

    // --- into a column: under a column shorter than the one beside it, between two of its blocks, into an empty one
    {
      const base = shape(), colR = (text) => para(text).closest(".col").getBoundingClientRect();
      let r = para("Right"), d = para("Delta").getBoundingClientRect(), c = colR("Right");
      s = await drag("Beta", c.left + 60, d.top + d.height / 2);
      ok("under a short column (beside a longer one's second block): into that column, at its end", shape() === "Columns (Alpha+Delta | Right+Beta) Gamma", shape());
      ok("… the line stood in that column, no wider than it, and the column was marked", s.on && s.col && s.x >= c.left - 2 && s.x + s.w <= c.right + 2 && s.h <= 3 && !view.dom.querySelector(".col.drop-col"), [s, c.left, c.right]);
      ok("… and the editor did nothing while it was held there (the mark is not a change of the note)", s.tx === 0, s.tx);
      undo(); await sleep(150);
      // … and a few pixels further down, under the row: the other of the two places there
      const rowB = view.dom.querySelector(".cols").getBoundingClientRect();
      c = colR("Alpha");
      s = await drag("Beta", rowB.left + 60, rowB.bottom + 3);
      ok("just under the row: under it, not in a column — the line as wide as the text, no column marked", shape() === "Columns (Alpha+Delta | Right) Beta Gamma" && s.on && !s.col && s.w > c.width + 40, [shape(), s]);
      undo(); await sleep(150);
      s = await drag("Beta", colR("Right").left + 60, para("Delta").getBoundingClientRect().top + 8);
      const al = para("Alpha").getBoundingClientRect(); d = para("Delta").getBoundingClientRect(); c = colR("Alpha");
      s = await drag("Gamma", al.left + 60, (al.bottom + d.top) / 2);
      ok("in the gap between two blocks of a column: between them", shape() === "Columns (Alpha+Gamma+Delta | Right+Beta)", shape());
      ok("… the line ended where the column does", s.on && s.x + s.w <= c.right + 2 && s.h <= 3, [s, c.right]);
      undo(); await sleep(150); undo(); await sleep(150);
      ok("(undone twice: as before)", shape() === base, shape());
      // a tile of the Insert panel pulled into a column
      {
        const tile = document.querySelector('#rpanel .rp-tile[draggable="true"]'), dt = new DataTransfer(), cR = colR("Right"), dd = para("Delta").getBoundingClientRect();
        const x = cR.left + 60, y = dd.top + dd.height / 2, pl = [...document.querySelectorAll(".blk-line")].find((l) => l !== line);
        tile.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, clientX: 5, clientY: 5, dataTransfer: dt }));
        document.elementFromPoint(x, y).dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
        const lr = pl.getBoundingClientRect(), marked = !!document.querySelector(".col-drop[data-on]");
        document.elementFromPoint(x, y).dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
        document.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
        await sleep(250);
        ok("a tile of the Insert panel dropped under a short column: into that column", shape() === "Columns (Alpha+Delta | Right+-) (Gamma | Beta)", shape());
        ok("… its line as wide as the column, the column marked while it was held there", pl.hasAttribute("data-on") === false && marked && lr.left >= cR.left - 2 && lr.right <= cR.right + 2 && !view.dom.querySelector(".col.drop-col"), [marked, lr.left, lr.right, cR.left, cR.right]);
        undo(); await sleep(200);
        ok("(undone: as before)", shape() === base, shape());
      }
      // an empty column: a cross in it under the pointer; a block dropped into it takes its place
      caret("Right side.");
      entry("columns.addRight").act(view);
      await sleep(200);
      const blank = [...view.dom.querySelector(".cols").querySelectorAll(".col")][2], br = blank.getBoundingClientRect(), cross = document.querySelector(".col-x");
      s = await drag("Beta", br.left + 30, br.top + br.height / 2);
      ok("a block dropped into an empty column: the column holds it, and nothing else", shape() === "Columns (Alpha+Delta | Right | Beta) Gamma", shape());
      undo(); await sleep(200);
      const again = [...view.dom.querySelector(".cols").querySelectorAll(".col")][2], ar = again.getBoundingClientRect();
      again.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: ar.left + 30, clientY: ar.top + ar.height / 2 }));
      await sleep(250);
      const xr = cross.getBoundingClientRect();
      ok("in an empty column, under the pointer: a cross at its right", cross.hasAttribute("data-on") && getComputedStyle(cross).visibility === "visible" && xr.right <= ar.right && xr.left > ar.left + ar.width / 2 && xr.top >= ar.top - 1 && xr.bottom <= ar.bottom + 1, [cross.hasAttribute("data-on"), xr.left, xr.top, ar.left, ar.right, ar.top, ar.bottom]);
      cross.click();
      await sleep(200);
      ok("the cross takes the column away", shape() === base && !cross.hasAttribute("data-on"), shape());
      para("Delta").dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: para("Delta").getBoundingClientRect().left + 20, clientY: para("Delta").getBoundingClientRect().top + 6 }));
      await sleep(350);
    }

    // --- handles beside blocks in a row (the real pointer)
    {
      const hh = document.querySelector(".blk-h"), grip2 = document.querySelector(".col-grip"), pmr = view.dom.getBoundingClientRect();
      const rr = para("Right").getBoundingClientRect(), al2 = para("Alpha").getBoundingClientRect(), rowEl = view.dom.querySelector(".cols"), rowR = rowEl.getBoundingClientRect();
      post("probe-pointer", { kind: "move", x: pmr.right + 90, y: rowR.bottom + 200 }); await sleep(500);
      post("probe-pointer", { kind: "move", x: rr.left - 30, y: rr.top + 10 }); await sleep(300);
      ok("in the gap's left part: the grip for the widths, no handle", grip2.hasAttribute("data-on") && !hh.hasAttribute("data-on"), [grip2.hasAttribute("data-on"), hh.hasAttribute("data-on")]);
      post("probe-pointer", { kind: "move", x: rr.left - 12, y: rr.top + 10 }); await sleep(300);
      ok("in the gap, at the first line of the next column's block: that block's handle, inside the gap", hh.hasAttribute("data-on") && A.blocks.over() === para("Right") && hh.getBoundingClientRect().left >= al2.right && hh.getBoundingClientRect().right <= rr.left, [A.blocks.over() && A.blocks.over().textContent.slice(0, 8), hh.getBoundingClientRect().left, rr.left]);
      post("probe-pointer", { kind: "move", x: pmr.left - 20, y: al2.top + 10 }); await sleep(300);
      ok("left of the row, near: the handle of the first column's block", hh.hasAttribute("data-on") && A.blocks.over() === para("Alpha"), A.blocks.over() && A.blocks.over().className);
      post("probe-pointer", { kind: "move", x: pmr.left - 60, y: al2.top + 10 }); await sleep(300);
      ok("further out: the handle of the row itself, standing further out", A.blocks.over() === rowEl && hh.getBoundingClientRect().left < pmr.left - 44, [A.blocks.over() && A.blocks.over().className, hh.getBoundingClientRect().left, pmr.left]);
      post("probe-pointer", { kind: "move", x: pmr.right + 90, y: rowR.bottom + 200 }); await sleep(500);
    }

    // --- in a column: the / menu's commands
    caret("Right side.");
    ok("in a column the menu has the column's commands", !!entry("columns.addLeft") && !!entry("columns.unwrap") && !entry("columns.n", 2));
    entry("columns.moveLeft").act(view);
    await sleep(150);
    ok("Move Column Left", shape() === "Columns (Right | Alpha+Delta) (Gamma | Beta)", shape());
    entry("columns.unwrap").act(view);
    await sleep(150);
    ok("Unwrap: one under the other again", shape() === "Columns Right Alpha Delta (Gamma | Beta)", shape());

    // --- blocks picked with Ctrl held, and a rectangle pulled inside a row (the real pointer)
    {
      const picked = () => A.blocks.picked(view.state).map((x) => x.node.textContent.split(" ")[0]).join("|");
      const mid = (text) => { const r = para(text).getBoundingClientRect(); return [r.left + 30, r.top + r.height / 2]; };
      const click = async (text, ctrl) => { const [x, y] = mid(text); post("probe-pointer", { kind: "move", x, y, ctrl }); await sleep(80); post("probe-pointer", { kind: "down", x, y, ctrl }); await sleep(50); post("probe-pointer", { kind: "up", x, y, ctrl }); await sleep(220); };
      const dragTo = (x, y) => post("probe-pointer", { kind: "move", x, y, held: true });
      await click("Right", true);
      ok("Ctrl+click on a block selects it", picked() === "Right" && view.hasFocus(), picked());
      await click("Delta", true);
      await click("Gamma", true);
      ok("… and further ones join it, wherever they stand (also in a column)", picked() === "Right|Delta|Gamma", picked());
      ok("the text between them is not selected", String(getSelection()).length === 0 || view.dom.classList.contains("has-blocksel"));
      const hd = document.querySelector(".blk-h");
      post("probe-pointer", { kind: "move", x: mid("Delta")[0] + 40, y: mid("Delta")[1] }); await sleep(300);
      ok("over one of them: its handle, which takes them all", hd.hasAttribute("data-on") && hd.hasAttribute("data-group") && hd.hasAttribute("data-apart") && hd.getBoundingClientRect().height < 30 && (A.blocks.groupEls(view.state) || []).length === 3, [hd.hasAttribute("data-group"), hd.getBoundingClientRect().height]);
      await click("Delta", true);
      ok("Ctrl+click on one of them lets it go", picked() === "Right|Gamma", picked());
      await click("Alpha", false);
      ok("a plain click puts the caret there and lets them all go", picked() === "" && view.state.selection.$from.parent.textContent.startsWith("Alpha"), picked());

      // a rectangle from beside the row into one of its columns
      const row = view.dom.querySelector(".cols").getBoundingClientRect(), g = para("Gamma").getBoundingClientRect(), bb = para("Beta").getBoundingClientRect(), pmr = view.dom.getBoundingClientRect();
      post("probe-pointer", { kind: "down", x: pmr.right + 50, y: bb.top + 2 }); await sleep(60);
      dragTo(pmr.right + 30, bb.top + 6); await sleep(60);
      dragTo(bb.left + 40, bb.bottom - 3); await sleep(150);
      ok("a rectangle pulled into a row takes the blocks of the column it reaches", picked() === "Beta", picked());
      dragTo(g.left + 40, g.bottom - 3); await sleep(150);
      ok("… pulled on over the next column, all the row holds: the row itself", A.blocks.picked(view.state).map((x) => x.node.type.name).join() === "columns" && !!view.dom.querySelector(".cols.blk-row"), picked());
      { // … shown as anywhere: each block of its columns a field of its own, the row itself none
        const rowEl2 = view.dom.querySelector(".cols.blk-row"), inner = [...rowEl2.querySelectorAll(".col > .blk-sel")], blocksIn = [...rowEl2.querySelectorAll(".col > *")];
        const tint = getComputedStyle(inner[0] || rowEl2).backgroundColor, rs = getComputedStyle(rowEl2);
        ok("… its blocks wear the fields, each its own, with room between them; the row none", inner.length === blocksIn.length && inner.length >= 2 && !rowEl2.classList.contains("blk-sel") && rs.backgroundColor !== tint && rs.boxShadow === "none" && inner.every((b, i) => !i || b.parentElement !== inner[i - 1].parentElement || b.getBoundingClientRect().top - inner[i - 1].getBoundingClientRect().bottom >= 6), [inner.length, blocksIn.length, rs.backgroundColor, tint, rs.boxShadow]);
      }
      const al = para("Alpha").getBoundingClientRect();
      dragTo(g.left + 40, al.top + 4); await sleep(150);
      ok("… pulled on over other blocks: those, and the row as a whole", picked().split("|").length >= 3 && !!view.dom.querySelector(".cols.blk-row"), picked());
      post("probe-pointer", { kind: "up", x: g.left + 40, y: al.top + 4 }); await sleep(250);
      await click("Alpha", false);

      // whole columns picked and dragged stay columns
      {
        for (const t of ["Gamma", "Beta"]) A.blocks.toggle(view, view.posAtDOM(para(t), 0) - 1);
        ok("all a row holds picked: the row itself is what is selected", A.blocks.picked(view.state).map((x) => x.node.type.name).join() === "columns", A.blocks.picked(view.state).map((x) => x.node.type.name));
        const h2 = document.querySelector(".blk-h"), dt = new DataTransfer(), first = para("Right").getBoundingClientRect();
        para("Gamma").dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: para("Gamma").getBoundingClientRect().left + 20, clientY: para("Gamma").getBoundingClientRect().top + 6 }));
        await sleep(200);
        const hr = h2.getBoundingClientRect();
        h2.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, clientX: hr.left + 9, clientY: hr.top + 9, dataTransfer: dt }));
        const x = first.left + 120, y = first.top + 2;
        (document.elementFromPoint(x, y) || document.body).dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
        (document.elementFromPoint(x, y) || document.body).dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
        h2.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
        await sleep(250);
        ok("dragged above another block, it is still a row of columns", shape() === "Columns (Gamma | Beta) Right Alpha Delta", shape());
        undo(); await sleep(200);
        await click("Alpha", false);
      }
      // a rectangle begun between two blocks, where no text is
      const dl = para("Delta").getBoundingClientRect(), gapY = (al.bottom + dl.top) / 2;
      post("probe-pointer", { kind: "move", x: al.left + 200, y: gapY }); await sleep(80);
      post("probe-pointer", { kind: "down", x: al.left + 200, y: gapY }); await sleep(60);
      dragTo(al.left + 215, gapY + 8); await sleep(60);
      dragTo(al.left + 260, dl.bottom - 4); await sleep(150);
      ok("pressed between two blocks and pulled: a rectangle there too, taking blocks", document.querySelector(".blk-band").hasAttribute("data-on") && picked() === "Delta", [picked(), document.elementFromPoint(al.left + 200, gapY).className]);
      post("probe-pointer", { kind: "up", x: al.left + 260, y: dl.bottom - 4 }); await sleep(250);
      post("probe-pointer", { kind: "down", x: al.left + 200, y: gapY }); await sleep(60);
      post("probe-pointer", { kind: "up", x: al.left + 200, y: gapY }); await sleep(250);
      ok("a click between two blocks puts the caret into the text, as before", picked() === "" && view.state.selection.empty && view.hasFocus());
    }

    // --- a right click in a column: its commands, and the whole row deleted from there
    {
      const el = para("Gamma"), r = el.getBoundingClientRect(), menu = document.getElementById("actmenu"), sub = document.getElementById("actsub");
      el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 12, clientY: r.top + r.height / 2 }));
      await sleep(300);
      const item = (m, label) => [...m.querySelectorAll(".menu-item")].find((b) => b.querySelector(".menu-label").textContent === label);
      ok("a right click in a column: the menu has Columns", menu.hasAttribute("data-open") && !!item(menu, "Columns"), [...menu.querySelectorAll(".menu-label")].map((x) => x.textContent));
      item(menu, "Columns").dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
      await sleep(350);
      ok("… with what can be done with them", sub.hasAttribute("data-open") && !!item(sub, "Remove Column") && !!item(sub, "Unwrap Columns") && !!item(sub, "Delete Columns"), [...sub.querySelectorAll(".menu-label")].map((x) => x.textContent));
      const before = shape();
      item(sub, "Delete Columns").click();
      await sleep(400);
      ok("Delete Columns: the row is gone, with all it held", before.includes("(Gamma | Beta)") && !shape().includes("Gamma") && !view.dom.querySelector(".cols"), shape());
      undo(); await sleep(200);
      ok("… and one undo brings it back", shape() === before, shape());
    }
    out("shot", {});
    await sleep(1500); // screenshot
    for (let i = 0; i < 30 && md() !== original; i++) undo();
    ok("all of it undone", md() === original, md().slice(0, 120));
    for (let i = 0; i < 4; i++) view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    await sleep(1100);
    o.saved = md();
  } catch (e) { o.error = String(e && (e.message + "\n" + e.stack) || e); }
  out("columns", o);
})();
