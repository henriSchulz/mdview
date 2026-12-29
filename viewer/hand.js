/* mdview, the page — the hand: a finger, where the system does not say the screen is touched (Henri, 2026-10-24: the
 * application on Linux, with the fingers of a tablet that shows the Mac — mac-cast — on a touch screen of its own).
 * WebKitGTK, the web view of the application on Linux, tells of fingers as pointers of their own (pointerType "touch"), but
 * - says the pointer is a fine one (`pointer: coarse` does not hold): what a finger presses is a mouse's size. While the hand
 *   is a finger, `<html data-finger>` says so, and what is pressed on a whiteboard and over a PDF is a finger's size
 *   (board.css, pdfview.css), and the note has the iPad's bars instead of menus (viewer/touch.js). A finger sets it; a wheel
 *   turned or a touchpad's two fingers moved (no finger on the screen, none a moment before: WebKitGTK scrolls under a finger
 *   with wheels of its own), or a mouse's press, take it away.
 * - makes up a mouse after every tap: a mouse that moves to where the finger was, comes down and goes up — after it, as
 *   pointer events of a mouse (WebKitGTK alone: Chromium and Safari send only the older mouse events, which stay). Taken
 *   for a mouse's, the whiteboard would have done the tap a second time and the page would think the hand a mouse. They are
 *   not passed on; the click after them is.
 * - makes a held finger a mouse's right click where it is (its long press): a right button pressed, then "contextmenu".
 *   That press takes the finger away from nothing: the menu it opens is the finger's (the edit menu, viewer/touch.js).
 * - makes the whole page larger under two fingers (its own gesture) where the page does not take them: they are taken
 *   (a whiteboard, a PDF move and size what they show themselves: board/pointer.js, pdfview.js).
 * dev/rig.sh gtktouch tries it in WebKitGTK with a touch screen.
 * WebKit on the Mac, under an iPad that is the Mac's screen (ipad-cast): the cast makes a mouse's click of a finger's tap, a
 * mouse's drag of a finger held and moved, a right click of one held and let go, a trackpad's scroll of one that moves. The
 * macOS shell knows which events are the cast's and gives the "mouse" there the kind "touch" before this file hears it, a
 * wheel too (FilesWebView.swift: __mdTold) — Henri, 2026-11-20: the touch optimizations "wirken in der mdview macos native app
 * nicht". So a finger there is a finger here, and its scroll keeps the hand one.
 *
 * What stands in the window is sized by the device, never by the hand (docs/BUGS.md 76): `<html data-touch>` says the
 * window is laid out for a finger — larger targets, a tab's cross on the chosen tab, a row's "…", the sidebar pulled from
 * the edge. It holds where the system says the pointer is a coarse one, and in the application while the desktop is in
 * tablet mode (Velum's settings, "tablet": the host writes it on <html> and hands a change to setTheme), and in the macOS
 * application while the window stands on an iPad's screen (ipad-cast: `<html data-touch-screen>`, written by the host and
 * changed by setScreen as the window goes to another screen). An iPad, and the application in tablet mode, have the iPad's
 * layout over it (`<html data-ipad>`: viewer/tablet.js, viewer/tablet.css); the macOS application that shows that layout on
 * an iPad's screen does without the finger's sizes. */
"use strict";
(() => {
  const root = document.documentElement;
  // the engine, not the host: the application on Linux, and the web app in a WebKitGTK browser (Epiphany)
  const GTK = /\bLinux\b/.test(navigator.userAgent) && /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Android/.test(navigator.userAgent);

  const down = new Set(); // fingers on the screen
  let lifted = null; // where and when the last finger left it
  const finger = (on) => { if (on !== root.hasAttribute("data-finger")) root.toggleAttribute("data-finger", on); };
  const presses = []; // where fingers came down of late (a held one gets a right click of WebKitGTK's own there)
  addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch") return;
    down.add(e.pointerId); finger(true);
    presses.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
    if (presses.length > 4) presses.shift();
  }, true);
  for (const type of ["pointerup", "pointercancel"]) addEventListener(type, (e) => { if (e.pointerType === "touch" && down.delete(e.pointerId)) lifted = { t: e.timeStamp, x: e.clientX, y: e.clientY }; }, true);
  addEventListener("wheel", (e) => {
    if (e.pointerType === "touch") return finger(true); // (a finger's scroll, said so by the macOS shell: an iPad's over ipad-cast)
    if (!e.ctrlKey && !down.size && (!lifted || e.timeStamp - lifted.t > 1500)) finger(false);
  }, { capture: true, passive: true });
  // the mouse made up after a tap (WebKitGTK): where the finger left, at once after it
  const madeUp = (e) => e.pointerType === "mouse" && !!lifted && e.timeStamp - lifted.t < 600 && Math.hypot(e.clientX - lifted.x, e.clientY - lifted.y) < 24;
  // the right click WebKitGTK makes of a held finger (its long press): a mouse's right button where a finger came down a
  // moment before — then the "contextmenu" (Henri, 2026-11-09: the edit menu under a held finger, viewer/touch.js)
  const heldPress = (e) => GTK && e.pointerType === "mouse" && e.button === 2 && presses.some((p) => e.timeStamp - p.t < 3000 && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 24);
  // a mouse's own press (or a touchpad's) takes it away too: the menus are back (viewer/touch.js). (On the Mac a finger of the
  // cast and the mouse are one pointer: a mouse's press says no finger is down — one whose lift a menu took is not.)
  addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && window.__mdTold) down.clear();
    if (e.pointerType === "mouse" && !down.size && !(GTK && madeUp(e)) && !heldPress(e)) finger(false);
  }, true);

  // the window laid out for a finger: a coarse pointer, the desktop's tablet mode, or an iPad's screen under the window (the host's)
  const coarse = typeof matchMedia === "function" ? matchMedia("(pointer: coarse)") : null;
  let tablet = root.hasAttribute("data-touch");
  const sized = () => {
    const on = tablet || !!(coarse && coarse.matches) || (root.hasAttribute("data-touch-screen") && !root.hasAttribute("data-ipad"));
    if (on !== root.hasAttribute("data-touch")) { root.toggleAttribute("data-touch", on); dispatchEvent(new Event("mdtouch")); }
  };
  sized();
  if (coarse && coarse.addEventListener) coarse.addEventListener("change", sized);
  new MutationObserver(sized).observe(root, { attributes: true, attributeFilter: ["data-ipad"] }); // (the application's iPad layout comes and goes: viewer/tablet.js)
  const setTablet = (on) => { tablet = !!on; sized(); };
  const setScreen = (on) => { root.toggleAttribute("data-touch-screen", !!on); sized(); };

  window.MdHand = { GTK, down: () => down.size, heldPress, touch: () => root.hasAttribute("data-touch"), setTablet, setScreen };

  /* The desktop's keyboard (Velum's, in tablet mode) takes the foot of the screen for itself: the window grows shorter under
   * it. Where the caret was then is kept in sight — it would stand under the keyboard, and the next letter typed blind. */
  let tall = innerHeight;
  addEventListener("resize", () => {
    const was = tall; tall = innerHeight;
    if (!root.hasAttribute("data-touch") || tall >= was) return;
    const el = document.activeElement;
    if (!el || !(el.isContentEditable || /^(INPUT|TEXTAREA)$/.test(el.tagName))) return;
    requestAnimationFrame(() => {
      let r = null;
      const sel = getSelection();
      if (el.isContentEditable && sel && sel.rangeCount) { const rs = sel.getRangeAt(0).getClientRects(); r = rs.length ? rs[rs.length - 1] : null; }
      if (!r || !r.height) r = el.isContentEditable ? null : el.getBoundingClientRect();
      if (!r) return;
      const over = r.bottom + 24 - innerHeight;
      if (over <= 0) return;
      let box = el;
      while (box && box !== document.body && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      (box && box !== document.body ? box : document.scrollingElement).scrollBy({ top: over });
    });
  });
  if (!GTK) return;
  for (const type of ["pointerover", "pointerenter", "pointermove", "pointerdown", "pointerup", "pointerout", "pointerleave"]) addEventListener(type, (e) => { if (madeUp(e)) e.stopImmediatePropagation(); }, true);
  // two fingers: the page's, never the web view's zoom of the whole
  for (const type of ["touchstart", "touchmove"]) addEventListener(type, (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { capture: true, passive: false });
})();
