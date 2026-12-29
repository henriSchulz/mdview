// Signing in, against a GitHub of the test's own: the built app is started with its addresses
// pointed there, and a browser's part is played with fetch and a cookie jar.
// Run: npm run build && npm test
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { after, before, test } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fakeGitHub, freePort } from "./fake-github.mjs";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const gh = fakeGitHub(), seen = gh.seen;
let app, base;

/** A browser, as far as it matters here: it keeps cookies and is told where it is sent. */
function browser() {
  const jar = new Map();
  return {
    jar,
    async go(path, init = {}) {
      const res = await fetch(path.startsWith("http") ? path : base + path, { ...init, redirect: "manual", headers: { ...(init.headers || {}), cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } });
      for (const c of res.headers.getSetCookie()) {
        const [pair, ...attrs] = c.split(";"), i = pair.indexOf("="), name = pair.slice(0, i), value = pair.slice(i + 1);
        const gone = !value || attrs.some((a) => /max-age=0|expires=thu, 01 jan 1970/i.test(a));
        if (gone) jar.delete(name); else jar.set(name, value);
      }
      const location = res.headers.get("location"); // (the app may name a place of its own without its address)
      return { status: res.status, to: location && new URL(location, base).href, text: await res.text(), cookies: res.headers.getSetCookie(), headers: res.headers };
    },
  };
}

before(async () => {
  const at = await gh.listen(), port = await freePort();
  base = `http://127.0.0.1:${port}`;
  app = spawn("npx", ["next", "start", "-p", String(port), "-H", "127.0.0.1"], { cwd: web, env: { ...process.env, GITHUB_WEB: at, GITHUB_API: at, GITHUB_CLIENT_SECRET: "the-secret", SESSION_SECRET: "a-session-secret-of-the-test-that-is-long-enough", APP_ORIGIN: base }, stdio: "pipe" });
  let log = ""; app.stdout.on("data", (d) => (log += d)); app.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 150; i++) {
    try { if ((await fetch(base + "/signin")).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("the app did not start:\n" + log);
});

after(() => { app?.kill(); gh.close(); });

/** Up to GitHub and back with its code. -> where the app sends the browser then */
async function signIn(b, next) {
  const sent = await b.go("/auth/login" + (next ? `?next=${encodeURIComponent(next)}` : ""));
  const to = new URL(sent.to);
  gh.challenge = to.searchParams.get("code_challenge");
  return { sent, to, back: await b.go(`/auth/callback?code=the-code&state=${to.searchParams.get("state")}`) };
}

test("nothing of the app without signing in", async () => {
  const b = browser();
  const first = await b.go("/"); // (the address itself: the welcome page, with sample notes and nobody's own)
  assert.deepEqual([first.status, first.to], [200, null]);
  assert.match(first.text, /Sign in with GitHub/);
  assert.doesNotMatch(first.text, /octo/);
  assert.equal((await b.go("/r/octo/Zeta")).to, base + "/signin?next=%2Fr%2Focto%2FZeta");
  assert.equal((await b.go("/auth/renew")).to, base + "/signin?next=%2Fauth%2Frenew");
  const page = await b.go("/signin");
  assert.equal(page.status, 200);
  assert.match(page.text, /Sign in with GitHub/);
  assert.match(page.text, /href="\/auth\/login"/);
  assert.equal(seen.length, 0); // (GitHub was not asked anything)
});

test("the button sends the user to GitHub, and what comes back signs them in", async () => {
  const b = browser();
  const { sent, to, back } = await signIn(b);
  assert.equal(sent.status, 307);
  assert.equal(to.pathname, "/login/oauth/authorize");
  assert.equal(to.searchParams.get("client_id"), "Iv23liovowgVJASctV6s");
  assert.equal(to.searchParams.get("redirect_uri"), base + "/auth/callback");
  assert.equal(to.searchParams.get("code_challenge_method"), "S256");
  assert.ok(to.searchParams.get("state").length >= 16 && to.searchParams.get("code_challenge").length === 43);
  assert.ok(!sent.to.includes("the-secret") && !sent.to.includes("secret="));
  // the cookies: not for scripts, and not sent along from other sites' forms
  assert.ok(sent.cookies.every((c) => /HttpOnly/i.test(c) && /SameSite=lax/i.test(c)));
  assert.equal(back.to, base + "/");
  assert.ok(b.jar.has("mdview") && !b.jar.has("mdview-signin"));
  assert.ok(back.cookies.find((c) => c.startsWith("mdview=")).match(/HttpOnly/i));
  assert.ok(!b.jar.get("mdview").includes("ghu_") && !b.jar.get("mdview").includes("octo")); // (sealed: nothing to read in it)
  const exchange = seen.find(([p, f]) => p === "/login/oauth/access_token" && f.code);
  assert.equal(exchange[1].client_secret, "the-secret");
  assert.equal(exchange[1].redirect_uri, base + "/auth/callback");
  // signed in: the repositories the app was given, by name, none chosen; and who is signed in
  const home = await b.go("/");
  assert.equal(home.status, 200);
  assert.ok(home.text.indexOf("octo/alpha-notes") > 0 && home.text.indexOf("octo/alpha-notes") < home.text.indexOf("octo/Zeta"));
  assert.match(home.text, /Octo Cat \(@octo\)/);
  assert.match(home.text, /href="\/r\/octo\/Zeta"/);
  // … the one with the app's folder in it as a notebook (what it is about, when it was written to), the other behind a line of its own, with what opening it means
  assert.match(home.text, /class="book" href="\/r\/octo\/alpha-notes"[\s\S]*?Lecture notes[\s\S]*?Public · Written to 3 days ago/);
  assert.match(home.text, /<details class="others"[^>]*>[\s\S]*?Open another repository[\s\S]*?nothing is written to it until you turn its history on[\s\S]*?class="other" href="\/r\/octo\/Zeta"/);
  assert.ok(!/class="book" href="\/r\/octo\/Zeta"/.test(home.text));
  // (where GitHub does not say which are notebooks, all of them can still be opened)
  gh.projectsFail = true;
  const untold = await b.go("/");
  gh.projectsFail = false;
  assert.match(untold.text, /could not be told[\s\S]*?<details class="others" open=""[\s\S]*?href="\/r\/octo\/alpha-notes"[\s\S]*?href="\/r\/octo\/Zeta"/);
  assert.ok(!home.text.includes("ghu_") && !home.text.includes("ghr_")); // (no token in the page)
  assert.equal((await b.go("/r/octo/Zeta")).status, 200);
});

test("an answer that does not belong to the sign-in is not taken", async () => {
  const b = browser();
  // no sign-in under way
  assert.equal((await b.go("/auth/callback?code=the-code&state=x")).to, base + "/signin?why=expired");
  // another state
  await b.go("/auth/login");
  assert.equal((await b.go("/auth/callback?code=the-code&state=someone-elses")).to, base + "/signin?why=mismatch");
  assert.ok(!b.jar.has("mdview"));
  // the user said no at GitHub
  const sent = await b.go("/auth/login");
  assert.equal((await b.go(`/auth/callback?error=access_denied&state=${new URL(sent.to).searchParams.get("state")}`)).to, base + "/signin?why=denied");
  // a code GitHub does not take
  const again = await b.go("/auth/login");
  gh.challenge = "another-challenge";
  assert.equal((await b.go(`/auth/callback?code=the-code&state=${new URL(again.to).searchParams.get("state")}`)).to, base + "/signin?why=github");
  assert.ok(!b.jar.has("mdview"));
  assert.match((await b.go("/signin?why=denied")).text, /was not allowed/);
});

test("after signing in the user is where they wanted to go — but never somewhere else", async () => {
  const b = browser();
  assert.equal((await signIn(b, "/r/octo/Zeta")).back.to, base + "/r/octo/Zeta");
  const c = browser();
  assert.equal((await signIn(c, "https://elsewhere.example/")).back.to, base + "/");
  const d = browser();
  assert.equal((await signIn(d, "//elsewhere.example/")).back.to, base + "/");
});

test("a token about to end is renewed, and the sign-in goes on", async () => {
  gh.lifetime = 60; // (the next sign-in gets a token that is about to end)
  gh.refreshes = 0;
  const b = browser();
  await signIn(b);
  gh.lifetime = 28800;
  const was = b.jar.get("mdview"), first = gh.validRefresh;
  const home = await b.go("/");
  // (a page cannot write the cookie: the route does — and until the browser is there, the page shows the ring, not nothing)
  assert.equal(home.status, 200);
  assert.match(home.text, /<meta http-equiv="refresh" content="0;url=\/auth\/renew\?next=%2F"/);
  assert.match(home.text, /class="boot-ring"/);
  const renewed = await b.go("/auth/renew?next=%2F");
  assert.equal(renewed.to, base + "/");
  assert.notEqual(b.jar.get("mdview"), was);
  assert.equal(gh.refreshes, 1);
  const renewal = seen.findLast(([p, f]) => p === "/login/oauth/access_token" && f.grant_type === "refresh_token");
  assert.deepEqual([renewal[1].refresh_token, renewal[1].client_secret], [first, "the-secret"]);
  assert.match((await b.go("/")).text, /octo\/Zeta/); // (with the new token)
  // two requests at once that still carry the old cookie renew once, not twice
  gh.lifetime = 60; gh.refreshes = 0;
  const e = browser();
  await signIn(e);
  gh.lifetime = 28800;
  const [one, two] = await Promise.all([e.go("/auth/renew?next=/"), e.go("/auth/renew?next=/")]);
  assert.deepEqual([one.to, two.to, gh.refreshes], [base + "/", base + "/", 1]);
});

test("a sign-in GitHub takes no more ends at the sign-in page; signing out forgets it", async () => {
  gh.lifetime = 60; gh.refreshes = 0;
  const b = browser();
  await signIn(b);
  gh.lifetime = 28800;
  gh.validRefresh = "none"; // (the token that renews is not GitHub's any more)
  const over = await b.go("/auth/renew?next=/");
  assert.equal(over.to, base + "/signin?why=over");
  assert.ok(!b.jar.has("mdview"));
  const c = browser();
  await signIn(c);
  assert.equal((await c.go("/auth/logout")).status, 405); // (not by a link)
  const out = await c.go("/auth/logout", { method: "POST" });
  assert.deepEqual([out.status, out.to], [303, base + "/signin"]);
  assert.ok(!c.jar.has("mdview"));
  assert.deepEqual([(await c.go("/")).status, (await c.go("/r/octo/Zeta")).to], [200, base + "/signin?next=%2Fr%2Focto%2FZeta"]); // (the welcome page again, and nothing of the notes)
});

test("a cookie that is not the app's own is no session", async () => {
  const b = browser();
  b.jar.set("mdview", "eyJhbGciOiJkaXIiLCJlbmMiOiJBMjU2R0NNIn0..made.up.cookie");
  assert.equal((await b.go("/")).to, base + "/signin"); // (past the gate, which only sees that there is one — and no further)
  assert.equal((await b.go("/auth/renew?next=/")).to, base + "/signin?why=over");
});

test("without the app's own key nothing is shared from here: a link shows nothing, and asks GitHub nothing", async () => {
  const asked = gh.seen.length, res = await browser().go("/s/octo/notes/aaaaaaaaaaaaaaaaaaaaaa");
  assert.equal(res.status, 404); // (not the sign-in page: the address is open, and empty)
  assert.match(res.text, /not shared from this address/);
  assert.equal((await browser().go("/s/octo/notes/aaaaaaaaaaaaaaaaaaaaaa/data")).status, 404);
  assert.equal((await browser().go("/s/aaaaaaaaaa")).status, 404);
  assert.equal((await browser().go("/aaaaaaaaaa")).status, 404);
  assert.equal((await browser().go("/aaaaaaaaaa/raw")).status, 404);
  assert.equal((await browser().go("/share/free")).status, 404);
  assert.equal(gh.seen.length, asked);
});

test("the welcome page: the app with sample notes, for whoever is not signed in", async () => {
  const b = browser();
  const page = await b.go("/welcome");
  assert.equal(page.status, 200);
  assert.match(page.text, /data-src='\/welcome\/app\?view=write'/);
  assert.match(page.text, /href='[^']*\/auth\/login'/);
  // its windows: the app's page with the sample notes' host, framed by this server's pages only
  const win = await fetch(base + "/welcome/app?view=try");
  assert.equal(win.status, 200);
  assert.match(win.headers.get("content-security-policy"), /frame-ancestors 'self'/);
  const text = await win.text();
  assert.match(text, /\/host\/(v-[0-9a-f]+\/)?demo\.js/);
  assert.match(text, /Try it\.md/);
  // the note as a shared one is seen, and as its Markdown
  const note = await fetch(base + "/welcome/note");
  assert.equal(note.status, 200);
  assert.match(note.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  const raw = await fetch(base + "/welcome/note/raw");
  assert.deepEqual([raw.status, raw.headers.get("content-type")], [200, "text/markdown; charset=utf-8"]);
  assert.match(await raw.text(), /^# Notes that stay yours/);
  // a repository's page is framed by nobody
  const signed = browser();
  await signIn(signed);
  assert.match((await signed.go("/r/octo/Zeta")).headers.get("content-security-policy"), /frame-ancestors 'none'/);
});
