// Admin, organized by stage. It shows what the line holds and lets one person take a step. Nothing here runs by
// itself: News Shirt is read when he asks, and a story moves one stage when he asks.
// It opens with the key in ADMIN_KEY. With no key set, nobody is let in.
const crypto = require("crypto");
const { esc, serveFile } = require("./feed.js");
const { SETTINGS, TITLES, HANDED, labelOf } = require("./settings.js");

const STAGE_NAMES = {
  pitch: "Pitch", wish: "The writers' wishes", pick: "The head writer sends few on", treatment: "Treatment", casting: "Casting",
  treatment_notes: "Notes on the treatment", treatment_revision: "Treatment, revised", script: "Script", read: "The read",
  script_revision: "Script, revised", ruling: "The head writer's ruling", screen: "Ready for the screen",
};

function makeAdmin({ cfg, records, page, prompts, cost, bucket, feed, settings, runway, bench, productions, screen }) {
  const token = () => crypto.createHash("sha256").update(`shorts-admin:${cfg.adminKey}`).digest("hex");
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const cookieOf = (req) => Object.fromEntries(String(req.headers.cookie || "").split(";").map((p) => p.trim().split("=")).filter((p) => p.length === 2));
  const signedIn = (req) => !!cfg.adminKey && same(String(cookieOf(req).shorts_admin || ""), token());
  const working = new Map(); // story id -> the stage being run now. In memory: a restart forgets it, and the step with it.

  const shell = (title, body, wide = false) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${esc(title)}</title>
<style>
  body { margin: 0 auto; max-width: ${wide ? 1280 : 980}px; padding: 24px 20px 80px; font: 15px/1.5 system-ui, sans-serif; color: #1a1a1a; background: #fafaf8; }
  h1 { font-size: 22px; margin: 0 0 4px; } h2 { font-size: 17px; margin: 32px 0 8px; border-bottom: 1px solid #ddd; padding-bottom: 4px; } h3 { font-size: 15px; margin: 20px 0 6px; }
  nav a { margin-right: 16px; } a { color: #0b57d0; } table { border-collapse: collapse; width: 100%; } th, td { text-align: left; padding: 6px 10px 6px 0; border-bottom: 1px solid #e6e6e2; vertical-align: top; }
  th { font-weight: 600; font-size: 13px; color: #555; } .dim { color: #777; } .warn { color: #a14a00; } .ok { color: #1a6b2f; }
  button { font: inherit; padding: 5px 12px; border: 1px solid #999; border-radius: 6px; background: #fff; cursor: pointer; }
  dl { margin: 0; } dt { font-weight: 600; font-size: 13px; color: #555; margin-top: 8px; } dd { margin: 0 0 0 0; white-space: pre-wrap; } ol, ul { margin: 4px 0; padding-left: 22px; }
  .card { background: #fff; border: 1px solid #e2e2dc; border-radius: 8px; padding: 12px 16px; margin: 10px 0; } input[type=password] { font: inherit; padding: 6px 8px; width: 280px; } input[type=text], select { font: inherit; padding: 5px 8px; } textarea { font: inherit; width: 100%; box-sizing: border-box; padding: 8px; min-height: 130px; } details { margin: 6px 0; } summary { cursor: pointer; }
</style></head><body>
<nav><a href="/admin">Shorts</a><a href="/admin/texts">Texts</a><a href="/admin/settings">Settings</a><a href="/admin/bench">Productions</a><a href="/admin/triage">Triage</a><a href="/" target="_blank">The feed</a></nav>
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
    const all = [...new Set([...page.allTexts(), ...screen.allTexts()])];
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

  // His triage sits at the animatic: the piece as planned, in first frames and read lines, before anything is shot.
  function triage() {
    const waiting = records.jobs().filter((j) => j.state === "ready for the screen" && j.screen && j.screen.stage === "triage");
    const one = (j) => {
      const v = productions.view(j.id), s = j.screen, est = (s.animatic || {}).shoot || { shots: [], seconds: 0, credits: 0 };
      const act = (verdict, label, note) => `<form method="post" action="/admin/screen/${esc(j.id)}/triage" style="margin:8px 0"><input type="hidden" name="verdict" value="${verdict}">${note ? `<p><textarea name="note" placeholder="${esc(note)}" style="min-height:60px"></textarea></p>` : ""}<button>${esc(label)}</button></form>`;
      return `<div class="card"><h2 style="margin-top:0;border:0">${esc(v.title)}</h2><p class="dim">${esc(v.headline)}</p>
<div style="display:flex;gap:20px;flex-wrap:wrap"><div style="flex:0 0 270px"><video src="/admin/screen/file/${esc(j.id)}/animatic.mp4" controls preload="metadata" style="width:100%"></video><p class="dim">The animatic, ${esc(String((s.animatic || {}).seconds || ""))} seconds.</p></div>
<div style="flex:1;min-width:280px"><p><b>The look:</b> ${esc((s.look || {}).by || "")}. ${esc((s.look || {}).why || "")}</p><p><b>The scene:</b> ${esc(s.plan.scene)}</p><p><b>Where everyone is:</b> ${esc(s.plan.floor)}</p><p><b>The line:</b> ${esc(s.plan.line)}</p>
<p><b>Continuity on the first frames:</b> ${esc(s.boards_together || "")}</p>
<p><b>The shoot would be</b> ${est.shots.length} shots, ${est.seconds} seconds of film, about ${est.credits} Runway credits. ${runway.cap() - runway.counted() < est.credits ? `<span class="warn">That is more than the ${Math.max(0, Math.round(runway.cap() - runway.counted()))} credits left under the cap.</span>` : ""}</p>
${act("shoot", "Shoot it")}<details><summary>Send it back</summary>${act("boards", "Back to the first frames, with this note", "What is wrong with the frames")}${act("plan", "Back to the director's plan, with this note", "What is wrong with the plan")}${act("kill", "Stop this production", "Why")}</details>
<p><a href="/admin/bench?p=${encodeURIComponent(j.id)}&tab=sets">See the looks and the first frames</a></p></div></div>
<table><tr><th>Shot</th><th>What it is for</th><th>Who</th><th>Lines</th><th>Continuity</th></tr>${s.plan.shots.map((sh) => `<tr><td>${esc(sh.id)}<br><span class="dim">${esc(sh.size)}</span></td><td>${esc(sh.shows)}<br><span class="dim">${esc(sh.camera)}</span></td><td>${esc(sh.who.join(", "))}</td><td>${esc(sh.covers.join(", "))}</td><td>${((s.boards || {})[sh.id] || {}).check ? (s.boards[sh.id].check.holds ? `<span class="ok">holds</span>` : `<span class="warn">${esc(s.boards[sh.id].check.fault)}</span>`) : ""}</td></tr>`).join("")}</table></div>`;
    };
    return shell("Triage", `<h1>Triage</h1><p class="dim">A production waits here when its animatic is made. Nothing is shot until you say so.</p>${waiting.map(one).join("") || "<p>Nothing is waiting.</p>"}`, true);
  }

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
    // A one-off (Dec 14, 2026, his word: "Go back to the scripts we had"): a kept script that was given the pass for
    // place and opening is put back as it was. What the pass wrote is kept beside it, out of the line's way.
    const us = /^\/admin\/unstage\/([a-z0-9-]+)$/.exec(path);
    if (us && req.method === "POST") {
      const job = records.getJob(us[1]), a = job && job.attempts[job.attempts.length - 1];
      const out = (o) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
      if (!a || !a.script_before_restage) return out({ id: us[1], undone: false, why: "No restaged script on this story." });
      const before = a.script_before_restage, same = (x) => x && JSON.stringify(x) === JSON.stringify(before);
      a.restage_undone = { at: new Date().toISOString(), script: a.script_3, restaged: a.restaged };
      if (same(a.script_2) || same(a.script)) delete a.script_3; else a.script_3 = before;
      delete a.script_before_restage; delete a.restaged;
      records.saveJob(job);
      return out({ id: us[1], undone: true, script_is: a.script_3 ? "script_3" : a.script_2 ? "script_2" : "script" });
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
    // The screen: one step at a time on a production, his triage, and his word to publish (see screen.js).
    const sx = /^\/admin\/screen\/([a-z0-9-]+)\/(step|triage|retake|publish)$/.exec(path);
    if (sx && req.method === "POST") {
      const id = sx[1], key = `screen:${id}`, back = `/admin/bench?p=${encodeURIComponent(id)}`;
      if (sx[2] === "step") {
        const j = records.getJob(id);
        if (j && !working.has(key)) { working.set(key, (j.screen || { stage: "plan" }).stage); screen.advance(id).catch((e) => console.error(`screen ${id}: ${e.stack || e}`)).finally(() => working.delete(key)); }
        return go(res, back);
      }
      if (sx[2] === "triage") { const b = await bodyOf(req); try { screen.triage(id, String(b.verdict || ""), String(b.note || "").slice(0, 4000)); } catch (e) { return send(res, 400, shell("Triage", `<p class="warn">${esc(String(e.message || e))}</p>`)); } return go(res, b.verdict === "shoot" || b.verdict === "kill" ? back : "/admin/triage"); }
      if (sx[2] === "retake") { const b = await bodyOf(req); try { screen.retake(id, String(b.verdict || "")); } catch (e) { return send(res, 400, shell("The shots that did not hold", `<p class="warn">${esc(String(e.message || e))}</p>`)); } return go(res, back); }
      try { await screen.publish(id); } catch (e) { return send(res, 400, shell("Publish", `<p class="warn">${esc(String(e.message || e))}</p>`)); }
      return go(res, back);
    }
    const scj = /^\/admin\/screen\/([a-z0-9-]+)\.json$/.exec(path);
    if (scj && req.method === "GET") { const j = records.getJob(scj[1]); res.writeHead(j ? 200 : 404, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); return res.end(JSON.stringify(j ? { id: j.id, state: j.state, working: working.get(`screen:${j.id}`) || "", screen: j.screen ? { ...j.screen, uris: undefined } : null } : { error: "No such story." }, null, 2)); }
    const sf = /^\/admin\/screen\/file\/([a-z0-9-]+)\/([a-z0-9_]+\.(?:mp4|mp3|jpg))$/.exec(path);
    if (sf && req.method === "GET") {
      const f = screen.fileFor(sf[1], sf[2]); if (!f) return send(res, 404, shell("Not found", "<p>No such file.</p>"));
      return serveFile(req, res, f, { mp4: "video/mp4", mp3: "audio/mpeg", jpg: "image/jpeg" }[f.split(".").pop()], "private, no-store");
    }
    if (path === "/admin/bench" && req.method === "GET") {
      const q = new URL(req.url, "http://x").searchParams;
      return send(res, 200, shell("Productions", productions.html({ p: q.get("p") || "", tab: q.get("tab") || "", account: await runway.gone(), working: (id) => working.get(`screen:${id}`) || "" }), true));
    }
    // Filing what was made under a production and a kind (see productions.js).
    if (path === "/admin/bench/filed" && req.method === "POST") {
      try { const m = productions.file(JSON.parse(await textOf(req, 2e5))); res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ ok: true, filed: Object.keys(m).length })); }
      catch (e) { res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify({ error: String(e.message || e) })); }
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
