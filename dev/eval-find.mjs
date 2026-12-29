// How well does the AI search find (#71)? Measured over a folder of notes with questions whose right block is known:
//   node dev/eval-find.mjs <folder of notes> <questions.json> [--model haiku]
// questions.json: [{ "q": "…", "note": "part of the note's name", "has": "text the right block has" }]
// Without --model only the choosing by words (viewer/rank.js) is measured; with it the claude command is asked for the
// search words and then to choose, as the app does. The questions and notes are the user's own: keep them out of the repository.
import { readFileSync, readdirSync } from "node:fs";
import { join, basename } from "node:path";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { loadPage } from "./tests/harness.mjs";

const [dir, file] = process.argv.slice(2);
const at = process.argv.indexOf("--model"), model = at > 0 ? process.argv[at + 1] : "";
const questions = JSON.parse(readFileSync(file, "utf8"));
const w = await loadPage([], (win) => { win.MdHost = { post() {} }; });
const P = w.MdPage;
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name.startsWith(".") ? [] : e.isDirectory() ? walk(join(d, e.name)) : /\.md$/i.test(e.name) ? [join(d, e.name)] : []));
const notes = walk(dir).map((path) => ({ path, name: basename(path, ".md").normalize("NFC"), blocks: P.searchBlocks(path, readFileSync(path, "utf8").normalize("NFC")) }));

const ask = (prompt) => new Promise((resolve, reject) => {
  const c = execFile("claude", ["-p", "--model", model, "--tools", "", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence", "--setting-sources", "project",
    "--system-prompt", "Answer exactly as the message asks, with nothing else.", "--effort", "low"], { cwd: tmpdir(), maxBuffer: 1 << 24, timeout: 120000 }, (e, out) => (e ? reject(e) : resolve(out)));
  c.stdin.end(prompt);
});
const right = (x, f) => f.note.name.includes(x.note) && f.block.hay.toLowerCase().includes(x.has.toLowerCase());
const where = (x, list) => { const i = list.findIndex((f) => right(x, f)); return i < 0 ? 0 : i + 1; };
// the search as it was: blocks that have every word of the question
const exact = (q) => { const words = q.toLowerCase().replace(/[?.,!]/g, "").split(/\s+/).filter(Boolean); return notes.flatMap((n) => n.blocks.filter((b) => words.every((x) => b.hay.toLowerCase().includes(x))).map((block) => ({ note: n, block }))); };

const rows = [];
for (const x of questions) {
  if (!notes.some((n) => n.blocks.some((b) => right(x, { note: n, block: b })))) { console.log("NO SUCH BLOCK:", x.q); continue; }
  const row = { q: x.q, exact: where(x, exact(x.q)), words: where(x, P.rank.rank(notes, x.q)) };
  if (model) {
    let t = Date.now();
    const extra = P.rank.wordsIn(await ask(P.rank.wordsPrompt(x.q)));
    const found = P.rank.rank(notes, x.q, { extra });
    const { picks, answer } = P.rank.replyIn(await ask(P.rank.pickPrompt(x.q, found)), found);
    Object.assign(row, { expanded: where(x, found), picked: where(x, picks), seconds: (Date.now() - t) / 1000, chars: P.rank.pickPrompt(x.q, found).length, answer });
  }
  rows.push(row);
  console.log(JSON.stringify(row));
}
const n = rows.length, share = (key, k) => `${rows.filter((r) => r[key] && r[key] <= k).length}/${n}`;
console.log(`\n${notes.length} notes, ${notes.reduce((a, x) => a + x.blocks.length, 0)} blocks, ${n} questions`);
console.log("                      top 1   top 3   top 8   top 40");
for (const [key, label] of [["exact", "every word (as before)"], ["words", "BM25"], ...(model ? [["expanded", "BM25 + model's words"], ["picked", "chosen by the model"]] : [])])
  console.log(label.padEnd(22) + [1, 3, 8, 40].map((k) => share(key, k).padEnd(8)).join(""));
if (model) console.log(`mean ${(rows.reduce((a, r) => a + r.seconds, 0) / n).toFixed(1)} s for both asks, ${Math.round(rows.reduce((a, r) => a + r.chars, 0) / n)} characters sent to choose`);
w.close();
process.exit(0);
