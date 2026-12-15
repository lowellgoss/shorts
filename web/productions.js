// The review page (Lowell, Dec 14, 2026): one production to a page. A production is a story the head writer ruled
// to shoot, named by its piece. Each has a summary of the story on top and then what has been made for it, by kind:
// videos, cast, voices, costumes, plates, sets. What was made on the bench belongs to a production because it was
// filed there: a call says which production and what kind when it is sent, and what was made before that is filed
// by hand in runway/filed.json. Nothing here reads a label to decide what a thing is.
const { esc } = require("./feed.js");

const FILED = "runway/filed.json";
const TABS = [["videos", "Videos"], ["cast", "Cast"], ["voices", "Voices"], ["costumes", "Costumes"], ["plates", "Plates"], ["sets", "Sets"]];
const KINDS = ["video", "costume", "set", "prop", "plate", "voice", "test", "look", "board", "sound", "animatic", "cut", "final"];
const ORDER = ["literalist", "aggrieved", "proceduralist", "authority", "plain_one", "booster", "professional_voice", "convert"];

function makeProductions({ records, runway, bench, prompts, store }) {
  const company = () => require("./company.json").players;
  const made = () => runway.entries().filter((e) => (e.files || []).some((f) => f.name));
  const filedMap = () => store.readJson(FILED, {});
  // Where a thing is filed: what the call itself said, or what was filed by hand afterwards.
  const filing = (e, map) => { const f = map[e.id] || {}; return { productions: [].concat(f.productions || e.production || []), kind: f.kind || e.kind || "" }; };
  function file(map) {
    if (!map || typeof map !== "object" || Array.isArray(map)) throw new Error("Send { <entry id>: { productions: [story ids], kind } }.");
    const next = { ...filedMap() };
    for (const [id, v] of Object.entries(map)) {
      if (v === null) { delete next[id]; continue; }
      if (!v || !KINDS.includes(v.kind) || !Array.isArray(v.productions)) throw new Error(`For ${id}: a kind (${KINDS.join(", ")}) and a list of productions.`);
      next[id] = { productions: v.productions.map(String), kind: v.kind };
    }
    return store.writeJson(FILED, next);
  }

  const latest = (job) => (job.attempts || [])[(job.attempts || []).length - 1] || {};
  const pieceOf = (job) => { const a = latest(job); const p = (job.pitches || []).find((x) => x.key === a.pitch) || {}; return { title: p.title || job.headline || job.id, pitch: p.pitch || "" }; };
  // The productions: every story ruled to shoot, the newest ruling first.
  const list = () => records.jobs().filter((j) => j.state === "ready for the screen").map((j) => ({ id: j.id, title: pieceOf(j).title, headline: j.headline || "" })).sort((a, b) => a.title.localeCompare(b.title));

  const personOf = (id) => { const m = /The person\. ([^\n]+)/.exec(prompts.get(`company/${id}`) || ""); return m ? m[1] : ""; };
  function player(id) {
    const c = company()[id] || {}, heard = bench.heard()[c.voice] || {};
    const plate = c.plate && runway.file(c.plate.entry, c.plate.file) ? `/admin/bench/file/${c.plate.entry}/${c.plate.file}` : "";
    return { id, name: id.replace(/_/g, " "), person: personOf(id), voice: c.voice || "", sample: heard.file ? `/admin/bench/file/${heard.id}/${heard.file}` : "", heard: [heard.sounds_like, heard.apparent_age, heard.accent].filter(Boolean).join(", "), quality: heard.quality || "", plate };
  }

  // Everything one production holds, as data.
  function view(id) {
    const job = records.jobs().find((j) => j.id === id); if (!job) return null;
    const a = latest(job), piece = pieceOf(job), script = a.script_3 || a.script_2 || a.script || {}, t = a.treatment_2 || a.treatment || {};
    const map = filedMap(), mine = made().filter((e) => filing(e, map).productions.includes(id)).reverse();
    const of = (...kinds) => mine.filter((e) => kinds.includes(filing(e, map).kind));
    const cast = (a.cast || []).map((c) => ({ role: c.role, why: c.why, to_lane: !!c.to_lane, ...player(c.player) }));
    // What the screen cut and joined on the volume, shown beside what Runway made.
    const sc = job.screen || null, here = (sc ? sc.made || [] : []).map((m) => ({ id: `${id}/${m.name}`, label: m.label, kind: m.kind, at: m.at, model: "joined on the volume", local: `/admin/screen/file/${id}/${m.name}`, files: [{ name: m.name, type: m.type }] })).reverse();
    const mine2 = (...kinds) => [...here.filter((e) => kinds.includes(e.kind)), ...of(...kinds)];
    return {
      id, title: piece.title, headline: job.headline || "", test: !!job.test, pitch: piece.pitch,
      who: t.who || "", where: script.place || t.where || "", seconds: script.seconds || null,
      ruling: (a.ruling || {}).ruling || "", reaction: (a.ruling || {}).reaction || null,
      cast, finals: mine2("final"), cuts: mine2("cut"), animatics: mine2("animatic"), videos: of("video"), costumes: of("costume"), sets: of("set"), props: of("prop"), looks: of("look"), boards: of("board"), sounds: of("sound"), lines: of("voice"),
      screen: sc ? { retake: sc.retake || null, go_on: !!sc.go_on, stage: sc.stage, blocked: sc.blocked || "", look: sc.look || null, cut: sc.cut || null, last_look: sc.last_look || null, shoot: (sc.animatic || {}).shoot || null, music_not_made: (sc.sound || {}).music_not_made || "" } : null,
    };
  }
  // What belongs to no production: the tests of the tools. The samples of voices he did not pick are left out
  // (his word, Dec 14: "remove all the voices we didn't select"); they stay on the volume and in the ledger.
  function unfiled() {
    const map = filedMap(), plates = new Set(Object.values(company()).map((c) => (c.plate || {}).entry));
    return made().filter((e) => !filing(e, map).productions.length && filing(e, map).kind !== "voice" && !plates.has(e.id) && !bench.samples().some((s) => s.id === e.id)).reverse();
  }

  // The page.
  const media = (e, w = 240) => e.files.filter((f) => f.name).map((f) => { const u = e.local || `/admin/bench/file/${e.id}/${f.name}`; return /^image\//.test(f.type) ? `<a href="${u}"><img src="${u}" loading="lazy" style="width:100%"></a>` : /^video\//.test(f.type) ? `<video src="${u}" controls preload="metadata" style="width:100%"></video>` : `<audio src="${u}" controls preload="none" style="width:100%"></audio>`; }).join("");
  const tile = (e, w = 240) => `<div class="card" style="width:${w}px;margin:0;box-sizing:border-box">${media(e, w)}<p style="margin:6px 0 2px"><b>${esc(e.label)}</b></p><p class="dim" style="font-size:13px;margin:0">${esc(e.model || e.path || "")} · ${Number.isFinite(e.credits) ? `${e.credits} credits` : `about ${e.estimate} credits`} · ${esc(String(e.at).slice(0, 16).replace("T", " "))}</p></div>`;
  const grid = (es, w, none) => es.length ? `<div style="display:flex;flex-wrap:wrap;gap:12px">${es.map((e) => tile(e, w)).join("")}</div>` : `<p class="dim">${esc(none)}</p>`;
  const playerCard = (p, { face = true, voice = true, role = true, w = 230 } = {}) => `<div class="card" style="width:${w}px;margin:0;box-sizing:border-box">${role && p.role ? `<h3 style="margin-top:0">${esc(p.role)}</h3><p style="margin:0 0 6px">played by <b>${esc(p.name)}</b></p>` : `<h3 style="margin-top:0">${esc(p.name)}</h3>`}${face ? (p.plate ? `<a href="${p.plate}"><img src="${p.plate}" loading="lazy" style="width:100%"></a>` : `<p class="warn">No plate yet.</p>`) : ""}${voice ? `<p style="margin:6px 0"><b>Voice: ${esc(p.voice || "none")}</b></p>${p.sample ? `<audio src="${p.sample}" controls preload="none" style="width:100%"></audio>` : ""}` : ""}${face && voice ? `<p class="dim" style="font-size:13px">${esc(p.person)}</p>${p.why ? `<details><summary class="dim">Why this player</summary><p style="font-size:13px">${esc(p.why)}</p></details>` : ""}` : ""}${voice && !face ? `<p class="dim" style="font-size:13px">${esc([p.heard, p.quality].filter(Boolean).join(". "))}</p>` : ""}</div>`;
  const row = (cards) => `<div style="display:flex;flex-wrap:wrap;gap:12px">${cards.join("")}</div>`;

  function tabBody(v, tab) {
    if (tab === "cast") return v.cast.length ? row(v.cast.map((p) => playerCard(p))) : `<p class="dim">Nobody is cast.</p>`;
    if (tab === "voices") return `${v.cast.length ? row(v.cast.map((p) => playerCard(p, { face: false, w: 300 }))) : `<p class="dim">Nobody is cast.</p>`}${v.lines.length ? `<h3>The lines, read</h3>${grid(v.lines, 240, "")}` : ""}${v.sounds.length ? `<h3>Sound made to the cut</h3>${grid(v.sounds, 240, "")}` : ""}`;
    if (tab === "plates") return v.cast.length ? row(v.cast.map((p) => playerCard(p, { voice: false, w: 340 }))) : `<p class="dim">Nobody is cast.</p>`;
    if (tab === "costumes") return grid(v.costumes, 300, "No costume has been made for this production.");
    if (tab === "sets") return `${v.looks.length ? `<h3>The looks offered</h3>${grid(v.looks, 240, "")}` : ""}${v.boards.length ? `<h3>The first frame of each shot</h3>${grid(v.boards, 240, "")}` : ""}${v.sets.length || !(v.looks.length || v.boards.length) ? `${v.looks.length ? "<h3>Set stills</h3>" : ""}${grid(v.sets, 300, "No set has been made for this production.")}` : ""}${v.props.length ? `<h3>Props</h3>${grid(v.props, 300, "")}` : ""}`;
    const sec = (title, es) => (es.length ? `<h3>${title}</h3>${grid(es, 240, "")}` : "");
    const byLine = v.finals.length + v.cuts.length + v.animatics.length;
    return `${sec("The finished short", v.finals.filter((e) => e.files[0].type === "video/mp4"))}${sec("The cuts", v.cuts)}${sec("The animatic", v.animatics)}${byLine && v.videos.length ? "<h3>Takes, and what was made by hand</h3>" : ""}${grid(v.videos, 240, byLine ? "" : "No video has been made for this production.")}`;
  }
  const count = (v, k) => ({ videos: v.videos.length + v.cuts.length + v.animatics.length + v.finals.filter((e) => e.files[0].type === "video/mp4").length, cast: v.cast.length, voices: v.cast.length, costumes: v.costumes.length, plates: v.cast.length, sets: v.sets.length + v.props.length + v.looks.length + v.boards.length })[k];
  // Where the production is on the screen, and the one thing that can be pressed next.
  function screenLine(v, working) {
    const names = require("./screen.js").STAGE_NAMES, sc = v.screen, stage = sc ? sc.stage : "plan";
    const post = (to, label, extra = "") => `<form method="post" action="/admin/screen/${esc(v.id)}/${to}" style="display:inline">${extra}<button>${esc(label)}</button></form>`;
    let act = "";
    if (working) act = `<span class="ok">Working on: ${esc(names[working] || working)}. Reload to see it finish.</span>`;
    else if (stage === "triage") act = `<a href="/admin/triage">Waiting for your triage</a>`;
    else if (stage === "retake") act = `<span class="warn">${sc.retake.shots.length} shot${sc.retake.shots.length === 1 ? "" : "s"} did not hold: ${esc(sc.retake.shots.map((x) => x.shot).join(", "))}.</span> ${post("retake", `Shoot them again, about ${sc.retake.credits} credits`, `<input type="hidden" name="verdict" value="again">`)} ${post("retake", "Go on with what was shot", `<input type="hidden" name="verdict" value="go_on">`)}`;
    else if (stage === "publish") act = `${sc.last_look ? `<span class="${sc.last_look.publish ? "ok" : "warn"}">The director says ${sc.last_look.publish ? "publish" : "do not publish"}: ${esc(sc.last_look.why)}</span> ` : ""}${post("publish", "Publish")}`;
    else if (stage === "published") act = `<span class="ok">Published.</span>`;
    else act = `${post("step", `Take the next step: ${names[stage] || stage}`)}${stage === "shoot" && sc.blocked ? ` ${post("retake", "Go on with what was shot", `<input type="hidden" name="verdict" value="go_on">`)}` : ""}`;
    return `<p style="margin:10px 0 0"><span class="dim">The screen:</span> ${sc ? `at ${esc(names[stage] || stage)}` : "not begun"} &nbsp; ${act} &nbsp; ${sc ? `<a class="dim" href="/admin/screen/${esc(v.id)}.json">the screen's record</a>` : ""}</p>${sc && sc.blocked ? `<p class="warn" style="margin:6px 0 0">${esc(sc.blocked)}</p>` : ""}${sc && sc.music_not_made ? `<p class="warn" style="margin:6px 0 0">${esc(sc.music_not_made)}</p>` : ""}`;
  }

  function html({ p, tab, account, working = () => "" }) {
    const prods = list();
    const special = p === "company" || p === "tests";
    const v = special ? null : view(p || (prods[0] || {}).id);
    const sel = special ? p : v ? v.id : "";
    const link = (id, text, sub) => `<a href="/admin/bench?p=${encodeURIComponent(id)}" style="display:block;padding:6px 10px;border-radius:6px;text-decoration:none;${id === sel ? "background:#1a1a1a;color:#fff" : "color:#1a1a1a"}">${esc(text)}${sub ? `<br><span style="font-size:12px;opacity:.65">${esc(sub)}</span>` : ""}</a>`;
    const nav = `<div style="flex:0 0 210px"><p class="dim" style="font-size:13px;margin:0 0 4px 10px">Productions</p>${prods.map((x) => link(x.id, x.title)).join("") || `<p class="dim" style="margin-left:10px">None ruled to shoot yet.</p>`}<p class="dim" style="font-size:13px;margin:18px 0 4px 10px">Shared</p>${link("company", "The company")}${link("tests", "Tests of the tools")}<p class="dim" style="font-size:12px;margin:18px 0 0 10px">${account && account.gone !== null ? `${account.gone} of ${runway.cap()} Runway credits gone` : `Cap ${runway.cap()} credits`}<br><a href="/admin/bench.json">Whole record</a></p></div>`;
    let main;
    if (p === "company") main = `<h1>The company</h1><p class="dim">Each player's plate beside the voice picked for them.</p>${row(ORDER.map((id) => playerCard(player(id), { role: false, w: 215 })))}`;
    else if (p === "tests") main = `<h1>Tests of the tools</h1><p class="dim">What was made on the bench and belongs to no production, newest first.</p>${grid(unfiled(), 240, "Nothing.")}`;
    else if (!v) main = `<h1>Productions</h1><p>No story has been ruled to shoot yet.</p>`;
    else {
      const t = TABS.some(([k]) => k === tab) ? tab : "videos";
      main = `<h1>${esc(v.title)}${v.test ? ` <span class="dim" style="font-size:14px;font-weight:400">test story</span>` : ""}</h1>
<div class="card"><p style="margin:0 0 6px"><span class="dim">The story:</span> ${esc(v.headline)}</p><p style="margin:0 0 6px">${esc(v.pitch)}</p>
<p class="dim" style="margin:0;font-size:13px">${[v.cast.map((c) => `${c.role}: ${c.name}`).join(" · "), v.seconds ? `${v.seconds} seconds` : "", v.ruling ? `ruled ${v.ruling}` : "", v.reaction && v.reaction.amused ? v.reaction.amused : ""].filter(Boolean).map(esc).join(" &nbsp;|&nbsp; ")} &nbsp;|&nbsp; <a href="/admin/story/${esc(v.id)}">the whole page</a></p>
${v.where ? `<details><summary class="dim">The place</summary><p style="font-size:14px">${esc(v.where)}</p></details>` : ""}${screenLine(v, working(v.id))}</div>
<div style="display:flex;gap:4px;border-bottom:1px solid #ccc;margin:18px 0 14px">${TABS.map(([k, name]) => `<a href="/admin/bench?p=${encodeURIComponent(v.id)}&tab=${k}" style="padding:7px 14px;text-decoration:none;border-radius:6px 6px 0 0;${k === t ? "background:#1a1a1a;color:#fff" : "color:#1a1a1a"}">${name} <span style="opacity:.6;font-size:12px">${count(v, k)}</span></a>`).join("")}</div>
${tabBody(v, t)}`;
    }
    return `<div style="display:flex;gap:28px;align-items:flex-start;margin-top:16px">${nav}<div style="flex:1;min-width:0">${main}</div></div>`;
  }

  return { list, view, unfiled, file, filed: filedMap, html, TABS, KINDS };
}

module.exports = { makeProductions };
