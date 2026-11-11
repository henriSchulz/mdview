/* Development probe (rig.sh touchmode): the window laid out for a finger in the desktop's tablet mode (docs/BUGS.md 116),
 * with the iPad's layout (69; viewer/tablet.js). The rig starts the app with MDVIEW_TOUCH=1, as Velum's settings would say
 * "tablet": true. No sidebar and no tabs, the buttons in the corners, All Notes and back, the pencil; the mode switched off
 * (the sidebar and the tabs back, the mouse's sizes) and on again through setTheme; the application's edit menu kept; no
 * sidebar from the left edge, and two fingers drawn sideways for back and forward. The touches are made up here (events with their touches put on them): that WebKitGTK hands a
 * real touch screen's touches to the page as such is `rig.sh gtktouch`'s. */
(async () => {
  const out = (name, x) => window.MdHost.post(JSON.stringify({ type: "probe", name, text: JSON.stringify(x) }));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const root = document.documentElement, body = document.body;
  const o = { steps: [] };
  const ok = (label, good, detail) => o.steps.push((good ? "ok   " : "FAIL ") + label + (good || detail === undefined ? "" : "  (" + JSON.stringify(detail) + ")"));
  let last = body;
  const touch = (type, pts, at) => {
    const el = at || (pts.length ? document.elementFromPoint(pts[0][0], pts[0][1]) : last) || body;
    last = el;
    const list = type === "touchend" ? [] : pts.map(([x, y], i) => ({ identifier: i, clientX: x, clientY: y, target: el }));
    const ev = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(ev, "touches", { value: list });
    el.dispatchEvent(ev);
  };
  const box = (sel) => { const el = [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().width > 0); if (!el) return null; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return { w: Math.round(r.width), h: Math.round(r.height), shown: cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0.5 }; };
  try {
    await document.fonts.ready; await sleep(1200);
    ok("the window is laid out for a finger (data-touch), as the iPad's (data-ipad)", root.hasAttribute("data-touch") && root.hasAttribute("data-ipad"));
    window.MdHost.post(JSON.stringify({ type: "note", path: window.MdView.core.folder.root + "/a.md" }));
    await sleep(1500);
    window.MdHost.post(JSON.stringify({ type: "note", path: window.MdView.core.folder.root + "/b.md" }));
    await sleep(1500);
    const at = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), right: Math.round(root.clientWidth - r.right), bottom: Math.round(root.clientHeight - r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
    const gone = (sel) => { const el = document.querySelector(sel); return !el || getComputedStyle(el).display === "none"; };
    ok("the window is a wide one (the iPad's layout is not a narrow window's)", innerWidth >= 761 && innerHeight >= 600, [innerWidth, innerHeight]);
    ok("no sidebar and no tabs", gone("#sidebar") && gone("#tabs") && body.dataset.sidebar === "closed", body.dataset.sidebar);
    const all = at("#ipad-nav .ip-all"), bar = at("#toolbar"), tools = at("#ipad-tools");
    ok("All Notes' button of four parts at the top left", !!all && all.x <= 24 && all.y <= 24 && all.w === 44, all);
    ok("the toolbar at the top right", !!bar && bar.right <= 24 && bar.y <= 24 && bar.h === 44, bar);
    ok("the history and the pencil at the bottom left", !!tools && tools.x <= 24 && tools.bottom <= 30 && tools.h === 44, tools);
    ok("the modes' segments are the pencil's", gone("#toolbar .seg"));
    out("ipad", {}); await sleep(4000); // (rig.sh takes its picture: the last of five, a moment after)
    document.querySelector("#ipad-nav .ip-all").click(); await sleep(1200);
    ok("the button goes to All Notes, the note's tile there", body.hasAttribute("data-overview") && !!document.querySelector("#overview .ov-item[aria-current]"));
    out("all", {}); await sleep(4000);
    document.querySelector("#ipad-nav .ip-all").click(); await sleep(1200);
    ok("… and back to the note", !body.hasAttribute("data-overview") && window.MdView.core.current && window.MdView.core.current.name === "b.md");
    document.querySelector('#ipad-tools [data-ip="write"]').click(); await sleep(1200);
    const rail = at("#rrail");
    ok("the pencil writes: the active mode, its rail at the bottom right", window.MdPage.mode === "active" && !!rail && rail.right <= 24 + (body.hasAttribute("data-ai") ? 54 : 0) && rail.bottom <= 30, rail); // (beside the AI button, there in the application)
    // (the hand stays the application's: a field held has the app's own edit menu — an iPad's browser has Safari's — docs/BUGS.md 115)
    ok("a field has the application's edit menu", !!(window.MdPage.tiles && window.MdPage.tiles.textAt(document.getElementById("find-input"), 0, 0)));
    document.querySelector('#ipad-tools [data-ip="write"]').click(); await sleep(800);

    window.MdPage.showSidebar(true, false); await sleep(400);
    ok("the sidebar asked for (a key, the host): kept shut while the mode lasts", body.dataset.sidebar === "closed" && gone("#sidebar"), body.dataset.sidebar);
    const css = document.getElementById("theme").textContent, mode = body.dataset.mode;
    window.MdView.setTheme(css, mode, false); await sleep(600);
    const tb2 = box("#toolbar button"), tab = box('.tab[aria-selected="true"]');
    ok("tablet mode off: the window a mouse's again — no data-touch, no data-ipad", !root.hasAttribute("data-touch") && !root.hasAttribute("data-ipad") && !!tb2 && tb2.h < 40, tb2);
    ok("… the sidebar open, as it was asked for, the tabs there", body.dataset.sidebar === "open" && !gone("#sidebar") && !!tab && tab.shown, [body.dataset.sidebar, tab]);
    ok("… the corners' buttons gone", gone("#ipad-nav") && gone("#ipad-tools"));
    window.MdView.setTheme(css, mode, true); await sleep(600);
    ok("tablet mode on again: the iPad's layout, the sidebar shut", root.hasAttribute("data-ipad") && gone("#sidebar") && gone("#tabs") && body.dataset.sidebar === "closed" && !!at("#ipad-nav .ip-all").w, body.dataset.sidebar);

    // no sidebar from the left edge: there is none (All Notes is the way to the other notes)
    const y = Math.round(innerHeight / 2);
    touch("touchstart", [[4, y]]); touch("touchmove", [[30, y]]); touch("touchmove", [[70, y]]); touch("touchend", []);
    await sleep(500);
    ok("a finger drawn in from the left edge brings no sidebar", body.dataset.sidebar === "closed", body.dataset.sidebar);

    // two fingers sideways: back and forward
    const went = [], navGo = window.MdPage.navGo;
    window.MdPage.navGo = (d) => { went.push(d); return true; };
    const two = (dx) => { const cx = Math.round(innerWidth / 2); touch("touchstart", [[cx - 40, y], [cx + 40, y]]); for (let i = 1; i <= 6; i++) touch("touchmove", [[cx - 40 + dx * i / 6, y], [cx + 40 + dx * i / 6, y]]); };
    two(140); await sleep(50);
    const nav = document.getElementById("swipenav");
    out("chevron", {}); await sleep(1200);
    ok("the chevron is out, full, on the left", !!nav && nav.hasAttribute("data-on") && nav.hasAttribute("data-full") && nav.dataset.side === "left");
    touch("touchend", []); await sleep(300);
    two(-140); touch("touchend", []); await sleep(300);
    two(50); touch("touchend", []); await sleep(300);
    ok("drawn right goes back, left forward; a short way nothing", JSON.stringify(went) === "[-1,1]", went);
    ok("the chevron has gone", !nav.hasAttribute("data-on"));
    window.MdPage.navGo = navGo;
  } catch (e) { o.error = String(e && e.stack || e); }
  out("touchmode", o);
})();
