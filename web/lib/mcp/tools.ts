// What a client of the Model Context Protocol may do with the user's notes: the repositories the
// app was given on GitHub, and in each its notes (Markdown), whiteboards (*.board.svg) and PDFs —
// listed, read, searched; notes written and changed; files and folders uploaded, moved, copied and
// deleted (files.ts), each as one commit, as the browser makes them (app/api/r/…/commit). With the user's own GitHub token: nothing the app was not given
// there is reached.
import { extractText, getDocumentProxy } from "unpdf";
import { projects, raw, repositories, state, texts, type Entry } from "../github";
import { boardText } from "./board";
import { b64, BOARD, commitOnce, copy, good, kindOf, MD, move, nameOf, no, noMermaid, PDF, remove, Said400, uploadFile, uploadLink } from "./files";
import { GUIDE } from "./guide.gen";

export type Tool = { name: string; title: string; description: string; inputSchema: object; annotations: Record<string, boolean | string> };
export type Said = { content: { type: "text"; text: string }[]; isError?: boolean };

const SKIP = new Set(["node_modules", "__pycache__", "target", "venv", ".venv", "dist", "build"]); // (as the desktop's scan: scan.rs SKIP_DIRS)
const HIDDEN = ".mdview/hidden.json"; // what the user put out of sight (hidden.rs)
const LISTED = 2000, SEARCHED = 3000, HITS = 60, READ = 400_000, PLAIN = 2_000_000; // files listed, notes searched, hits shown, characters read at most; bytes of another text file at most

const text = (s: string): Said => ({ content: [{ type: "text", text: s }] });

// The hardest rules of notes_guide, said again where a note is written, so they are in front of the client
// whether or not it read the guide.
const RULES = "Rules (full text: notes_guide): a new note begins with the property background: cyan (---, background: cyan, ---), one subject, 200–500 words, formal prose, first sentence is the matter. Write only what is known and exact — leave out what is unsure, never hedge (\"vermutlich\") or mark it (\"?\", \"TBD\"). No open points, to-dos, next steps, outlook, summary or section nobody asked for. Never Mermaid: a figure is an svg fence or left out. No bullet lists except a true enumeration; terms are a definition list, values a table. Nothing addressed to the user or about how the note was made.";

const REPO = { type: "string", description: 'The repository, "owner/name", as list_repositories names it.' };
const PATH = { type: "string", description: "A file's path in the repository, with /." };

export const TOOLS: Tool[] = [
  { name: "notes_guide", title: "How to write a note", description: "How a note is written for Markdown Notes: its rules, and what the app renders — callouts, definition lists, tables, KaTeX, figures as svg, wikilinks, properties, PDF regions — and how short and exact it is. Read it once before the first write_note or edit_note of a conversation.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  { name: "list_repositories", title: "List notebooks", description: "The user's spaces (notebooks): the GitHub repositories the Markdown Notes app was given that hold its .mdview folder. Every other tool takes one of them.", inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } },
  { name: "list_files", title: "List files", description: "The notes (Markdown), whiteboards and PDFs in a repository, or in one folder of it, with their sizes. Files the user hid in the app are left out.", inputSchema: { type: "object", properties: { repo: REPO, folder: { type: "string", description: "Only what is in this folder (and below)." }, all: { type: "boolean", description: "Every file, not only notes, whiteboards and PDFs." } }, required: ["repo"] }, annotations: { readOnlyHint: true } },
  { name: "read_file", title: "Read a file", description: "A note's Markdown as it is; a whiteboard as the text on it (sticky notes, text, tables, links, with where they stand); a PDF's text, page by page; any other text file (source code, a list, a log; UTF-8, at most 2 MB) as it is. offset and limit take a part of a long one by its lines.", inputSchema: { type: "object", properties: { repo: REPO, path: PATH, pages: { type: "string", description: 'A PDF only: which pages, as "3" or "2-5". All when left out.' }, offset: { type: "integer", description: "A text only (not a PDF): the first line to give, from 1." }, limit: { type: "integer", description: "A text only: how many lines at most." } }, required: ["repo", "path"] }, annotations: { readOnlyHint: true } },
  { name: "search_notes", title: "Search notes", description: "The lines of the notes (and of the text on whiteboards) that hold a text, case not minded; also notes whose name holds it.", inputSchema: { type: "object", properties: { repo: REPO, query: { type: "string" }, folder: { type: "string", description: "Only in this folder (and below)." } }, required: ["repo", "query"] }, annotations: { readOnlyHint: true } },
  { name: "write_note", title: "Write a note", description: "A note written whole: made where there is none, replaced where there is one (only with replace: true). One commit. " + RULES, inputSchema: { type: "object", properties: { repo: REPO, path: { type: "string", description: "The note's path, ending in .md." }, content: { type: "string", description: "The whole note, in Markdown." }, replace: { type: "boolean", description: "Replace a note that is there already." } }, required: ["repo", "path", "content"] }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true } },
  { name: "edit_note", title: "Change a note", description: "A part of a note replaced: old_text must stand in it exactly once (give more of what is around it if not). One commit. " + RULES, inputSchema: { type: "object", properties: { repo: REPO, path: PATH, old_text: { type: "string" }, new_text: { type: "string" } }, required: ["repo", "path", "old_text", "new_text"] }, annotations: { readOnlyHint: false, destructiveHint: true } },
  { name: "upload_link", title: "Upload a file", description: "A link to send a file to, for a client that can run curl: any file — picture, PDF, whiteboard, note — as its bytes, without them passing through the conversation. The answer is the command. The way for anything but short text. Pictures and files a note shows belong in assets/ at the top of the repository; a note of any folder names them assets/name.png.", inputSchema: { type: "object", properties: { repo: REPO, path: { type: "string", description: "Where the file is kept in the repository, with its name and ending." }, replace: { type: "boolean", description: "Replace a file that is there already." } }, required: ["repo", "path"] }, annotations: { readOnlyHint: false, destructiveHint: true } },
  { name: "upload_file", title: "Upload a small file", description: "A file whose content is given here: a text (content) or, only where it is very small and upload_link cannot be used, base64 (content_base64). One commit. A note that is being written is write_note's.", inputSchema: { type: "object", properties: { repo: REPO, path: { type: "string", description: "Where the file is kept in the repository, with its name and ending." }, content: { type: "string", description: "A text file's content." }, content_base64: { type: "string", description: "Any file's bytes, as base64." }, replace: { type: "boolean", description: "Replace a file that is there already." } }, required: ["repo", "path"] }, annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true } },
  { name: "move_note", title: "Move or rename", description: "A file of any kind, or a folder with all that is in it, moved or renamed — never onto something that is there; a folder comes to be with its first file. Shared links, folder colours and what is hidden go along. Links to it in notes stay as they are (a note's assets/ links hold in every folder). One commit.", inputSchema: { type: "object", properties: { repo: REPO, from: PATH, to: { type: "string", description: "The whole new path, name included — not only the folder it goes into." } }, required: ["repo", "from", "to"] }, annotations: { readOnlyHint: false, destructiveHint: false } },
  { name: "copy_file", title: "Copy", description: "A file, or a folder with all that is in it, copied — never onto something that is there. One commit.", inputSchema: { type: "object", properties: { repo: REPO, from: PATH, to: { type: "string", description: "The copy's whole path, name included." } }, required: ["repo", "from", "to"] }, annotations: { readOnlyHint: false, destructiveHint: false } },
  { name: "delete_file", title: "Delete", description: "A file deleted, or (with recursive: true) a folder with all that is in it. Only what the user asked to have deleted. Shared links to it end. Its versions stay in the repository's history. One commit.", inputSchema: { type: "object", properties: { repo: REPO, path: PATH, recursive: { type: "boolean", description: "Delete a folder with all that is in it." } }, required: ["repo", "path"] }, annotations: { readOnlyHint: false, destructiveHint: true } },
];

async function repoOf(access: string, name: unknown) {
  if (typeof name !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(name)) no('repo: "owner/name"');
  const [owner, repo] = (name as string).split("/");
  const st = await state(access, owner, repo);
  if (!st) no(`${name} is not there, or not given to the app. list_repositories names those that are.`);
  return { owner, repo, st: st! };
}

/** The files a user sees in the app: none of Git's or the app's own, no hidden ones, none in folders of tools. */
async function shown(access: string, owner: string, repo: string, tree: Entry[]): Promise<Entry[]> {
  const hid = tree.find((e) => e.path === HIDDEN);
  let hidden: string[] = [];
  if (hid) try { hidden = (JSON.parse((await texts(access, owner, repo, [hid.sha]))[hid.sha] || "{}").hidden || []).filter((h: unknown) => typeof h === "string"); } catch { /* (unreadable: nothing hidden) */ }
  return tree.filter((e) => !e.path.split("/").some((part, i, all) => part.startsWith(".") || (i < all.length - 1 && SKIP.has(part))) && !hidden.some((h) => e.path === h || e.path.startsWith(h + "/")));
}

const inFolder = (folder: unknown) => {
  const f = typeof folder === "string" ? folder.replace(/^\/+|\/+$/g, "") : "";
  return (p: string) => !f || p.startsWith(f + "/");
};

/** A file's text: by its blob, else (too large for that) as the repository hands it out. */
async function textOf(access: string, owner: string, repo: string, e: Entry): Promise<string> {
  const t = (await texts(access, owner, repo, [e.sha]))[e.sha];
  if (t != null) return t;
  const res = await raw(access, owner, repo, e.path);
  if (!res.ok) no(`GitHub: ${res.status} for ${e.path}`);
  return res.text();
}

function pagesOf(spec: unknown, total: number): number[] {
  if (spec === undefined || spec === "") return Array.from({ length: total }, (_, i) => i + 1);
  const m = typeof spec === "string" ? /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(spec) : null;
  if (!m) no('pages: "3" or "2-5"');
  const a = Math.max(1, Number(m![1])), b = Math.min(total, Number(m![2] || m![1]));
  if (a > b) no(`The PDF has ${total} pages.`);
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

/** Another file's text, where it is one: UTF-8 without a NUL. */
async function plainOf(access: string, owner: string, repo: string, e: Entry): Promise<string> {
  if (e.size > PLAIN) no(`${e.path} is too large to read here (${e.size} B, at most ${PLAIN}).`);
  const res = await raw(access, owner, repo, e.path);
  if (!res.ok) no(`GitHub: ${res.status} for ${e.path}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.includes(0)) try { return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); } catch { /* (no text) */ }
  return no(`${e.path} is no text file (a picture, an archive, another binary): it cannot be read here.`);
}

/** The lines asked for (offset from 1, limit), with a word on which they are; all of it when neither is said. */
function linesOf(s: string, offset: unknown, limit: unknown): string {
  if (offset === undefined && limit === undefined) return s;
  const whole = (v: unknown) => Number.isInteger(v) && (v as number) > 0;
  if ((offset !== undefined && !whole(offset)) || (limit !== undefined && !whole(limit))) no("offset and limit: whole numbers from 1.");
  const lines = s.split("\n");
  if (s.endsWith("\n")) lines.pop();
  const from = Number(offset || 1), to = limit === undefined ? lines.length : Math.min(lines.length, from - 1 + Number(limit));
  if (from > lines.length) no(`The file has ${lines.length} lines.`);
  return `[lines ${from}-${to} of ${lines.length}]\n${lines.slice(from - 1, to).join("\n")}`;
}

const cut = (s: string) => (s.length > READ ? `${s.slice(0, READ)}\n\n[… cut off: ${s.length - READ} more characters]` : s);

export async function call(access: string, name: string, a: Record<string, unknown>, origin: string): Promise<Said> {
  try {
    if (name === "notes_guide") return text(GUIDE);
    if (name === "list_repositories") {
      const all = await repositories(access);
      if (!all.length) return text("The app was given no repository yet: on GitHub, https://github.com/settings/installations → mdview-notes → the repositories.");
      // (a space is a repository the app made its own: its folder .mdview with the marker in it — not every repository it was given)
      const spaces = await projects(access, all);
      if (!spaces) no("GitHub did not say which repositories are spaces. Try again in a moment.");
      const mine = all.filter((r) => spaces!.has(r.name));
      if (!mine.length) return text("None of the repositories the app was given is a space yet: a space is made in the app (New Space), or a folder's history is turned on in the desktop app.");
      return text(mine.map((r) => `- ${r.name}${r.private ? " (private)" : ""}${r.about ? ` — ${r.about}` : ""}`).join("\n"));
    }
    const { owner, repo, st } = await repoOf(access, a.repo);
    if (name === "upload_link") return text(uploadLink(access, owner, repo, a, origin));
    if (name === "upload_file") return text(await uploadFile(access, owner, repo, a));
    if (name === "write_note") return await write(access, owner, repo, a);
    if (st.empty) return text(`${owner}/${repo} is empty.`);
    if (name === "move_note") return text(await move(access, owner, repo, a));
    if (name === "copy_file") return text(await copy(access, owner, repo, a));
    if (name === "delete_file") return text(await remove(access, owner, repo, a));
    const files = await shown(access, owner, repo, st.tree);
    if (name === "list_files") {
      const here = files.filter((e) => inFolder(a.folder)(e.path) && (a.all === true || kindOf(e.path) !== "file"));
      const out = here.slice(0, LISTED).map((e) => `${e.path}\t${kindOf(e.path)}\t${e.size} B`);
      return text(out.length ? `${out.join("\n")}${here.length > LISTED ? `\n[… and ${here.length - LISTED} more: name a folder]` : ""}${st.truncated ? "\n[GitHub listed only part of this repository]" : ""}` : "Nothing here.");
    }
    if (name === "read_file") {
      if (!good(a.path)) no("path: a path in the repository");
      const e = st.tree.find((f) => f.path === a.path) || no(`${a.path} is not there. list_files names what is.`);
      if (PDF.test(e.path)) {
        const res = await raw(access, owner, repo, e.path);
        if (!res.ok) no(`GitHub: ${res.status} for ${e.path}`);
        const pdf = await getDocumentProxy(new Uint8Array(await res.arrayBuffer()));
        const want = pagesOf(a.pages, pdf.numPages), { text: pages } = await extractText(pdf, { mergePages: false });
        return text(cut(`${e.path}: ${pdf.numPages} pages.\n\n${want.map((n) => `--- page ${n} ---\n${(pages[n - 1] || "").trim() || "(no text on this page: a picture, or a scan)"}`).join("\n\n")}`));
      }
      const body = kindOf(e.path) === "file" ? await plainOf(access, owner, repo, e) : await textOf(access, owner, repo, e);
      return text(cut(linesOf(BOARD.test(e.path) ? boardText(body) ?? "This file is no whiteboard the app can read." : body, a.offset, a.limit)));
    }
    if (name === "search_notes") {
      const q = typeof a.query === "string" ? a.query.trim().toLowerCase() : "";
      if (!q) no("query: a text to look for");
      const here = files.filter((e) => inFolder(a.folder)(e.path) && (MD.test(e.path) || BOARD.test(e.path))).slice(0, SEARCHED);
      const got = await texts(access, owner, repo, here.map((e) => e.sha));
      const hits: string[] = [], named = here.filter((e) => nameOf(e.path).toLowerCase().includes(q)).map((e) => e.path);
      for (const e of here) {
        let t = got[e.sha];
        if (t == null) continue;
        if (BOARD.test(e.path)) t = boardText(t) || "";
        t.split("\n").forEach((line, i) => { if (hits.length < HITS && line.toLowerCase().includes(q)) hits.push(`${e.path}:${i + 1}: ${line.trim().slice(0, 240)}`); });
        if (hits.length >= HITS) break;
      }
      const parts = [named.length ? `Names:\n${named.slice(0, HITS).map((p) => `- ${p}`).join("\n")}` : "", hits.length ? `Lines:\n${hits.join("\n")}${hits.length >= HITS ? "\n[… more: say more of what is looked for, or name a folder]" : ""}` : ""].filter(Boolean);
      return text(parts.length ? parts.join("\n\n") : `"${a.query}" is in no note.`);
    }
    if (name === "edit_note") {
      if (!good(a.path) || !MD.test(a.path)) no("path: a note's path, ending in .md");
      if (typeof a.old_text !== "string" || !a.old_text || typeof a.new_text !== "string") no("old_text and new_text: texts");
      noMermaid(a.new_text);
      const head = await commitOnce(access, owner, repo, nameOf(a.path as string), async (at) => {
        const e = at.tree.find((f) => f.path === a.path) || no(`${a.path} is not there.`);
        const was = await textOf(access, owner, repo, e), n = was.split(a.old_text as string).length - 1;
        if (n !== 1) no(n ? `old_text stands ${n} times in the note: give more of what is around it.` : "old_text is not in the note (exactly as given). read_file shows the note as it is.");
        return { additions: [{ path: e.path, contents: b64(was.replace(a.old_text as string, () => a.new_text as string)) }], deletions: [] };
      });
      return text(`Changed ${a.path} (commit ${head.slice(0, 7)}).`);
    }
    return { ...text(`No tool ${name}.`), isError: true };
  } catch (e) {
    if (e instanceof Said400) return { ...text(e.message), isError: true };
    throw e;
  }
}

async function write(access: string, owner: string, repo: string, a: Record<string, unknown>): Promise<Said> {
  if (!good(a.path) || !MD.test(a.path)) no("path: a note's path, ending in .md");
  if (typeof a.content !== "string") no("content: the note's text");
  noMermaid(a.content);
  let made = true;
  const head = await commitOnce(access, owner, repo, nameOf(a.path as string), async (at) => {
    const there = at.tree.some((f) => f.path === a.path);
    if (there && a.replace !== true) no(`${a.path} is there already: replace: true replaces it, edit_note changes a part of it.`);
    made = !there;
    return { additions: [{ path: a.path as string, contents: b64(a.content as string) }], deletions: [] };
  });
  return text(`${made ? "Made" : "Replaced"} ${a.path} (commit ${head.slice(0, 7)}).`);
}
