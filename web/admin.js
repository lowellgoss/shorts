// Admin, organized by stage. It shows what the line holds and lets one person take a step. Nothing here runs by
// itself: News Shirt is read when he asks, and a story moves one stage when he asks.
// It opens with the key in ADMIN_KEY. With no key set, nobody is let in.
const crypto = require("crypto");
const { esc } = require("./feed.js");
const { SETTINGS, TITLES, HANDED, labelOf } = require("./settings.js");

const STAGE_NAMES = {
  pitch: "Pitch", wish: "The writers' wishes", pick: "The head writer sends few on", treatment: "Treatment", casting: "Casting",
  treatment_notes: "Notes on the treatment", treatment_revision: "Treatment, revised", script: "Script", read: "The read",
  script_revision: "Script, revised", ruling: "The head writer's ruling", screen: "Ready for the screen",
};

function makeAdmin({ cfg, records, page, prompts, cost, bucket, feed, settings, runway, bench }) {
  const token = () => crypto.createHash("sha256").update(`shorts-admin:${cfg.adminKey}`).digest("hex");
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const cookieOf = (req) => Object.fromEntries(String(req.headers.cookie || "").split(";").map((p) => p.trim().split("=")).filter((p) => p.length === 2));
  const signedIn = (req) => !!cfg.adminKey && same(String(cookieOf(req).shorts_admin || ""), token());
  const working = new Map(); // story id -> the stage being run now. In memory: a restart forgets it, and the step with it.

  const shell = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${esc(title)}</title>
<style>
  body { margin: 0 auto; max-width: 980px; padding: 24px 20px 80px; font: 15px/1.5 system-ui, sans-serif; color: #1a1a1a; background: #fafaf8; }
  h1 { font-size: 22px; margin: 0 0 4px; } h2 { font-size: 17px; margin: 32px 0 8px; border-bottom: 1px solid #ddd; padding-bottom: 4px; } h3 { font-size: 15px; margin: 20px 0 6px; }
  nav a { margin-right: 16px; } a { color: #0b57d0; } table { border-collapse: collapse; width: 100%; } th, td { text-align: left; padding: 6px 10px 6px 0; border-bottom: 1px solid #e6e6e2; vertical-align: top; }
  th { font-weight: 600; font-size: 13px; color: #555; } .dim { color: #777; } .warn { color: #a14a00; } .ok { color: #1a6b2f; }
  button { font: inherit; padding: 5px 12px; border: 1px solid #999; border-radius: 6px; background: #fff; cursor: pointer; }
  dl { margin: 0; } dt { font-weight: 600; font-size: 13px; color: #555; margin-top: 8px; } dd { margin: 0 0 0 0; white-space: pre-wrap; } ol, ul { margin: 4px 0; padding-left: 22px; }
  .card { background: #fff; border: 1px solid #e2e2dc; border-radius: 8px; padding: 12px 16px; margin: 10px 0; } input[type=password] { font: inherit; padding: 6px 8px; width: 280px; } input[type=text], select { font: inherit; padding: 5px 8px; } textarea { font: inherit; width: 100%; box-sizing: border-box; padding: 8px; min-height: 130px; } details { margin: 6px 0; } summary { cursor: pointer; }
</style></head><body>
<nav><a href="/admin">Shorts</a><a href="/admin/texts">Texts</a><a href="/admin/settings">Settings</a><a href="/admin/bench">Bench</a><a href="/admin/triage">Triage</a><a href="/" target="_blank">The feed</a></nav>
${body}</body></html>`;

  // Anything the line has made, shown plainly: names as labels, lists as lists.
  function show(v) {
    if (v == null || v === "") return `<span class="dim">none</span>`;
    if (Array.isArray(v)) return v.length ? `<ol>${v.map((x) => `<li>${show(x)}</li>`).join("")}</ol>` : `<span class="dim">none</span>`;
    if (typeof v === "object") return `<dl>${Object.entries(v).map(([k, x]) => `<dt>${esc(k.replace(/_/g, " "))}</dt><dd>${show(x)}</dd>`).join("")}</dl>`;
    return esc(String(v));
  }
  const money = (n) => `$${Number(n || 0).toFixed(2)}`;

  function overview(msg = "") {
    const jobs = records.jobs(), c = records.counts(), sum = cost.summary();
    const miss = prompts.missing(page.allTexts());
    const byStage = Object.keys(STAGE_NAMES).map((s) => ({ s, list: jobs.filter((j) => j.state !== "closed" && j.stage === s) }));
    const closed = jobs.filter((j) => j.state === "closed");
    const row = (j) => `<tr><td><a href="/admin/story/${esc(j.id)}">${esc(j.headline || j.id)}</a><br><span class="dim">run ${esc(j.run)} · ${esc(j.type)}</span></td>
      <td>${working.has(j.id) ? `<span class="ok">working: ${esc(STAGE_NAMES[working.get(j.id)] || working.get(j.id))}</span>` : j.held ? `<span class="warn">${esc(j.held)}</span>` : j.blocked ? `<span class="warn">${esc(j.blocked)}</span>` : `<span class="dim">waiting for a step</span>`}</td>
      <td>${money(cost.byJob(j.id).usd)}</td></tr>`;
    const ls = c.last_sync;
    return shell("Shorts: Admin", `<h1>Shirt to Short</h1>
<p class="dim">Nothing runs by itself. News Shirt is read when you ask, and a story moves one stage when you ask.</p>
${msg ? `<p class="card">${esc(msg)}</p>` : ""}
<h2>Where things stand</h2>
<table>
<tr><th>Spent on models</th><td>${money(sum.spent_usd)} of a cap of ${money(sum.cap_usd)}, in ${sum.calls} calls${sum.cap_usd > 0 ? "" : ` <span class="warn">(no cap is set, so nothing may be spent)</span>`}</td></tr>
<tr><th>Texts</th><td>${page.allTexts().length - miss.length} of ${page.allTexts().length} are in place${miss.length ? ` <span class="warn">(${miss.length} missing; a stage without its texts does not run)</span>` : ""}. <a href="/admin/texts">See them</a></td></tr>
<tr><th>Settings</th><td>${esc(labelOf(settings.stamp()))}. A story takes these when it is pitched and keeps them. <a href="/admin/settings">Change them</a></td></tr>
<tr><th>News Shirt</th><td>${c.records} records kept, ${c.jobs} stories opened, ${c.held} held. ${ls ? `Last read ${esc(ls.at)}: ${ls.listed} listed, ${ls.read} read, ${ls.opened} opened${ls.failed && ls.failed.length ? `, <span class="warn">${ls.failed.length} could not be read</span>` : ""}.` : "Not read yet."}
  <form method="post" action="/admin/sync" style="display:inline"><button>Read News Shirt now</button></form></td></tr>
<tr><th>State is kept</th><td>${cfg.onVolume ? "on the volume" : `<span class="warn">on a disk that a deploy wipes (no volume)</span>`}. Bucket variables ${bucket.set() ? "set" : `<span class="warn">not all set</span>`}. <a href="/admin/bucket">Check the bucket</a></td></tr>
<tr><th>The records</th><td><a href="/admin/records.json">All ${c.records} kept records as one file</a></td></tr>
<tr><th>The feed</th><td>${feed.all().length} shorts published</td></tr>
</table>
<h2>The page, by stage</h2>
${byStage.map(({ s, list }) => `<h3>${esc(STAGE_NAMES[s])} <span class="dim">(${list.length})</span></h3>${list.length ? `<table><tr><th>Story</th><th>State</th><th>Spent</th></tr>${list.map(row).join("")}</table>` : ""}`).join("\n")}
<h2>The screen</h2>
<p class="dim">Not built: the director's plan, the look, the animatic, the shoot, the picture check, the edits, sound and music, the finish and the last look. They wait for the texts and the craft tests.</p>
<h2>Closed <span class="dim">(${closed.length})</span></h2>
${closed.length ? `<table><tr><th>Story</th><th>Why</th></tr>${closed.map((j) => `<tr><td><a href="/admin/story/${esc(j.id)}">${esc(j.headline || j.id)}</a></td><td>${esc(j.closed_why || "")}</td></tr>`).join("")}</table>` : ""}`);
  }

  function story(id) {
    const j = records.getJob(id);
    if (!j) return null;
    const rec = records.getRecord(j.run, j.story) || {};
    const shirts = records.published(rec).map((s) => ({ line: (s.line || {}).text, title: s.title, page: s.page }));
    const spent = cost.byJob(j.id);
    const canStep = j.state === "open" && !j.held && !working.has(j.id);
    return shell(j.headline || j.id, `<h1>${esc(j.headline || j.id)}</h1>
<p class="dim">Run ${esc(j.run)} · ${esc(j.type)} · ${esc(j.state)} · at: ${esc(STAGE_NAMES[j.stage] || j.stage)} · spent ${money(spent.usd)} in ${spent.calls} calls</p>
<p class="dim">Settings: ${"settings" in j ? esc(labelOf(j.settings)) : "taken when it is pitched"}</p>
${working.has(j.id) ? `<p class="card ok">Working on: ${esc(STAGE_NAMES[working.get(j.id)] || working.get(j.id))}. Reload to see it finish.</p>` : ""}
${j.held ? `<p class="card warn">${esc(j.held)}</p>` : ""}${j.blocked ? `<p class="card warn">${esc(j.blocked)}</p>` : ""}${j.closed_why ? `<p class="card">${esc(j.closed_why)}</p>` : ""}
${canStep ? `<form method="post" action="/admin/story/${esc(j.id)}/step"><button>Take the next step: ${esc(STAGE_NAMES[j.stage] || j.stage)}</button></form>` : ""}
<h2>Where the shirt makers landed</h2>${show(shirts)}
<h2>Pitches</h2>${show(j.pitches)}
<h2>What the writers wished they had written</h2>${show(j.wishes)}
<h2>The head writer's order</h2>${show(j.order)}
${(j.attempts || []).map((a, i) => `<h2>Attempt ${i + 1}: ${esc(a.pitch)}</h2>${show(a)}`).join("\n")}
<h2>What happened</h2>${show(j.log)}`);
  }

  function texts() {
    const all = page.allTexts();
    return shell("Texts", `<h1>Texts</h1>
<p class="dim">Each is a file in <code>prompts/</code>, used word for word. A text is used only if its file is there. Drafts wait in <code>prompts/drafts/</code> and are never read.</p>
<table><tr><th>Text</th><th>State</th><th>Length</th></tr>
${all.map((n) => { const t = prompts.get(n); return `<tr><td><code>${esc(n)}.md</code></td><td>${t ? `<span class="ok">in place</span>` : `<span class="warn">missing</span>`}</td><td>${t ? `${t.split(/\s+/).length} words` : ""}</td></tr>`; }).join("")}
</table>`);
  }

  // The settings: for each part, what is chosen (or Off), and the library of options, each a text of his.
  function settingsPage(msg = "") {
    const g = settings.get();
    const roles = (k) => Object.entries(HANDED).filter(([, parts]) => parts.includes(k)).map(([r]) => r.replace(/_/g, " ")).join(", ");
    const part = (k) => {
      const { pick, options } = g[k];
      return `<h2>${esc(TITLES[k])}</h2>
<p class="dim">Handed to: ${esc(roles(k))}.</p>
<form method="post" action="/admin/settings/pick"><input type="hidden" name="part" value="${k}">
<p>In use: <select name="id"><option value=""${pick ? "" : " selected"}>Off</option>${options.map((o) => `<option value="${esc(o.id)}"${o.id === pick ? " selected" : ""}>${esc(o.name)}</option>`).join("")}</select> <button>Use this</button></p></form>
${options.length ? "" : `<p class="dim">No options yet. Off is all there is until one is added below.</p>`}
${options.map((o) => `<details class="card"><summary>${esc(o.name)} <span class="dim">version ${o.rev}, ${o.text.split(/\s+/).length} words${o.id === pick ? ", in use" : ""}</span></summary>
<form method="post" action="/admin/settings/option"><input type="hidden" name="part" value="${k}"><input type="hidden" name="id" value="${esc(o.id)}">
<p><input type="text" name="name" value="${esc(o.name)}" maxlength="${SETTINGS.nameMax}"></p><p><textarea name="text">${esc(o.text)}</textarea></p><p><button>Save</button></p></form>
<form method="post" action="/admin/settings/retire"><input type="hidden" name="part" value="${k}"><input type="hidden" name="id" value="${esc(o.id)}"><button>Take off the list</button></form></details>`).join("")}
<details class="card"><summary>Add an option</summary><form method="post" action="/admin/settings/option"><input type="hidden" name="part" value="${k}">
<p><input type="text" name="name" placeholder="Its name" maxlength="${SETTINGS.nameMax}"></p><p><textarea name="text" placeholder="Its words"></textarea></p><p><button>Add</button></p></form></details>`;
    };
    return shell("Settings", `<h1>Settings</h1>
<p class="dim">One option for each part, or Off. With a part Off, nothing is added and every role reads exactly what it reads today. A chosen option's words are added after a role's own text. A story takes the settings in use when it is pitched and keeps them through its page.</p>
${msg ? `<p class="card">${esc(msg)}</p>` : ""}
${SETTINGS.parts.map(part).join("")}`);
  }

  const triage = () => shell("Triage", `<h1>Triage</h1>
<p>Nothing is waiting. Your triage sits at the animatic, and the animatic is not built yet, so no story can reach this screen.</p>`);

  const login = (msg = "") => shell("Sign in", `<h1>Shorts</h1>${cfg.adminKey ? `<form method="post" action="/admin/login"><p><input type="password" name="key" placeholder="The Admin key" autofocus> <button>Open</button></p></form>${msg ? `<p class="warn">${esc(msg)}</p>` : ""}` : `<p class="warn">No Admin key is set (ADMIN_KEY), so nobody is let in.</p>`}`);

  const send = (res, code, html, headers = {}) => { res.writeHead(code, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...headers }); res.end(html); };
  const go = (res, to) => { res.writeHead(303, { location: to }); res.end(); };
  const bodyOf = (req) => new Promise((resolve) => { let b = ""; req.on("data", (c) => { b += c; if (b.length > 1e5) req.destroy(); }); req.on("end", () => resolve(Object.fromEntries(new URLSearchParams(b)))); req.on("error", () => resolve({})); });

  const textOf = (req, max) => new Promise((resolve, reject) => { let t = ""; req.on("data", (c) => { t += c; if (t.length > max) { req.destroy(); reject(new Error("too large")); } }); req.on("end", () => resolve(t)); req.on("error", reject); });

  async function handle(req, res, path) {
    if (path === "/admin/login" && req.method === "GET") return send(res, 200, login());
    if (path === "/admin/login" && req.method === "POST") {
      const b = await bodyOf(req);
      const ok = !!cfg.adminKey && same(crypto.createHash("sha256").update(String(b.key || "")).digest("hex"), crypto.createHash("sha256").update(cfg.adminKey).digest("hex"));
      if (!ok) return send(res, 401, login("That is not the key."));
      res.writeHead(303, { location: "/admin", "set-cookie": `shorts_admin=${token()}; Path=/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000` });
      return res.end();
    }
    if (!signedIn(req)) return go(res, "/admin/login");
    if (path === "/admin" && req.method === "GET") return send(res, 200, overview());
    if (path === "/admin/texts") return send(res, 200, texts());
    if (path === "/admin/triage") return send(res, 200, triage());
    if (path === "/admin/settings" && req.method === "GET") return send(res, 200, settingsPage());
    if (path.startsWith("/admin/settings/") && req.method === "POST") {
      const b = await bodyOf(req); let msg = "";
      try {
        if (path === "/admin/settings/pick") { settings.set({ [b.part]: b.id || "" }); msg = `${TITLES[b.part] || "That part"} is now ${(settings.find(b.part, b.id) || { name: "Off" }).name}.`; }
        else if (path === "/admin/settings/option") { const o = settings.saveOption(b.part, { id: b.id || "", name: b.name, text: b.text }); msg = `Saved ${o.name}, version ${o.rev}.`; }
        else if (path === "/admin/settings/retire") { const o = settings.retire(b.part, b.id); msg = `${o.name} is off the list.`; }
        else return send(res, 404, shell("Not found", "<p>Nothing at that address.</p>"));
      } catch (e) { msg = String(e.message || e); }
      return send(res, 200, settingsPage(msg));
    }
    if (path === "/admin/bucket") { const c = await bucket.check(); res.writeHead(200, { "content-type": "application/json; charset=utf-8" }); return res.end(JSON.stringify(c, null, 2)); }
    // The kept records, whole, as one file. Signed in only, like everything here.
    if (path === "/admin/records.json" && req.method === "GET") { res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); return res.end(JSON.stringify({ records: records.all() })); }
    // Every model call that was counted: when, which stage and role, which model, tokens in and out, tokens written
    // to and re-read from the service's short keep, and dollars. No words of any call are in it.
    if (path === "/admin/ledger.json" && req.method === "GET") { res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); return res.end(JSON.stringify({ calls: cost.entries() })); }
    // The pitch test (a one-off; see page.js). Start it on a story, then read what every test has made.
    const pt = /^\/admin\/pitchtest\/([a-z0-9-]+)$/.exec(path);
    if (pt && req.method === "POST") {
      const asked = new URL(req.url, "http://x").searchParams.get("arm"), arm = ["mix", "funnel", "funnel2", "funnelmid", "funneltop", "rate", "set"].includes(asked) ? asked : "story", order = (new URL(req.url, "http://x").searchParams.get("order") || "").split(",").filter(Boolean);
      const q = new URL(req.url, "http://x").searchParams;
      const key = `pitchtest:${arm}:${q.get("of") || ""}:${q.get("audience") || ""}.${q.get("tone") || ""}:${pt[1]}`;
      if (!working.has(key)) { working.set(key, "pitch test"); page.pitchTest(pt[1], arm, order, q.get("of") || "funnel", arm === "set" ? { on: q.get("on") || "funnelmid", picks: { audience: q.get("audience") || "", tone: q.get("tone") || "" } } : null).catch((e) => records.saveTest(`pitch-${arm}-error-${pt[1]}`, { id: pt[1], arm, error: String(e.message || e) })).finally(() => working.delete(key)); }
      res.writeHead(202, { "content-type": "application/json" }); return res.end(JSON.stringify({ started: pt[1] }));
    }
    // A script given one pass to gain a place and an opening, then read cold (a one-off; see restage in page.js).
    const rs = /^\/admin\/restage\/([a-z0-9-]+)$/.exec(path);
    if (rs && req.method === "POST") {
      const key = `restage:${rs[1]}`;
      if (!working.has(key)) { working.set(key, "restage"); page.restage(rs[1]).catch((e) => records.saveTest(`restage-error-${rs[1]}`, { id: rs[1], error: String(e.message || e) })).finally(() => working.delete(key)); }
      res.writeHead(202, { "content-type": "application/json" }); return res.end(JSON.stringify({ started: rs[1] }));
    }
    // A pitch from a test set, opened as a story of its own at the treatment (a one-off; see develop in page.js).
    const dv = /^\/admin\/develop\/([a-z0-9-]+)$/.exec(path);
    if (dv && req.method === "POST") {
      const q = new URL(req.url, "http://x").searchParams;
      try { const j = page.develop(dv[1], q.get("of") || "", q.get("key") || "", q.get("note") || ""); res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ id: j.id, stage: j.stage, settings: labelOf(j.settings) })); }
      catch (e) { res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify({ error: String(e.message || e) })); }
    }
    if (path === "/admin/pitchtest.json" && req.method === "GET") { res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); return res.end(JSON.stringify({ running: [...working.keys()].filter((k) => k.startsWith("pitchtest:")), tests: records.tests("pitch-") })); }
    if (path === "/admin/sync" && req.method === "POST") {
      let msg; try { const o = await records.sync(); msg = `Read News Shirt: ${o.listed} listed, ${o.read} read, ${o.opened} opened, ${o.held} held, ${o.failed.length} could not be read.`; } catch (e) { msg = `News Shirt could not be read: ${String(e.message || e)}`; }
      return send(res, 200, overview(msg));
    }
    // What the picture and sound accounts have left, asked of each service with its own key. Reads only; no value
    // of a key is shown. The model makers give no balance to an ordinary key, so those are not here.
    if (path === "/admin/accounts.json" && req.method === "GET") {
      const ask = async (url, headers) => { try { const r = await fetch(url, { headers, signal: AbortSignal.timeout(15000) }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { /* not JSON */ } return { status: r.status, body: j || t.slice(0, 300) }; } catch (e) { return { error: String(e.message || e) }; } };
      const out = {
        runway: cfg.runway ? await ask("https://api.dev.runwayml.com/v1/organization", { authorization: `Bearer ${cfg.runway}`, "x-runway-version": "2024-11-06" }) : { error: "RUNWAY_API_KEY is not set" },
        elevenlabs: cfg.elevenlabs ? await ask("https://api.elevenlabs.io/v1/user/subscription", { "xi-api-key": cfg.elevenlabs }) : { error: "ELEVENLABS_API_KEY is not set" },
      };
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); return res.end(JSON.stringify(out, null, 2));
    }
    // The bench (a one-off, Dec 14, 2026): the tests of the tools before the screen is built. A call to Runway is
    // sent as it is written, counted against the credit cap, followed to its end, and what it made is kept on the
    // volume. Signed in only. See runway.js.
    if (path === "/admin/bench" && req.method === "GET") {
      const es = runway.entries().filter((e) => (e.files || []).some((f) => f.name)).reverse();
      const media = (e, f) => { const u = `/admin/bench/file/${e.id}/${f.name}`; return /^image\//.test(f.type) ? `<a href="${u}"><img src="${u}" loading="lazy" style="max-height:420px;max-width:100%"></a>` : /^video\//.test(f.type) ? `<video src="${u}" controls preload="metadata" style="max-height:420px;max-width:100%"></video>` : `<audio src="${u}" controls preload="metadata"></audio>`; };
      const st = runway.status();
      const acct = await runway.gone();
      const heard = bench.heard(), picks = bench.picks();
      const voice = (n) => { const h = heard[n] || {}; return `<td style="width:33%"><b>${esc(n)}</b>${h.file ? `<br><audio src="/admin/bench/file/${h.id}/${h.file}" controls preload="none" style="width:100%"></audio>` : ""}<br><span class="dim">${h.error ? esc(h.error) : esc([h.sounds_like, h.apparent_age, h.accent].filter(Boolean).join(", "))}${h.quality ? `<br>${esc(h.quality)}` : ""}</span></td>`; };
      // The company: each player's plate beside the voice he picked. A plate is the newest still labeled for
      // that player; the voice and its sample come from the company file and the samples.
      const company = require("./company.json").players;
      const ORDER = ["literalist", "aggrieved", "proceduralist", "authority", "plain_one", "booster", "professional_voice", "convert"];
      const all = runway.entries();
      // The approved plate is the one the company file names; before one is named, the newest still for the player.
      const plateOf = (id) => { const named = (company[id] || {}).plate; return (named && all.find((e) => e.id === named.entry && (e.files || []).some((f) => f.name))) || all.filter((e) => e.label === `company plate: ${id}` && (e.files || []).some((f) => f.name)).pop(); };
      const personOf = (id) => { const t = prompts.get(`company/${id}`) || ""; const m = /The person\. ([^\n]+)/.exec(t); return m ? m[1] : ""; };
      const anyPlate = ORDER.some((id) => plateOf(id));
      const troupe = anyPlate ? `<h2>The company</h2><p class="dim">Each player's plate, the still every later shot is built from, beside the voice picked for them. The voice sample says one test line.</p><div style="display:flex;flex-wrap:wrap;gap:10px">${ORDER.map((id) => { const e = plateOf(id), v = (company[id] || {}).voice || "", h = heard[v] || {}; return `<div class="card" style="width:215px;margin:0;box-sizing:border-box"><h3 style="margin-top:0">${esc(id.replace(/_/g, " "))}</h3>${e ? `<a href="/admin/bench/file/${e.id}/${e.files[0].name}"><img src="/admin/bench/file/${e.id}/${e.files[0].name}" loading="lazy" style="width:100%"></a>` : `<p class="warn">No plate yet.</p>`}<p style="margin:6px 0"><b>Voice: ${esc(v || "none")}</b></p>${h.file ? `<audio src="/admin/bench/file/${h.id}/${h.file}" controls preload="none" style="width:100%"></audio>` : ""}<p class="dim" style="font-size:13px">${esc(personOf(id))}</p></div>`; }).join("")}</div>` : "";
      const voices = picks ? `<h2>Voices, by player</h2><p class="dim">Every sample says the same line. The words under a name are what a model that takes sound said it heard; the build session cannot hear. Set ${esc(String(picks.at).slice(0, 16).replace("T", " "))}.</p>${picks.players.map((p) => `<div class="card"><h3>${esc(p.player)}</h3><p class="dim">${esc(p.described || "")}</p><table><tr>${p.voices.map(voice).join("")}</tr></table></div>`).join("")}${(picks.set_aside || []).length ? `<details><summary>Set aside (${picks.set_aside.length})</summary><ul>${picks.set_aside.map((x) => `<li><b>${esc(x.name)}</b>: ${esc(x.why)}</li>`).join("")}</ul></details>` : ""}<h2>Everything made</h2>` : "";
      return send(res, 200, shell("The bench", `<h1>The bench</h1><p class="dim">Tests of the tools, newest first. ${acct.gone === null ? "The account could not be read" : `${acct.gone} credits gone from the account`} of a cap of ${st.cap_credits} (the ledger's own count, which runs high when calls overlap, is ${st.counted_credits}). Whole record: <a href="/admin/bench.json">bench.json</a>.</p>${troupe}${voices}${es.map((e) => `<div class="card"><h3>${esc(e.label)}</h3><p class="dim">${esc(e.model || e.path)} · ${Number.isFinite(e.credits) ? `${e.credits} credits` : `about ${e.estimate} credits`}${e.seconds ? ` · ${e.seconds} s to make` : ""} · ${esc(String(e.at).slice(0, 16).replace("T", " "))}</p>${e.files.filter((f) => f.name).map((f) => media(e, f)).join(" ")}</div>`).join("") || "<p>Nothing has been made yet.</p>"}`));
    }
    if (path === "/admin/bench.json" && req.method === "GET") {
      const g = await runway.gone();
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return res.end(JSON.stringify({ ...runway.status(), account: g, entries: runway.entries() }, null, 2));
    }
    if ((path === "/admin/bench/run" || path === "/admin/bench/ask") && req.method === "POST") {
      const out = (code, o) => { res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(o, null, 2)); };
      let b; try { b = JSON.parse(await textOf(req, 6e6)); } catch (e) { return out(400, { error: "The call must be sent as JSON." }); }
      try { return out(200, path.endsWith("/run") ? await runway.run(b) : await runway.ask(b.method, b.path, b.body)); }
      catch (e) { return out(400, { error: String(e.message || e) }); }
    }
    // The bench's ear and the voices put forward for each player (see bench.js).
    if (path === "/admin/bench/listen" && req.method === "POST") { res.writeHead(202, { "content-type": "application/json" }); return res.end(JSON.stringify(await bench.listen())); }
    if (path === "/admin/bench/heard.json" && req.method === "GET") { res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); return res.end(JSON.stringify({ working: bench.working(), samples: bench.samples().length, heard: bench.heard(), picks: bench.picks() }, null, 2)); }
    if (path === "/admin/bench/picks" && req.method === "POST") {
      try { const p = bench.setPicks(JSON.parse(await textOf(req, 2e5))); res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ ok: true, players: p.players.length })); }
      catch (e) { res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify({ error: String(e.message || e) })); }
    }
    // A kept file sent up to Runway, to be used as a reference in a later call.
    const bu = /^\/admin\/bench\/upload\/([a-z0-9]+)\/(\d+\.[a-z0-9]{2,4})$/.exec(path);
    if (bu && req.method === "POST") {
      try { const u = await runway.upload(bu[1], bu[2]); res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify(u)); }
      catch (e) { res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify({ error: String(e.message || e) })); }
    }
    const bf = /^\/admin\/bench\/follow\/([a-z0-9]+)$/.exec(path);
    if (bf && req.method === "POST") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ following: runway.refollow(bf[1]) })); }
    const bfile = /^\/admin\/bench\/file\/([a-z0-9]+)\/(\d+\.[a-z0-9]{2,4})$/.exec(path);
    if (bfile && req.method === "GET") {
      const f = runway.file(bfile[1], bfile[2]); if (!f) return send(res, 404, shell("Not found", "<p>No such file.</p>"));
      const types = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4" };
      const buf = require("fs").readFileSync(f);
      res.writeHead(200, { "content-type": types[f.split(".").pop()] || "application/octet-stream", "content-length": buf.length, "cache-control": "private, max-age=3600" }); return res.end(buf);
    }
    // Everything a story holds, as one file, so a piece he wants kept can be copied out whole.
    const sj = /^\/admin\/story\/([a-z0-9-]+)\.json$/.exec(path);
    if (sj && req.method === "GET") { const j = records.getJob(sj[1]); res.writeHead(j ? 200 : 404, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); return res.end(JSON.stringify(j || { error: "No such story." }, null, 2)); }
    const m = /^\/admin\/story\/([a-z0-9-]+)(\/step)?$/.exec(path);
    if (m && !m[2] && req.method === "GET") { const html = story(m[1]); return html ? send(res, 200, html) : send(res, 404, shell("Not found", "<p>No such story.</p>")); }
    if (m && m[2] && req.method === "POST") {
      const id = m[1], j = records.getJob(id);
      if (j && !working.has(id)) { working.set(id, j.stage); page.advance(id).catch((e) => console.error(`step ${id}: ${e.message}`)).finally(() => working.delete(id)); }
      return go(res, `/admin/story/${id}`);
    }
    return send(res, 404, shell("Not found", "<p>Nothing at that address.</p>"));
  }
  return { handle, signedIn, token, working };
}

module.exports = { makeAdmin, STAGE_NAMES };
