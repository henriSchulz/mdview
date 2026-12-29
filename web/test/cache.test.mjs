// What the browser keeps between visits (#64): the program's files for good under an address of their
// state, the notes' texts and the list of files — shown at once, looked at behind, gone with Sign Out.
import assert from "node:assert/strict";
import { execSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "playwright-core";
import { fakeGitHub, freePort } from "./fake-github.mjs";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = join(web, "..", "dev", "tests", "tauri-check");
const browserPath = process.env.CHROMIUM || ["chromium", "chromium-browser", "google-chrome-stable", "google-chrome"].map((n) => { try { return execSync(`command -v ${n}`, { encoding: "utf8" }).trim(); } catch { return ""; } }).find(Boolean);
const gh = fakeGitHub();
let app, base, browser, page;
const problems = [];

/* A PDF of `pages` pages of US letter, each saying its number; `filler` bytes of a stream nobody
 * draws make it as large as a real one (Henri's thesis PDF: 5 MB). */
function makePdf(pages, filler = 0) {
  const objs = [], add = (s) => { objs.push(s); return objs.length; };
  const catalog = add(null), tree = add(null), font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const kids = [];
  for (let n = 1; n <= pages; n++) {
    const text = `BT /F1 36 Tf 80 600 Td (Page ${n}) Tj ET 0 0 1 rg 76 65 481 298 re f`;
    const content = add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  if (filler) add(`<< /Length ${filler} >>\nstream\n${"%".repeat(filler)}\nendstream`);
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${tree} 0 R >>`;
  objs[tree - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${pages} >>`;
  let out = "%PDF-1.4\n";
  const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + at.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const NOTE = "Start.md";
const files = { [NOTE]: "# First words\n", "Other.md": "# Other\n", ".mdview/project.json": "{\"id\":\"x\",\"version\":1}" };
const BIG = makePdf(40, 5_000_000);

before(async () => {
  for (const [p, text] of Object.entries(files)) gh.repo.files.set(p, Buffer.from(text));
  gh.repo.files.set("assets/risc-v/risc-v-e-trace-spec.pdf", makePdf(40));
  gh.repo.files.set("assets/risc-v/Masterarbeit_Tobias_Walther.pdf", BIG);
  gh.repo.files.set("assets/README_DCT_RISC_V_Trace_Setup&Issues.pdf", makePdf(3));
  gh.repo.files.set("assets/risc-v/pic one.png", readFileSync(join(fixtures, "bild.png")));
  const at = await gh.listen(), port = await freePort();
  base = `http://127.0.0.1:${port}`;
  app = spawn("npx", ["next", "start", "-p", String(port), "-H", "127.0.0.1"], { cwd: web, env: { ...process.env, GITHUB_WEB: at, GITHUB_API: at, GITHUB_CLIENT_SECRET: "the-secret", SESSION_SECRET: "a-session-secret-of-the-test-that-is-long-enough", APP_ORIGIN: base }, stdio: "pipe" });
  for (let i = 0; i < 150; i++) {
    try { if ((await fetch(base + "/signin")).ok) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  const sent = await fetch(base + "/auth/login", { redirect: "manual" });
  const to = new URL(sent.headers.get("location")), pending = sent.headers.getSetCookie()[0].split(";")[0];
  gh.challenge = to.searchParams.get("code_challenge");
  const back = await fetch(`${base}/auth/callback?code=the-code&state=${to.searchParams.get("state")}`, { redirect: "manual", headers: { cookie: pending } });
  const session = back.headers.getSetCookie().find((c) => c.startsWith("mdview=")).split(";")[0];
  const engine = { firefox, webkit }[process.env.BROWSER];
  if (!engine) assert.ok(browserPath && existsSync(browserPath), "no Chromium found (set CHROMIUM)");
  browser = engine ? await engine.launch({ headless: true }) : await chromium.launch({ executablePath: browserPath, headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addCookies([{ name: "mdview", value: session.slice("mdview=".length), url: base, httpOnly: true, sameSite: "Lax" }]);
  page = await context.newPage();
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(String(e)));
});

after(async () => { await browser?.close(); app?.kill(); gh.close(); });

const shows = (w) => page.waitForFunction((w) => (document.querySelector("#content h1") || {}).textContent?.includes(w), w, { timeout: 15000 });

test("a second visit: the program from the browser's cache, the texts not asked for again, a change seen", async () => {
  const asked = [], cached = [];
  page.on("request", (r) => asked.push(new URL(r.url()).pathname));
  page.on("response", (r) => { if (/\/(app|host)\//.test(r.url())) cached.push([new URL(r.url()).pathname, r.headers()["cache-control"]]); });
  await page.goto(`${base}/r/octo/notes?n=Start.md`);
  await shows("First words");
  await page.waitForTimeout(1500);
  assert.ok(cached.length > 20);
  assert.deepEqual(cached.filter(([u, c]) => !/\/v-[0-9a-f]{16}\//.test(u) || !/immutable/.test(c || "")), []);
  assert.ok(asked.some((u) => u.endsWith("/texts")));
  asked.length = 0;
  await page.goto(`${base}/r/octo/notes?n=Start.md`);
  await shows("First words");
  await page.waitForTimeout(1500);
  assert.deepEqual(asked.filter((u) => u.endsWith("/texts")), [], "texts asked for again");
  gh.repo.files.set("Start.md", Buffer.from("# Changed elsewhere\n"));
  await page.goto(`${base}/r/octo/notes?n=Start.md`);
  await shows("Changed elsewhere");
  assert.deepEqual(problems, []);
});

test("Sign Out removes what was kept", async () => {
  const names = () => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  await page.goto(`${base}/`);
  assert.ok((await names()).includes("mdview-cache"));
  await page.getByRole("button", { name: "Sign Out" }).click();
  await page.waitForURL(/signin/);
  assert.ok(!(await names()).includes("mdview-cache"));
});
