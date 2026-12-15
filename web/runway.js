// The way in to Runway, where the pictures, the video and the voices are made (Dec 14, 2026). One account, the
// project's own, with its key on the service. Runway's one API carries several makers' models.
//
// Every call that can spend is counted in credits against a cap he sets (a credit is one cent). Two counts are
// kept and either can refuse a call: the sum of what the calls were expected to cost, and what the account itself
// says has gone since the cap was first used. The second is the measurement; the first is there because the
// account's balance can lag a call that has just started.
//
// What a call made comes back as addresses that stop working within a day or two, so a finished task's files are
// copied to the volume at once.
const fs = require("fs");
const path = require("path");

const BASE = "https://api.dev.runwayml.com";
const VERSION = "2024-11-06";
// Calls that spend nothing: a place to send a file, and the account's own figures.
const FREE = [/^uploads$/, /^organization(\/|$)/];
// What may be asked for at all. Anything else is refused before it leaves.
const ALLOWED = [/^text_to_image$/, /^text_to_video$/, /^image_to_video$/, /^video_to_video$/, /^text_to_speech$/, /^speech_to_speech$/, /^sound_effect$/, /^text_to_music$/, /^music$/, /^generate_music$/, /^character_performance$/, /^avatar_videos$/, /^avatars(\/[A-Za-z0-9-]+)?$/, /^voices(\/[A-Za-z0-9-]+(\/preview)?)?$/, /^tasks\/[A-Za-z0-9-]+$/, /^uploads$/, /^organization(\/usage)?$/, /^models$/];
const DONE = ["SUCCEEDED", "FAILED", "CANCELED", "CANCELLED"];
const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "video/mp4": "mp4", "video/webm": "webm", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/mp4": "m4a" };

function makeRunway({ cfg, store, fetchImpl = fetch, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const LEDGER = "runway/ledger.jsonl", START = "runway/cap.json";
  const cap = () => Number(cfg.capCredits) || 0;
  const headers = () => ({ authorization: `Bearer ${cfg.runway}`, "x-runway-version": VERSION, "content-type": "application/json" });
  const clean = (p) => String(p || "").replace(/^\/+/, "").replace(/^v1\//, "");
  const allowed = (p) => ALLOWED.some((re) => re.test(p));
  const free = (method, p) => method === "GET" || FREE.some((re) => re.test(p));

  // The ledger is lines added in order; the last line for an id is how that call stands.
  function entries() {
    const by = new Map();
    for (const e of store.lines(LEDGER)) by.set(e.id, { ...(by.get(e.id) || {}), ...e });
    return [...by.values()];
  }
  const note = (e) => { store.append(LEDGER, e); return e; };
  // What the calls are counted as: what the account showed a call cost where that was seen, and what it was
  // expected to cost where it was not. A call Runway turned away at the door cost nothing.
  // What the calls are counted as. Calls that shared any moment are taken together: the account's balance before
  // the first of them and after the last says what the group cost, however they overlapped. (Counting each call by
  // its own before and after charged one call with its neighbor's cost, seen Dec 14, 2026.) A group whose two
  // balances were not both read is counted at what its calls were expected to cost.
  const spent = (e) => e.status !== "refused" && e.status !== "turned away";
  const span = (e) => { const t0 = Date.parse(e.at); return [t0, t0 + ((e.seconds || 0) + 15) * 1000]; };
  function counted() {
    const all = entries().filter(spent).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    let total = 0, group = [], end = -Infinity;
    const close = () => {
      if (!group.length) return;
      const first = group[0], last = group.reduce((a, b) => (span(b)[1] >= span(a)[1] ? b : a));
      const known = Number.isFinite(first.balance_before) && Number.isFinite(last.balance_after) && group.every((e) => e.status !== "started");
      total += known ? Math.max(0, first.balance_before - last.balance_after) : group.reduce((n, e) => n + (e.estimate || 0), 0);
      group = [];
    };
    for (const e of all) { const [a0, a1] = span(e); if (a0 > end) { close(); end = a1; } else end = Math.max(end, a1); group.push(e); }
    close();
    return total;
  }

  async function raw(method, p, body) {
    if (!cfg.runway) throw new Error("RUNWAY_API_KEY is not set.");
    const r = await fetchImpl(`${BASE}/v1/${p}`, { method, headers: headers(), body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(60000) });
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch (e) { /* not JSON */ }
    return { status: r.status, ok: r.status >= 200 && r.status < 300, body: j === null ? text.slice(0, 2000) : j };
  }
  // The account's own figure. Null when it could not be read.
  async function balance() {
    try { const r = await raw("GET", "organization"); return r.ok && Number.isFinite(r.body.creditBalance) ? r.body.creditBalance : null; } catch (e) { return null; }
  }
  // The balance when the cap was first used. What has gone since is measured from here.
  async function gone() {
    const now = await balance(); if (now === null) return { now: null, gone: null };
    let s = store.readJson(START); if (!s) s = store.writeJson(START, { balance: now, at: new Date().toISOString(), cap: cap() });
    return { now, gone: Math.max(0, s.balance - now), from: s.balance, since: s.at };
  }

  // A call that reads or costs nothing. Not counted.
  async function ask(method, p, body) {
    p = clean(p); method = String(method || "GET").toUpperCase();
    if (!allowed(p)) throw new Error(`Not a call this line makes: ${p}`);
    if (!free(method, p)) throw new Error("That call can spend. Send it through run with what it is expected to cost.");
    return raw(method, p, body);
  }

  // A call that can spend. It is refused before it leaves if it would pass the cap by either count.
  const holding = new Map();
  async function run({ label, path: p, body, estimate, method = "POST", production, kind }) {
    p = clean(p); method = String(method).toUpperCase();
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const base = { id, at: new Date().toISOString(), label: String(label || "").slice(0, 120), path: p, method, model: (body && body.model) || "", estimate: Number(estimate), ...(production ? { production: [].concat(production).map(String) } : {}), ...(kind ? { kind: String(kind) } : {}) };
    if (!allowed(p)) throw new Error(`Not a call this line makes: ${p}`);
    if (!Number.isFinite(base.estimate) || base.estimate < 0) throw new Error("Say what the call is expected to cost, in credits.");
    if (!cap()) { note({ ...base, status: "refused", why: "No cap is set." }); throw new Error("No cap is set for Runway, so nothing may be spent."); }
    // Calls sent at the same moment are counted against each other. On Dec 14, 2026 three reshoots were each checked
    // against the same 3,030 before any of them was written down, and together they passed his cap by 159 credits.
    // So a call's estimate is held from before its first wait until it is in the ledger or refused.
    const others = [...holding.values()].reduce((n, x) => n + x, 0);
    holding.set(id, base.estimate);
    let r, before;
    try {
      before = await gone();
      const over = counted() + others + base.estimate > cap() || (before.gone !== null && before.gone + others + base.estimate > cap());
      if (over) { note({ ...base, status: "refused", why: "The cap." }); throw new Error(`The Runway cap of ${cap()} credits would be passed: ${counted()} counted, ${before.gone === null ? "an unread amount" : before.gone} gone from the account, ${others} being sent beside it, ${base.estimate} asked.`); }
      r = await raw(method, p, body);
      if (!r.ok) { note({ ...base, status: "turned away", http: r.status, answer: r.body }); return { id, ok: false, status: r.status, answer: r.body }; }
      return taken(r, before);
    } finally { holding.delete(id); }
    function taken(r, before) {
    // A generation answers with a task to follow. A voice or a saved player answers with the thing itself.
    const isTask = !/^(voices|avatars)(\/|$)/.test(p) && r.body && typeof r.body.id === "string";
    // Runway says what it expects a call to cost when it takes one. That figure is kept in place of the caller's.
    const said = r.body && r.body.estimatedCost && Number.isFinite(r.body.estimatedCost.credits) ? r.body.estimatedCost.credits : null;
    const e = note({ ...base, estimate: said === null ? base.estimate : said, asked_at: base.estimate, status: isTask ? "started" : "made", task: isTask ? r.body.id : "", answer: isTask ? undefined : r.body, balance_before: before.now });
    if (isTask) follow(e).catch((err) => note({ id, status: "lost", why: String(err.message || err).slice(0, 300) }));
    else settle(id, before.now).catch(() => {});
    return { id, ok: true, task: e.task, answer: r.body };
    }
  }

  // What the account says a call cost, read after it finished. Right only when nothing else ran beside it, which
  // the entry says.
  async function settle(id, before) {
    const after = await balance();
    const beside = entries().some((e) => e.id !== id && e.status === "started");
    if (before !== null && after !== null) note({ id, balance_after: after, credits: beside ? undefined : Math.max(0, before - after), measured_alone: !beside });
  }

  async function save(id, urls) {
    const files = [];
    for (const [i, url] of urls.entries()) {
      try {
        const r = await fetchImpl(url, { signal: AbortSignal.timeout(180000) });
        if (!r.ok) { files.push({ error: `could not be fetched: ${r.status}` }); continue; }
        const type = String(r.headers.get("content-type") || "").split(";")[0].trim();
        const ext = EXT[type] || (String(url).split("?")[0].match(/\.([a-z0-9]{2,4})$/i) || [, "bin"])[1].toLowerCase();
        const rel = `runway/files/${id}/${i}.${ext}`, f = path.join(store.dir, rel);
        fs.mkdirSync(path.dirname(f), { recursive: true });
        const buf = Buffer.from(await r.arrayBuffer()); fs.writeFileSync(f, buf);
        files.push({ name: `${i}.${ext}`, type, bytes: buf.length });
      } catch (err) { files.push({ error: String(err.message || err).slice(0, 200) }); }
    }
    return files;
  }

  // Follow a task to its end, copy what it made, and write down what the account says it cost.
  const following = new Set();
  async function follow(e, { every = 5000, limit = 15 * 60000 } = {}) {
    if (following.has(e.id)) return;
    following.add(e.id);
    try { await followOne(e, { every, limit }); } finally { following.delete(e.id); }
  }
  async function followOne(e, { every, limit }) {
    const t0 = Date.now();
    for (;;) {
      await wait(every);
      const r = await raw("GET", `tasks/${encodeURIComponent(e.task)}`);
      const s = r.ok ? String(r.body.status || "") : "";
      if (DONE.includes(s)) {
        const out = Array.isArray(r.body.output) ? r.body.output : [];
        const files = s === "SUCCEEDED" ? await save(e.id, out) : [];
        note({ id: e.id, status: s === "SUCCEEDED" ? "succeeded" : "failed", seconds: Math.round((Date.now() - t0) / 1000), output: out, files, failure: r.body.failure, failure_code: r.body.failureCode });
        await settle(e.id, e.balance_before);
        return;
      }
      if (Date.now() - t0 > limit) { note({ id: e.id, status: "lost", why: "No end seen in fifteen minutes." }); return; }
    }
  }

  // A restart forgets a task it was following. This picks one up again.
  function refollow(id) {
    const e = entries().find((x) => x.id === id);
    if (!e || e.status !== "started" || !e.task) return false;
    follow(e).catch((err) => note({ id, status: "lost", why: String(err.message || err).slice(0, 300) }));
    return true;
  }

  const file = (id, name) => {
    if (!/^[a-z0-9]+$/.test(id) || !/^\d+\.[a-z0-9]{2,4}$/.test(name)) return null;
    const f = path.join(store.dir, "runway/files", id, name);
    return fs.existsSync(f) ? f : null;
  };
  // A file kept on the volume, sent up to Runway so a call can use it as a reference. Runway keeps it a day.
  // Costs nothing. The second request goes to the address Runway hands back and carries no key.
  async function upload(id, name) {
    const f = file(id, name); if (!f) throw new Error("No such file on the volume.");
    const r = await raw("POST", "uploads", { filename: `${id}-${name}`, type: "ephemeral" });
    if (!r.ok || !r.body.uploadUrl) throw new Error(`Runway would not take an upload: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
    const form = new FormData();
    for (const [k, v] of Object.entries(r.body.fields || {})) form.append(k, v);
    form.append("file", new Blob([fs.readFileSync(f)]), `${id}-${name}`);
    const up = await fetchImpl(r.body.uploadUrl, { method: "POST", body: form, signal: AbortSignal.timeout(120000) });
    if (!(up.status >= 200 && up.status < 300)) throw new Error(`The upload was not taken: ${up.status}`);
    return { uri: r.body.runwayUri };
  }

  // Any file on the volume sent up the same way (a frame cut from a take, a piece of sound).
  async function uploadFile(f, name) {
    if (!fs.existsSync(f)) throw new Error("No such file on the volume.");
    const r = await raw("POST", "uploads", { filename: name || path.basename(f), type: "ephemeral" });
    if (!r.ok || !r.body.uploadUrl) throw new Error(`Runway would not take an upload: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
    const form = new FormData();
    for (const [k, v] of Object.entries(r.body.fields || {})) form.append(k, v);
    form.append("file", new Blob([fs.readFileSync(f)]), name || path.basename(f));
    const up = await fetchImpl(r.body.uploadUrl, { method: "POST", body: form, signal: AbortSignal.timeout(120000) });
    if (!(up.status >= 200 && up.status < 300)) throw new Error(`The upload was not taken: ${up.status}`);
    return { uri: r.body.runwayUri };
  }
  // Wait for a call to end, and hand back how it stands. A call whose follower was lost to a restart is picked up.
  async function done(id, { every = 2000, limit = 16 * 60000 } = {}) {
    const t0 = Date.now();
    for (;;) {
      const e = entries().find((x) => x.id === id);
      if (!e) throw new Error("No such call.");
      if (e.status !== "started") return e;
      if (!following.has(id)) refollow(id);
      if (Date.now() - t0 > limit) return e;
      await wait(every);
    }
  }

  const status = () => { const es = entries(); return { cap_credits: cap(), counted_credits: Math.round(counted() * 10) / 10, calls: es.length, running: es.filter((e) => e.status === "started").length }; };

  return { ask, run, refollow, upload, uploadFile, done, entries, balance, gone, status, file, counted, cap };
}

module.exports = { makeRunway, BASE, VERSION };
