// Search (viewer/search.js): Ctrl+K in a folder window on the desktop. The shell hands over the notes that have every word
// (search.rs); the page takes them apart into the blocks the reading view draws and opens a note at the line of the block.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { loadPage } from "./harness.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const opened = [];
after(() => { for (const w of opened) w.close(); });

const NOTE = "---\ntitle: Dini\n---\n# Dini's theorem\n\nIntro without the word.\n\n## Proof\n\nThe **uniform** limit holds.\n\n- an item\n- [ ] redo the uniform proof\n- [x] done\n\n> [!note] Uniform\n> callout text\n\n```js\nconst uniform = 1;\n```\n";
const OTHER = "# Sheet\n\nNothing here but the word UNIFORM in capitals.\n";

async function page(desktop = true) {
  const posted = [];
  const w = await loadPage([], (win) => { if (desktop) win.__TAURI_INTERNALS__ = {}; win.MdHost = { post: (m) => posted.push(JSON.parse(m)) }; win.Element.prototype.scrollIntoView = () => {}; });
  opened.push(w);
  w.matchMedia = (q) => ({ matches: /reduce/.test(q), addEventListener() {} });
  w.MdView.render({ name: "a.md", path: "/x/a.md", text: "# A\n\nbody\n", links: {}, base: "file:///x/" });
  await sleep(30);
  const notes = [{ name: "dini.md", path: "/x/dini.md", real: "/x/dini.md", mtime: 2, opened: 1 }, { name: "sheet.md", path: "/x/sub/sheet.md", real: "/x/sub/sheet.md", mtime: 1 }];
  w.MdView.setFolder({ root: "/x", name: "x", tree: { name: "x", path: "/x", dirs: [{ name: "sub", path: "/x/sub", dirs: [], notes: [notes[1]] }], notes: [notes[0], { name: "a.md", path: "/x/a.md", real: "/x/a.md" }] } });
  await sleep(50);
  return { w, P: w.MdPage, posted, box: w.document.getElementById("search") };
}
const key = (w, el, k, more = {}) => el.dispatchEvent(new w.KeyboardEvent("keydown", { key: k, bubbles: true, ...more }));
async function ask(w, posted, q, answer) {
  const input = w.document.querySelector("#search input");
  input.value = q;
  input.dispatchEvent(new w.Event("input", { bubbles: true }));
  await sleep(150);
  const asked = posted.filter((m) => m.type === "search").pop();
  assert.equal(asked.q, q);
  w.MdView.searchResults(asked.id, answer);
  await sleep(30);
}
const rows = (box) => [...box.querySelectorAll(".sr-list .sr-h, .sr-list .sr-row")]
  .map((r) => (r.classList.contains("sr-h") ? "# " + r.textContent : [...r.children].map((c) => c.textContent.trim()).filter(Boolean).join(" ")).replace(/\s+/g, " "));

test("Ctrl+K in a folder window on the desktop opens Search, and the shell reads the notes at once", async () => {
  const { w, P, posted, box } = await page();
  key(w, w.document.body, "k", { ctrlKey: true });
  assert.ok(box.hasAttribute("data-open"));
  assert.ok(!w.document.getElementById("palette").hasAttribute("data-open"));
  assert.deepEqual(posted.filter((m) => m.type === "search").map((m) => m.q), [""]);
  assert.deepEqual(rows(box).slice(0, 2), ["# Recent", "dini x"]); // (the one opened last first)
  key(w, box.querySelector("input"), "Escape");
  assert.ok(!box.hasAttribute("data-open"));
  assert.ok(P.searchHere());
});

test("the notes found are taken apart into the blocks the reading view draws; each block has every word", async () => {
  const { w, P, posted, box } = await page();
  P.openPalette();
  await ask(w, posted, "uniform", { notes: [{ path: "/x/dini.md", text: NOTE, mtime: 2 }, { path: "/x/sub/sheet.md", text: OTHER, mtime: 1 }], found: 2 });
  const all = rows(box);
  assert.deepEqual(all.slice(0, 3), ["# Notes", "dini The uniform limit holds.", "sheet …but the word UNIFORM in capitals."]); // (a line cut so that the word shows)
  P.closeSearch(); P.openSearch();
  key(w, box.querySelector("input"), "Tab"); key(w, box.querySelector("input"), "Tab"); // (All → Notes → Blocks)
  await ask(w, posted, "uniform", { notes: [{ path: "/x/dini.md", text: NOTE, mtime: 2 }, { path: "/x/sub/sheet.md", text: OTHER, mtime: 1 }], found: 2 });
  const blocks = rows(box);
  assert.equal(blocks[0], "# Blocks");
  assert.equal(blocks.length, 1 + 5, blocks.join("\n")); // a paragraph, a task, the callout, the code (dini), the paragraph (sheet)
  assert.ok(blocks.some((r) => r === "dini › Proof redo the uniform proof"), blocks.join("\n"));
  assert.ok(!blocks.some((r) => /an item|Intro/.test(r)));
  assert.match(box.querySelector(".sr-seg [data-scope=blocks] i").textContent, /^5$/);
  // the words marked in the row
  assert.equal(box.querySelector(".sr-row.hl mark").textContent.toLowerCase(), "uniform");
  // the note's name as its first heading is the note, not a block of it; words that stand apart are no block
  await ask(w, posted, "sheet", { notes: [{ path: "/x/sub/sheet.md", text: OTHER, mtime: 1 }], found: 1 });
  assert.deepEqual(rows(box), []);
  assert.match(box.querySelector(".sr-none").textContent, /No single block has all of/);
});

test("Enter opens the note at the line of the block (Ctrl+Enter in a new tab); the note on screen only goes there", async () => {
  const { w, P, posted, box } = await page();
  P.openSearch();
  key(w, box.querySelector("input"), "Tab"); key(w, box.querySelector("input"), "Tab");
  await ask(w, posted, "redo uniform", { notes: [{ path: "/x/dini.md", text: NOTE, mtime: 2 }], found: 1 });
  assert.deepEqual(rows(box), ["# Blocks", "dini › Proof redo the uniform proof"]);
  key(w, box.querySelector("input"), "Enter", { ctrlKey: true });
  const open = posted.filter((m) => m.type === "note").pop();
  // (line 12 of the file, counted from 0 — as the reading view's data-line has it, the properties above included)
  assert.deepEqual(open, { type: "note", path: "/x/dini.md", tab: true, fragment: "^line=12" });
  assert.equal(NOTE.split("\n")[12], "- [ ] redo the uniform proof");
  assert.ok(!box.hasAttribute("data-open"));
  // the note on screen: nothing is asked of the shell
  P.openSearch();
  await ask(w, posted, "body", { notes: [{ path: "/x/a.md", text: "# A\n\nbody\n", mtime: 3 }], found: 1 });
  const before = posted.length;
  key(w, box.querySelector("input"), "ArrowDown");
  key(w, box.querySelector("input"), "Enter");
  assert.equal(posted.slice(before).filter((m) => m.type === "note").length, 0);
});

test("the note at the right is drawn with each block's line, scrolled to the one found, the words marked", async () => {
  const { w, P, posted, box } = await page();
  P.openSearch();
  await ask(w, posted, "redo uniform", { notes: [{ path: "/x/dini.md", text: NOTE, mtime: 2 }], found: 1 });
  key(w, box.querySelector("input"), "ArrowDown"); // (from the note to its block)
  await sleep(50);
  const at = box.querySelector(".sr-doc .sr-at");
  assert.ok(at, box.querySelector(".sr-doc").innerHTML.slice(0, 300));
  assert.match(at.textContent, /redo the uniform proof/);
  assert.equal(box.querySelector(".sr-doc input[data-line]"), null); // (a box in the look inside is no box of the note on screen)
  assert.equal(box.querySelector(".sr-where").textContent, "dini");
  const marks = [...box.querySelectorAll(".sr-doc mark")].map((m) => m.textContent.toLowerCase());
  assert.ok(marks.includes("redo") && marks.includes("uniform") && marks.every((m) => m === "redo" || m === "uniform"), marks.join());
});

test("a letter alone is marked as elements in the copy, and no more than 400 times (#58: as highlights, seconds a frame)", async () => {
  const { w, P, posted, box } = await page();
  P.openSearch();
  const many = "# Many\n\n" + Array.from({ length: 60 }, () => "mmmmm mmmmm mmmmm mmmmm mmmmm").join("\n\n") + "\n";
  await ask(w, posted, "m", { notes: [{ path: "/x/many.md", text: many, mtime: 5 }], found: 1 });
  await sleep(50);
  assert.equal(box.querySelector(".sr-where").textContent, "many");
  assert.equal(box.querySelectorAll(".sr-doc mark").length, 400);
  assert.ok(!w.CSS || !w.CSS.highlights || !w.CSS.highlights.has("search-hit"));
});

test("an answer to an earlier question is not drawn over the later one", async () => {
  const { w, P, posted, box } = await page();
  P.openSearch();
  const input = box.querySelector("input");
  input.value = "uni"; input.dispatchEvent(new w.Event("input")); await sleep(150);
  const first = posted.filter((m) => m.type === "search").pop();
  input.value = "uniform"; input.dispatchEvent(new w.Event("input")); await sleep(150);
  w.MdView.searchResults(first.id, { notes: [{ path: "/x/sub/sheet.md", text: OTHER, mtime: 1 }], found: 1 });
  await sleep(20);
  assert.deepEqual(rows(box).slice(0, 2), ["# Recent", "dini x"]);
});

test("in the browser Ctrl+K stays Go to: nothing is asked of a host that has no search", async () => {
  const { w, P, posted, box } = await page(false);
  assert.ok(!P.searchHere());
  P.openPalette();
  assert.ok(!box.hasAttribute("data-open"));
  assert.equal(posted.filter((m) => m.type === "search").length, 0);
});

test("Match case and Whole word (#70): Search asks the shell with them and counts only such matches", async () => {
  const { w, P, posted, box } = await page();
  P.openSearch();
  const press = (k) => box.querySelector(`[data-match=${k}]`).dispatchEvent(new w.MouseEvent("mousedown", { bubbles: true }));
  const text = "# T\n\nuniform here.\n\nUniform there.\n\nnonuniform too.\n";
  const answer = { notes: [{ path: "/x/dini.md", text, mtime: 1 }], found: 1 };
  const subs = () => rows(box).slice(rows(box).indexOf("# Blocks") + 1, rows(box).indexOf("# Commands"));
  await ask(w, posted, "uniform", answer);
  assert.equal(subs().length, 3);
  press("exact"); press("word");
  assert.equal(box.querySelector("[data-match=word]").getAttribute("aria-pressed"), "true");
  await ask(w, posted, "uniform", answer);
  const asked = posted.filter((m) => m.type === "search").pop();
  assert.deepEqual([asked.exact, asked.word], [true, true]);
  assert.deepEqual(subs(), ["dini › T uniform here."]);
  assert.equal(w.document.querySelector("#findbar [data-match=exact]").getAttribute("aria-pressed"), "true"); // (one choice for both)
});

test("Match case and Whole word (#70) in Find: a word cut into several text nodes is still one word", async () => {
  const { w, P } = await page(false);
  w.Range.prototype.getBoundingClientRect = () => ({ top: 100, bottom: 110 });
  w.MdView.render({ name: "a.md", path: "/x/a.md", text: "# A\n\nmake Make cmake make**file**\n", links: {}, base: "file:///x/" });
  await sleep(30);
  P.openFind();
  P.findInput.value = "make";
  const count = () => { P.runFind("make"); return w.document.getElementById("find-count").textContent; };
  assert.equal(count(), "1 of 4");
  P.setMatch("word", true);
  assert.equal(count(), "1 of 2");
  P.setMatch("exact", true);
  assert.equal(count(), "1 of 1");
});

test("a press in Search does not close it: a result is opened by a click (Go to's press-beside took it for itself)", async () => {
  const { w, P, posted, box } = await page();
  P.openSearch();
  await ask(w, posted, "uniform", { notes: [{ path: "/x/dini.md", text: NOTE, mtime: 2 }], found: 1 });
  const row = box.querySelector(".sr-row");
  row.dispatchEvent(new w.MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  assert.ok(box.hasAttribute("data-open"));
  row.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  assert.equal(posted.filter((m) => m.type === "note").length, 1);
});

test("AI (#71): the blocks are chosen by their words, and Enter lists those the model names", async () => {
  const { w, P, posted, box } = await page();
  P.openSearch();
  const tab = () => key(w, box.querySelector("input"), "Tab");
  tab(); tab(); tab();
  const all = posted.filter((m) => m.type === "search").pop();
  assert.equal(all.all, true);
  w.MdView.searchResults(all.id, { notes: [{ path: "/x/dini.md", text: "# Server\n\nStart it like this:\n\n```sh\nnpm run dev\n```\n\nSomething about bananas.\n" }], found: 1 });
  const input = box.querySelector("input");
  input.value = "how do I start the server?";
  input.dispatchEvent(new w.Event("input", { bubbles: true }));
  await sleep(150);
  assert.ok(!posted.some((m) => m.type === "ai-ask"), "typing asks no model");
  assert.ok([...box.querySelectorAll(".sr-card .sr-block")].some((x) => /npm run dev/.test(x.textContent)), "the command beside the words is a candidate");
  key(w, input, "Enter");
  const asked = () => posted.filter((m) => m.type === "ai-ask").pop();
  assert.equal(asked().channel, "find");
  w.MdView.aiDone(asked().id, 'Sure: ["npm"]', null);
  await sleep(30);
  const number = Number(/<passage n="(\d+)"[^>]*>\n(?:…[^\n]*\n)*>>\n```sh\nnpm run dev/.exec(asked().prompt)[1]); // (as written, fences and all)
  w.MdView.aiDone(asked().id, `[${number}, 99]\nRun it [${number}], then \`a[${number}]\`:\n\n\`\`\`sh\nnpm run dev\n\`\`\`\n\n$$\n\\frac{1}{2}\n$$\n\n<img src="http://elsewhere/p.png"><div style="background:url(http://elsewhere/q.png)">x</div>`, null);
  await sleep(30);
  const cards = [...box.querySelectorAll(".sr-card")];
  assert.equal(cards.length, 1);
  const answer = box.querySelector(".sr-answer");
  assert.match(answer.textContent, /Run it \[1\]/); // (its number is the card's)
  assert.match(answer.textContent, new RegExp(`a\\[${number}\\]`)); // (not in code)
  assert.match(answer.querySelector("pre").textContent, /npm run dev/);
  assert.ok(answer.querySelector(".katex"));
  assert.equal(answer.querySelector("img"), null);
  assert.doesNotMatch(answer.innerHTML, /elsewhere/);
  assert.equal(cards[0].querySelector(".sr-top b").textContent, "dini");
  assert.equal(cards[0].querySelector(".sr-block pre").textContent.trim(), "npm run dev"); // (the block as the note draws it)
  assert.equal(cards[0].querySelector(".sr-beside").textContent, "Start it like this:");
  assert.equal(box.querySelectorAll(".sr-list mark").length, 0, "no word of the question is marked");
  cards[0].querySelector(".sr-open").dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  const note = posted.filter((m) => m.type === "note").pop();
  assert.equal(note.path, "/x/dini.md");
  assert.match(note.fragment, /^\^line=\d+$/);
});

test("in the web app Ctrl+K opens Search, and AI asks for a key before anything goes out", async () => {
  const posted = [];
  const w = await loadPage([], (win) => { win.MdWeb = {}; win.MdHost = { post: (m) => posted.push(JSON.parse(m)) }; win.Element.prototype.scrollIntoView = () => {}; });
  opened.push(w);
  w.MdView.setFolder({ root: "/x", name: "x", tree: { name: "x", path: "/x", dirs: [], notes: [] } });
  await sleep(50);
  const P = w.MdPage, box = w.document.getElementById("search");
  assert.ok(P.searchHere());
  P.openSearch();
  box.querySelector("[data-scope=ai]").dispatchEvent(new w.MouseEvent("mousedown", { bubbles: true }));
  assert.ok(box.querySelector(".sr-key input"));
  assert.ok(!posted.some((m) => m.all || m.type === "ai-ask"));
});
