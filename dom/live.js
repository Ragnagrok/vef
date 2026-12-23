// The browser's side of a page whose program runs in a server (live.go): makes
// the changes the server sends, and tells it what happens here.
const root = document.getElementById("vef"), at = root.dataset.vefLive;
const base = new URL(document.baseURI).pathname;
let last = 0, number = 0, queue = [], sending = false, arriving = location.hash !== "";
const ons = {};

// --- what is painted ---

// Its script comes the first time. What is painted goes in order, and stops at
// the first failure, as a shader that does not compile.
let painter, painted = Promise.resolve(), paints = [];
const painting = () => (painter ??= import(new URL("_vef/paint.js", document.baseURI)));
const edit = editorOf(root, (canvas) => {
  const what = paints.shift();
  painted = painted.then(async () => what && (await painting()).paint(canvas, what));
  painted.catch((e) => { if (!edit.bad) { edit.bad = true; tell({ bad: e.message }); } });
});

// --- what is asked ---

const files = new Map();
const listed = (fs) => [...fs].map((f) => { files.set(files.size + 1, f); return { name: f.name, type: f.type, size: f.size, id: files.size }; });
const answers = {
  window: () => ({ width: innerWidth, height: innerHeight }),
  image: async (url, pixels) => (await painting()).load(url, pixels),
  choose: (accept, multiple) => new Promise((done) => {
    const i = Object.assign(document.createElement("input"), { type: "file", accept, multiple });
    i.onchange = () => done(listed(i.files));
    i.click();
  }),
};
const answer = async ([a, what, ...args]) => {
  try {
    if (what !== "read") return tell({ a, v: await answers[what](...args) });
    // a file goes as it is, and again if the network goes away
    for (;;) {
      const r = await fetch(at + "/" + a, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: files.get(args[0]) }).catch(() => navigator.onLine && files.get(args[0]).slice(0, 1).arrayBuffer().then(() => 0));
      if (r?.ok) return;
      if (r?.status === 413) throw Error("it is larger than what the server takes");
      if (r && r.status < 500) throw Error("the server answered " + r.status);
      await new Promise((r) => setTimeout(r, 1000));
    }
  } catch (e) {
    tell({ a, bad: e.message || "it failed" });
  }
};

// --- what happened ---

// What an event says that a program may ask for (Vef.Event).
const says = (o, keys) => Object.fromEntries(keys.split(" ").filter((k) => k in o && typeof o[k] !== "object").map((k) => [k, o[k]]));
const data = (e) => ({
  ...says(e, "key code ctrlKey shiftKey altKey metaKey repeat button buttons clientX clientY pageX pageY offsetX offsetY movementX movementY deltaX deltaY"),
  target: { ...says(e.target, "value checked name id selectedIndex innerWidth innerHeight hidden"), ...(/input|change/.test(e.type) && e.target.files && { files: listed(e.target.files) }) },
  ...(e.type === "drop" && e.dataTransfer && { dataTransfer: { files: listed(e.dataTransfer.files) } }),
});
const tell = (e) => {
  // of those that come many at a time, the last is enough
  const was = queue.at(-1);
  if (was && !was.sent && /move|scroll|drag$|dragover/.test(e.l ?? "") && was.l === e.l && was.p + "" === e.p + "") queue.pop(), number--;
  queue.push(e);
  send();
  return ++number;
};
const send = async () => {
  if (sending || !queue.length) return;
  sending = true;
  // what else happens in this turn goes with it
  await null;
  const events = queue.slice();
  for (const e of events) e.sent = 1;
  const from = number - events.length + 1;
  try {
    const r = await fetch(at, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ from, events }) });
    if (r.status === 410) return location.reload();
    if (r.status > 500) throw 0;
    queue = queue.slice(events.length);
  } catch {
    await new Promise((r) => setTimeout(r, 1000));
  }
  sending = false;
  send();
};
// Whether an element, or one around it, says this of an event (withPrevented).
const said = (n, what, event) => {
  for (; n !== root; n = n.parentNode) if ((n.dataset?.[what] ?? "").split(" ").includes(event)) return true;
};
const heard = (e) => {
  const p = [];
  let n = e.target;
  if (n === root || !root.contains(n)) return;
  if (said(n, "vefQuiet", e.type)) return e.preventDefault();
  for (; n.parentNode !== root; n = n.parentNode) p.unshift([...n.parentNode.childNodes].indexOf(n));
  if (said(e.target, "vefPrevent", e.type)) e.preventDefault();
  const i = tell({ l: e.type, p, b: e.bubbles, e: data(e) });
  if (e.type === "input" || e.type === "change") e.target.vefSent = i;
};

// --- its address, as moves.go has it ---

const here = () => "/" + (location.pathname.startsWith(base) ? location.pathname.slice(base.length) : location.pathname) + location.search + location.hash;
// How far down each address was left: the browser goes back there too soon,
// before what was there comes from the server.
const downs = {};
let place = history.state?.vef ?? 0, down;
const go = (to, instead) => {
  history.scrollRestoration = "manual";
  downs[place] = scrollY;
  if (instead || new URL(to, document.baseURI).href === location.href) history.replaceState({ vef: place }, "", to);
  else history.pushState({ vef: ++place }, "", to);
  arriving = !instead;
};
addEventListener("pagehide", () => { history.scrollRestoration = "auto"; });
addEventListener("popstate", (e) => {
  downs[place] = scrollY;
  place = e.state?.vef ?? 0;
  down = downs[place];
  tell({ m: here() });
});
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[data-vef]");
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button || a.target || a.hasAttribute("download")) return;
  e.preventDefault();
  go(a.href);
  tell({ m: here() });
});
const arrive = () => {
  if (down !== undefined) scrollTo(0, down);
  down = undefined;
  if (!arriving) return;
  arriving = false;
  const e = location.hash && document.getElementById(new URLSearchParams("id=" + location.hash.slice(1).replace(/\+/g, "%2B").replace(/&/g, "%26")).get("id"));
  e ? e.scrollIntoView() : scrollTo(0, 0);
};

// --- what the server says ---

const take = (m) => {
  if (m.reload) return location.reload();
  if (m.n <= last) return;
  last = m.n;
  for (const l of m.listen ?? []) root.addEventListener(l, heard, { capture: true, passive: false });
  for (const [id, of, event, marks] of m.on ?? []) {
    const args = [event, (e) => {
      if (marks) {
        const key = " " + (e.key ?? e.button ?? "");
        if (["*", "*" + key, e.ctrlKey + 2 * e.shiftKey + 4 * e.altKey + 8 * e.metaKey + key].some((k) => marks.includes(k))) e.preventDefault();
      }
      tell({ on: id, l: event, e: data(e) });
    }, marks && { passive: false }], on = of === "document" ? document : window;
    on.addEventListener(...args);
    ons[id] = () => on.removeEventListener(...args);
  }
  for (const id of m.off ?? []) ons[id]();
  for (const [to, instead] of m.go ?? []) to ? go(base + to.slice(1), instead) : history.back();
  paints = m.paint ?? [];
  if (m.ops) edit(Int32Array.from(m.ops).buffer, m.ops.length, m.text ?? "", true, m.heard ?? 0);
  if (m.title !== undefined) document.title = m.title;
  if (m.arrive) arrive();
  if (m.focus) document.getElementById(m.focus)?.focus();
  for (const a of m.ask ?? []) answer(a);
  if (m.failed) root.append("The program of this page failed. ");
};
const open = () => {
  const s = new EventSource(at + "?after=" + last);
  s.onmessage = (e) => take(JSON.parse(e.data));
  s.onerror = () => { s.close(); setTimeout(open, 1000); };
};
const count = root.dataset.vefNodes;
delete root.dataset.vefNodes;
if (!adopt(root, count)) tell({ again: true });
open();
