// The screen: from a script the head writer ruled to shoot, to a finished short (Lowell, Dec 9 to 14, 2026).
// The order he agreed: the director's plan with coverage; the look as stills (every cinematographer offers one,
// each with a place worked out with the set designer, and the director picks); costume and props; a first frame
// for every shot; music chosen; voices read; an animatic; his triage at the animatic; the shoot; a picture check;
// several edits, the director choosing; the players' voices, sound and music made to the cut; the finish; a last
// look with the stance; publish, on his word.
//
// Code is the skeleton and the model is the judgment. Roles read, look, judge and choose, and every answer is
// typed. Code owns who is asked what, counts, timing, which file is laid over which, state and cost. The one
// class of fault the screen exists to own is that the shots of a scene must agree with each other and with the
// script. Three things hold that, none of them a rule in a prompt: the director's plan says once where everyone
// is and which side of the frame each is on, and every later role is handed it; every shot begins from a first
// frame made from the same stills of the place, the costumes and the things; and one role, continuity, looks at
// the first frames together before anything is shot and at every take after.
//
// Nothing runs by itself. A production moves one stage when he asks, and nothing is shot before his triage.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const FORMAT = require("./format.json");
const { textFor } = require("./settings.js");

const str = { type: "string" }, bool = { type: "boolean" }, int = { type: "integer" }, numb = { type: "number" };
const arr = (items) => ({ type: "array", items });
const obj = (properties) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
const oneOf = (list) => ({ type: "string", enum: list });

// Counts and levels. First proposals, his to change.
const SCREEN = {
  cinematographers: ["commercial", "documentary", "drama", "broadcast"],
  editors: ["witness", "withheld", "detail"],
  shots: 8, props: 4, takes: 1, reshoots: 1, board_retries: 1, frames: 6, at_once: 3, effects: 4,
  take_seconds: { least: 3, most: 30 },
  levels: { voices: 1, own: 1, room: 0.22, effect: 0.6, music: 0.3 },
};
const STAGE_NAMES = {
  plan: "The director's plan", looks: "The looks, as stills", look_pick: "The director picks the look", dress: "Costume and props",
  boards: "The first frame of every shot", music: "Music chosen", voices: "Voices read", animatic: "The animatic", triage: "Your triage",
  shoot: "The shoot", check: "The picture check", retake: "Your word on the shots that did not hold", edits: "The edits", cut_pick: "The director picks the cut", sound: "Voices, sound and music to the cut",
  finish: "The finish", last_look: "The last look", publish: "Publish", published: "Published",
};

// What each call to Runway looks like, in one place. Prices are estimates in credits; Runway's own figure is kept
// in the ledger when it takes a call.
const TOOLS = {
  still: ({ prompt, refs = [] }) => ({ path: "text_to_image", estimate: 20, body: { model: "gpt_image_2", ratio: "1088:1920", promptText: prompt, ...(refs.length ? { referenceImages: refs.map((uri) => ({ uri })) } : {}) } }),
  // A take begins from its first frame: Runway takes that on image_to_video as promptImage, with the frame's own
  // shape kept (auto_720p). Learned from Runway's own refusals, Dec 14, 2026: text_to_video has no key for a frame.
  take: ({ prompt, first, refs = [], seconds }) => ({ path: "image_to_video", estimate: Math.ceil(15.8 * seconds), body: { model: "kling_4", ratio: "auto_720p", duration: seconds, promptText: prompt, promptImage: first, ...(refs.length ? { references: refs.map((uri) => ({ uri })) } : {}) } }),
  speech: ({ text, voice }) => ({ path: "text_to_speech", estimate: Math.max(1, Math.ceil(text.length / 50)), body: { model: "eleven_v4", promptText: text, voice: { type: "runway-preset", presetId: voice } } }),
  revoice: ({ uri, voice }) => ({ path: "speech_to_speech", estimate: 2, body: { model: "eleven_multilingual_sts_v2", media: { type: "video", uri }, voice: { type: "runway-preset", presetId: voice } } }),
  effect: ({ prompt, seconds }) => ({ path: "sound_effect", estimate: 2, body: { model: "eleven_text_to_sound_v2", promptText: prompt, duration: seconds } }),
  // Music: Runway's text_to_music, found by its own refusals on Dec 14, 2026 (model, duration up to 600, instrumental).
  // Not yet run for real: the first piece's composer asked for none.
  music: ({ prompt, seconds }) => ({ path: "text_to_music", estimate: Math.ceil(seconds / 3) + 1, body: { model: "eleven_music_v2_5", promptText: prompt, duration: seconds, instrumental: true } }),
};

const FORMS = {
  // The plan is asked for in two parts, the scene and then the shots: asked for whole, the first real plan ran
  // past 8,000 and then past five minutes (Dec 14, 2026).
  scene: (roles) => obj({
    scene: str, floor: str, line: str,
    people: arr(obj({ role: oneOf(roles), called: arr(str), where: str, side: oneOf(["left", "right", "center"]) })),
    props: arr(obj({ name: str, what: str })),
  }),
  shots: (roles) => obj({
    shots: arr(obj({ id: str, shows: str, size: oneOf(["wide", "medium", "close", "detail"]), who: arr(oneOf(roles)), camera: str, direction: str, covers: arr(int), listening: bool })),
    sequence: arr(obj({ shot: str, lines: arr(int) })),
    note: str,
  }),
  look: obj({ playing_at: str, light: str, camera: str, colors: str, edge: str, why: str }),
  place: obj({ place: str, details: arr(str), colors: str, photograph: str }),
  look_pick: obj({ pick: oneOf(SCREEN.cinematographers), why: str }),
  costume: (roles) => obj({ costumes: arr(obj({ role: oneOf(roles), wears: str, colors: str })) }),
  board: obj({ photograph: str }),
  board_check: obj({ boards: arr(obj({ shot: str, holds: bool, fault: str })), together: str }),
  music_brief: obj({ music: bool, what: str, with_or_against: str, turn: str, stop: str }),
  picture_check: obj({ holds: bool, faults: str, usable: str }),
  take_log: obj({ heard: arr(obj({ line: int, text: str, from: numb, to: numb })) }),
  edit: obj({ whose: str, cut: arr(obj({ take: str, from: numb, to: numb, heard_take: str, heard_from: numb })), left_out: str, sound_wanted: str, missing: str }),
  cut_pick: obj({ pick: oneOf(SCREEN.editors), why: str, note: str }),
  sound: obj({ room: str, sounds: arr(obj({ what: str, at: numb, seconds: numb })), break_called_for: str }),
  music: obj({ music: bool, prompt: str, from: numb, to: numb, why: str }),
  last_look: obj({ publish: bool, great: str, missed: str, why: str, stance: obj({ who_takes_the_hit: str, what_for: str, taken_as_fact: bool, holds: bool, why: str }) }),
};

const block = (title, value) => `## ${title}\n${typeof value === "string" ? value : JSON.stringify(value, null, 1)}`;
const material = (...pairs) => pairs.filter(([, v]) => v !== undefined && v !== null && v !== "").map(([t, v]) => block(t, v)).join("\n\n");
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const r2 = (x) => Math.round(x * 100) / 100;
// A few things at once, the rest waiting their turn. The first failure is thrown after all have ended.
async function each(items, n, fn) {
  const fails = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const it = items[i++]; try { await fn(it); } catch (e) { fails.push(e); } } }));
  if (fails.length) throw fails[0];
}

function makeScreen({ cfg, store, prompts, model, records, runway, media, bucket = null, feed = null }) {
  const maker = cfg.models.maker, judge = cfg.models.judge, ear = cfg.models.ear || "gemini-3.5-flash";
  const company = () => require("./company.json").players;
  const save = (job) => records.saveJob(job);
  const dirOf = (job) => path.join(store.dir, "screen", job.id);
  const local = (job, name) => path.join(dirOf(job), name);
  const latest = (job) => job.attempts[job.attempts.length - 1];
  const scriptOf = (job) => { const a = latest(job); return a.script_3 || a.script_2 || a.script; };
  const numbered = (script) => script.lines.map((l, i) => ({ n: i + 1, kind: l.kind, who: l.who, text: l.text }));
  const personOf = (player) => { const m = /The person\. ([^\n]+)/.exec(prompts.get(`company/${player}`) || ""); return m ? m[1] : ""; };
  const castOf = (job) => (latest(job).cast || []).map((c) => ({ role: c.role, player: c.player, person: personOf(c.player), voice: (company()[c.player] || {}).voice || "", plate: (company()[c.player] || {}).plate || null }));
  const pieceOf = (job) => { const p = (job.pitches || []).find((x) => x.key === latest(job).pitch) || {}; return { title: p.title || job.headline, pitch: p.pitch || "" }; };

  // A local file made for a production, listed so the review page can show it.
  function keep(job, name, label, kind) {
    const s = job.screen, type = name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".mp3") ? "audio/mpeg" : "image/jpeg";
    s.made = s.made.filter((m) => m.name !== name);
    s.made.push({ name, label, kind, type, at: new Date().toISOString() });
    return local(job, name);
  }
  // One role asked one thing. Every screen role is handed the sheet of facts whole. Room for an answer is wide: the
  // first real plan was cut off at 8,000 (Dec 14, 2026), and room not used costs nothing.
  const ask = (job, label, { texts, user, schema, by = maker, images = null, audio = null, room = 16000 }) => model.ask({
    model: by, system: prompts.join(texts) + textFor(job.settings, label), user: [block("The sheet of facts about this piece", FORMAT), user].filter(Boolean).join("\n\n"),
    schema, maxTokens: room, images, audio, label: `screen:${job.screen.stage}:${label}`, job: job.id, timeoutMs: 600000, stream: true,
  });
  // One call to Runway, kept under a name on the production so that taking the step again does not pay twice.
  async function call(job, key, kind, label, spec) {
    const s = job.screen; let id = s.calls[key];
    if (id) { const was = runway.entries().find((e) => e.id === id); if (!was || !["started", "succeeded"].includes(was.status)) { id = null; delete s.calls[key]; } }
    if (!id) {
      const r = await runway.run({ label: `${pieceOf(job).title}: ${label}`.slice(0, 118), production: job.id, kind, ...spec });
      if (!r.ok) throw new Error(`${label}: Runway turned the call away (${r.status}): ${JSON.stringify(r.answer).slice(0, 300)}`);
      id = s.calls[key] = r.id; save(job);
    }
    const e = await runway.done(id);
    const f = (e.files || []).find((x) => x.name);
    if (e.status !== "succeeded" || !f) { delete s.calls[key]; save(job); throw new Error(`${label}: ${e.status === "succeeded" ? "nothing came back" : e.status}${e.failure ? `: ${e.failure}` : ""}`); }
    return { id: e.id, name: f.name };
  }
  const fileOf = (made) => runway.file(made.id, made.name);
  // A file sent up to Runway to be used as a reference. Runway keeps it a day; it is sent again after twenty hours.
  async function uri(job, ref) {
    const s = job.screen, k = ref.id ? `${ref.id}/${ref.name}` : path.relative(store.dir, ref.file), had = s.uris[k];
    if (had && Date.now() - Date.parse(had.at) < 20 * 3600000) return had.uri;
    const u = ref.id ? await runway.upload(ref.id, ref.name) : await runway.uploadFile(ref.file, path.basename(ref.file));
    s.uris[k] = { uri: u.uri, at: new Date().toISOString() };
    return u.uri;
  }
  // A picture made small enough to show a judge.
  async function shown(job, file, label, at = 0) {
    const out = local(job, `seen/${crypto.createHash("sha1").update(`${file}@${at}`).digest("hex").slice(0, 16)}.jpg`);
    if (!fs.existsSync(out)) await media.still(file, at, out, 480);
    return { mime: "image/jpeg", data: fs.readFileSync(out).toString("base64"), label };
  }
  async function shownAcross(job, file, n, label) {
    const d = await media.duration(file), out = [];
    for (let i = 0; i < n; i++) { const at = r2(d * (i + 0.5) / n); out.push(await shown(job, file, `${label}, at ${at} seconds`, at)); }
    return out;
  }
  async function listen(job, file, user, texts, label) {
    const mp3 = local(job, `heard/${crypto.createHash("sha1").update(file).digest("hex").slice(0, 16)}.mp3`);
    if (!fs.existsSync(mp3)) await media.sound(file, 0, await media.duration(file), mp3);
    return ask(job, label, { by: ear, texts, user, schema: FORMS.take_log, audio: { mime: "audio/mp3", data: fs.readFileSync(mp3).toString("base64") } });
  }

  // What every role downstream of the plan is handed about where people are.
  const planFor = (s) => ({ scene: s.plan.scene, floor: s.plan.floor, line: s.plan.line, people: s.plan.people, props: s.plan.props });
  const roleOfLine = (s, line) => { const who = String(line.who || "").trim().toLowerCase(); const p = s.plan.people.find((x) => x.role.toLowerCase() === who || (x.called || []).some((c) => c.trim().toLowerCase() === who)); return p ? p.role : ""; };
  // How long each line of the script takes, in seconds. A read line takes as long as its reading; the time left
  // from the writer's own length is shared among the lines of action.
  function lineSeconds(job) {
    const s = job.screen, script = scriptOf(job), read = (n) => (s.voices[n] || {}).seconds || 0;
    const said = script.lines.reduce((a, l, i) => a + (l.kind === "speech" ? read(i + 1) + 0.25 : 0), 0);
    const acts = script.lines.filter((l) => l.kind !== "speech").length;
    const each = acts ? clamp(((script.seconds || 20) - said) / acts, 0.8, 4) : 0;
    return script.lines.map((l, i) => r2(l.kind === "speech" ? read(i + 1) + 0.25 : each));
  }
  const takeSeconds = (job, shot) => { const secs = lineSeconds(job); return clamp(Math.ceil(shot.covers.reduce((a, n) => a + (secs[n - 1] || 0), 0) + 1), SCREEN.take_seconds.least, SCREEN.take_seconds.most); };
  const shootEstimate = (job) => { const shots = job.screen.plan.shots.map((sh) => ({ shot: sh.id, seconds: takeSeconds(job, sh) })); const seconds = shots.reduce((a, x) => a + x.seconds, 0) * SCREEN.takes; return { shots, seconds, credits: Math.ceil(seconds * 15.8) }; };

  const EYE = ["house", "screen/eye"];
  const cine = (f, step) => [...EYE, "screen/cinematographer", `screen/cinematographer_${f}`, step];

  const STAGES = {
    // The director reads the script and says how it is to be shot: where everyone is, which side of the frame each
    // is on, the shots, and an order for the animatic. That order is not handed to the editors (his, Dec 14).
    plan: {
      needs: () => ["house", "director", "screen/eye", "screen/step_plan"],
      run: async (job) => {
        const s = job.screen, script = scriptOf(job), cast = castOf(job), roles = cast.map((c) => c.role), a = latest(job);
        const given = [["The treatment", a.treatment_2 || a.treatment], ["The script, its lines numbered", numbered(script)], ["The cast", cast.map(({ role, player, person }) => ({ role, player, person }))], ["Your note from triage", s.notes.length ? s.notes[s.notes.length - 1].note : ""]];
        if (!s.plan_scene) { s.plan_scene = await ask(job, "director", { by: judge, texts: STAGES.plan.needs(), schema: FORMS.scene(roles), user: material(...given, ["What is asked now", "The scene as a place: what happens, where everyone and everything is, the line, which side of the frame each person is on with the names the script uses for them, and the things. The shots come next."]) }); save(job); }
        const g = { ...s.plan_scene, ...(await ask(job, "director", { by: judge, room: 24000, texts: STAGES.plan.needs(), schema: FORMS.shots(roles), user: material(...given, ["The scene as you have set it", s.plan_scene], ["What is asked now", "The shots, and an order for the animatic."]) })) };
        const n = script.lines.length, ids = new Set(), okLines = (ls) => [...new Set((ls || []).filter((x) => Number.isInteger(x) && x >= 1 && x <= n))];
        g.shots = (g.shots || []).filter((sh) => sh.id && !ids.has(sh.id) && ids.add(sh.id)).slice(0, SCREEN.shots).map((sh) => ({ ...sh, covers: okLines(sh.covers).sort((x, y) => x - y) })).filter((sh) => sh.covers.length);
        g.sequence = (g.sequence || []).map((q) => ({ shot: q.shot, lines: okLines(q.lines) })).filter((q) => ids.has(q.shot) && g.shots.some((sh) => sh.id === q.shot) && q.lines.length);
        g.props = (g.props || []).slice(0, SCREEN.props);
        if (!g.shots.length || !g.sequence.length) throw new Error("The plan came back with no shots or no order.");
        const planned = new Set(g.sequence.flatMap((q) => q.lines));
        delete s.plan_scene;
        s.plan = { ...g, lines_not_in_the_order: script.lines.map((l, i) => i + 1).filter((x) => !planned.has(x)) };
        s.stage = "looks";
      },
    },
    // Every cinematographer offers a way to shoot it, each with a place worked out with the set designer, and
    // each offer is seen as a still of the empty place.
    looks: {
      needs: () => [...new Set([...SCREEN.cinematographers.flatMap((f) => cine(f, "screen/step_look")), "screen/set_designer", "screen/step_place"])],
      run: async (job) => {
        const s = job.screen, script = scriptOf(job); s.looks = s.looks || {};
        await each(SCREEN.cinematographers, SCREEN.at_once, async (f) => {
          const L = s.looks[f] = s.looks[f] || {};
          if (!L.look) { L.look = await ask(job, `cinematographer_${f}`, { texts: cine(f, "screen/step_look"), schema: FORMS.look, user: material(["The script", numbered(script)], ["The director's plan", planFor(s)], ["The shots", s.plan.shots]) }); save(job); }
          if (!L.place) { L.place = await ask(job, "set_designer", { texts: [...EYE, "screen/set_designer", "screen/step_place"], schema: FORMS.place, user: material(["The script", numbered(script)], ["The director's plan", planFor(s)], ["The cinematographer's offer", L.look]) }); save(job); }
          if (!L.still) { L.still = await call(job, `look:${f}`, "look", `the place, ${f}`, TOOLS.still({ prompt: `${L.place.photograph}\n\nA photograph of the place with nobody in it. No lettering added.` })); save(job); }
        });
        s.stage = "look_pick";
      },
    },
    look_pick: {
      needs: () => ["house", "director", "screen/eye", "screen/step_look_pick"],
      run: async (job) => {
        const s = job.screen, images = [];
        for (const f of SCREEN.cinematographers) images.push(await shown(job, fileOf(s.looks[f].still), `The offer of the cinematographer called ${f}`));
        const g = await ask(job, "director", { by: judge, room: 32000, texts: STAGES.look_pick.needs(), schema: FORMS.look_pick, images,
          user: material(["The script", numbered(scriptOf(job))], ["Your plan", planFor(s)], ["The offers", SCREEN.cinematographers.map((f) => ({ cinematographer: f, look: s.looks[f].look, place: s.looks[f].place }))]) });
        s.look = { by: g.pick, why: g.why };
        s.stage = "dress";
      },
    },
    // Costume works to the chosen look. Each player is then seen in costume, and each thing the scene needs is
    // seen by itself. These stills are what every first frame is made from.
    dress: {
      needs: () => [...EYE, "screen/costume_designer", "screen/step_costume"],
      run: async (job) => {
        const s = job.screen, cast = castOf(job), L = s.looks[s.look.by];
        if (!s.costumes) {
          const g = await ask(job, "costume_designer", { texts: STAGES.dress.needs(), schema: FORMS.costume(cast.map((c) => c.role)),
            user: material(["The script", numbered(scriptOf(job))], ["The director's plan", planFor(s)], ["The look the director chose", L.look], ["The place", L.place], ["The cast", cast.map(({ role, player, person }) => ({ role, player, person }))]) });
          s.costumes = cast.map((c) => ({ role: c.role, player: c.player, ...((g.costumes || []).find((x) => x.role === c.role) || { wears: "", colors: "" }) }));
          if (s.costumes.some((c) => !c.wears)) { const none = s.costumes.filter((c) => !c.wears).map((c) => c.role); s.costumes = null; throw new Error(`No costume came back for: ${none.join(", ")}`); }
          save(job);
        }
        s.props = s.props || s.plan.props.map((p) => ({ ...p }));
        await each([...s.costumes.map((c) => ({ c })), ...s.props.map((p) => ({ p }))], SCREEN.at_once, async ({ c, p }) => {
          if (c && !c.still) {
            const plate = (company()[c.player] || {}).plate; if (!plate) throw new Error(`The player ${c.player} has no plate.`);
            c.still = await call(job, `costume:${c.role}`, "costume", `${c.role} in costume`, TOOLS.still({ refs: [await uri(job, { id: plate.entry, name: plate.file })], prompt: `The person in the reference photograph: the same face, hair, age and build. Seen full length, standing, facing the camera, arms at their sides, wearing: ${c.wears}\n\nA plain photograph against a plain light gray wall, even light. Nothing else in the picture. No lettering added.` })); save(job);
          }
          if (p && !p.still) { p.still = await call(job, `prop:${p.name}`, "prop", p.name, TOOLS.still({ prompt: `${p.what}\n\nOne object, photographed by itself against a plain light gray background, even light. No lettering added.` })); save(job); }
        });
        s.stage = "boards";
      },
    },
    // The first frame of every shot, made by the chosen cinematographer from the stills of the place, the players
    // in costume and the things. Continuity then looks at all of them together, and a frame that does not agree
    // with the plan or with the others is made once more.
    boards: {
      needs: (job) => [...new Set([...cine(job.screen.look.by, "screen/step_board"), "screen/continuity", "screen/step_board_check"])],
      run: async (job) => {
        const s = job.screen, f = s.look.by, L = s.looks[f]; s.boards = s.boards || {};
        const make = async (sh, fault = "") => {
          const B = s.boards[sh.id] = s.boards[sh.id] || { tries: 0 };
          if (!B.photograph) { B.photograph = (await ask(job, `cinematographer_${f}`, { texts: cine(f, "screen/step_board"), schema: FORMS.board, user: material(["The director's plan", planFor(s)], ["Your look", L.look], ["The place", L.place], ["The costumes", s.costumes.map(({ role, wears, colors }) => ({ role, wears, colors }))], ["The shot", sh], ["What continuity said of your first try", fault]) })).photograph; save(job); }
          if (!B.still) {
            const inIt = s.costumes.filter((c) => sh.who.includes(c.role)), things = s.props.filter((p) => p.still);
            const refs = [{ what: "the place", ref: L.still }, ...inIt.map((c) => ({ what: `${c.role}, in costume`, ref: c.still })), ...things.map((p) => ({ what: `the ${p.name}`, ref: p.still }))];
            const uris = []; for (const x of refs) uris.push(await uri(job, x.ref));
            B.still = await call(job, `board:${sh.id}:${B.tries}`, "board", `first frame, shot ${sh.id}`, TOOLS.still({ refs: uris, prompt: `${B.photograph}\n\n${refs.map((x, i) => `Reference ${i + 1} is ${x.what}.`).join(" ")} Keep each exactly as it is in its reference. One photograph, a single frame of a film. No lettering added.` })); save(job);
          }
        };
        await each(s.plan.shots, SCREEN.at_once, (sh) => make(sh));
        for (let round = 0; ; round++) {
          const images = []; for (const sh of s.plan.shots) images.push(await shown(job, fileOf(s.boards[sh.id].still), `The first frame of shot ${sh.id}`));
          const g = await ask(job, "continuity", { by: judge, room: 32000, texts: ["screen/continuity", "screen/step_board_check"], schema: FORMS.board_check, images, user: material(["The director's plan", planFor(s)], ["The shots", s.plan.shots], ["The costumes", s.costumes.map(({ role, wears }) => ({ role, wears }))]) });
          for (const sh of s.plan.shots) s.boards[sh.id].check = (g.boards || []).find((b) => b.shot === sh.id) || { shot: sh.id, holds: true, fault: "" };
          s.boards_together = g.together; save(job);
          const again = s.plan.shots.filter((sh) => !s.boards[sh.id].check.holds && s.boards[sh.id].tries < SCREEN.board_retries);
          if (!again.length) break;
          await each(again, SCREEN.at_once, async (sh) => { const B = s.boards[sh.id]; B.first_try = { photograph: B.photograph, still: B.still }; B.tries++; delete B.photograph; delete B.still; await make(sh, B.check.fault); });
        }
        s.stage = "music";
      },
    },
    // Music chosen: what the piece wants under it, if anything, before anything is shot. It is made to the cut.
    music: {
      needs: () => ["house", "screen/composer", "screen/step_music_brief"],
      run: async (job) => {
        const s = job.screen;
        s.music_brief = await ask(job, "composer", { texts: STAGES.music.needs(), schema: FORMS.music_brief, user: material(["The script", numbered(scriptOf(job))], ["The director's plan", planFor(s)], ["The look", s.looks[s.look.by].look]) });
        s.stage = "voices";
      },
    },
    // Every spoken line read in its player's voice, so the animatic can be heard and each line has a length.
    voices: {
      needs: () => [],
      run: async (job) => {
        const s = job.screen, script = scriptOf(job), cast = castOf(job); s.voices = s.voices || {};
        const lines = script.lines.map((l, i) => ({ ...l, n: i + 1 })).filter((l) => l.kind === "speech" && !s.voices[l.n]);
        const lost = lines.filter((l) => !roleOfLine(s, l)); if (lost.length) throw new Error(`The plan does not say who these lines belong to: ${lost.map((l) => `${l.n} (${l.who})`).join(", ")}`);
        await each(lines, SCREEN.at_once, async (l) => {
          const c = cast.find((x) => x.role === roleOfLine(s, l)); if (!c.voice) throw new Error(`The player ${c.player} has no voice.`);
          const made = await call(job, `voice:${l.n}`, "voice", `line ${l.n}, read by ${c.voice}`, TOOLS.speech({ text: l.text, voice: c.voice }));
          s.voices[l.n] = { ...made, voice: c.voice, role: c.role, seconds: await media.duration(fileOf(made)) }; save(job);
        });
        s.stage = "animatic";
      },
    },
    // The piece as planned, in first frames and read lines. Code joins it; nothing is judged here.
    animatic: {
      needs: () => [], media: true,
      run: async (job) => {
        const s = job.screen, secs = lineSeconds(job), parts = [];
        let k = 0;
        for (const q of s.plan.sequence) for (const n of q.lines) {
          const out = local(job, `animatic/${String(k++).padStart(3, "0")}.mp4`), v = s.voices[n];
          await media.panel({ image: fileOf(s.boards[q.shot].still), seconds: secs[n - 1], audio: v ? fileOf(v) : null, out });
          parts.push(out);
        }
        const file = keep(job, "animatic.mp4", "The animatic", "animatic");
        await media.join(parts, file);
        s.animatic = { name: "animatic.mp4", seconds: await media.duration(file), shoot: shootEstimate(job) };
        s.stage = "triage";
      },
    },
    // The shoot: every shot of the plan, each begun from its first frame, with the players in costume as references.
    shoot: {
      needs: () => [],
      run: async (job) => {
        const s = job.screen, script = scriptOf(job), L = s.looks[s.look.by]; s.takes = s.takes || {};
        const wanted = s.plan.shots.flatMap((sh) => Array.from({ length: SCREEN.takes + ((s.reshoot || {})[sh.id] && !s.go_on ? 1 : 0) }, (_, k) => ({ sh, k }))).filter(({ sh, k }) => !(s.takes[sh.id] || [])[k]);
        await each(wanted, SCREEN.at_once, async ({ sh, k }) => {
          const B = s.boards[sh.id], inIt = s.costumes.filter((c) => sh.who.includes(c.role)), seconds = takeSeconds(job, sh);
          const lines = sh.covers.map((n) => script.lines[n - 1]).map((l) => (l.kind === "speech" ? `${roleOfLine(s, l) || l.who} says: "${l.text}"` : l.text));
          const refs = []; for (const c of inIt) refs.push(await uri(job, c.still));
          const again = k >= SCREEN.takes ? `\n\nThe first take had this fault, which this take must not have: ${s.reshoot[sh.id]}` : "";
          const prompt = [`This is one unbroken shot from one camera position. The camera does not cut and does not leave where it stands.`, `The shot opens on the first frame given and stays in that place, in that light, with those people dressed as they are.`, `What the shot is for: ${sh.shows}`, `What happens and how it is played: ${sh.direction}`, sh.listening ? "The person in the frame is listening to someone outside the frame, and it is their face we are here for." : "", `In order:\n${lines.join("\n")}`, `The camera: ${L.look.camera}`, "Everyone believes what they are doing. Nothing is played for a laugh. No music. No words on the screen."].filter(Boolean).join("\n\n") + again;
          const made = await call(job, `take:${sh.id}:${k}`, "video", `shot ${sh.id}, take ${k + 1}`, TOOLS.take({ prompt, first: await uri(job, B.still), refs, seconds }));
          (s.takes[sh.id] = s.takes[sh.id] || [])[k] = { take: `${sh.id}.${k + 1}`, shot: sh.id, ...made, asked_seconds: seconds, seconds: await media.duration(fileOf(made)) }; save(job);
        });
        s.stage = "check";
      },
    },
    // The picture check. Continuity looks at each take beside its first frame and the plan, and a listener writes
    // down which lines are said in it and when. A take that does not hold is shot once more.
    check: {
      needs: () => ["screen/continuity", "screen/step_picture_check", "screen/step_take_log"], media: true,
      run: async (job) => {
        const s = job.screen, script = scriptOf(job), all = Object.values(s.takes).flat().filter(Boolean);
        await each(all.filter((t) => !t.check || !t.log), SCREEN.at_once, async (t) => {
          const sh = s.plan.shots.find((x) => x.id === t.shot), file = fileOf(t);
          if (!t.check) { const images = [await shown(job, fileOf(s.boards[sh.id].still), "The first frame the shot was to begin from"), ...(await shownAcross(job, file, SCREEN.frames, `Take ${t.take}`))];
            t.check = await ask(job, "continuity", { by: judge, texts: ["screen/continuity", "screen/step_picture_check"], schema: FORMS.picture_check, images, user: material(["The director's plan", planFor(s)], ["The shot", sh], ["The costumes", s.costumes.map(({ role, wears }) => ({ role, wears }))], ["How long the take runs, in seconds", t.seconds]) }); save(job); }
          if (!t.log) { t.log = await listen(job, file, material(["The script, its lines numbered", numbered(script)], ["The lines this shot was to cover", sh.covers], ["How long the recording runs, in seconds", t.seconds]), ["screen/step_take_log"], "listener"); save(job); }
        });
        // A shot none of whose takes holds is not shot again by itself. It waits for his word, with what it would
        // cost (his, Dec 15, 2026, after three reshoots were sent that were not in the price he was shown).
        s.reshoot = s.reshoot || {};
        const failed = s.go_on ? [] : s.plan.shots.filter((sh) => { const ts = (s.takes[sh.id] || []).filter(Boolean); return ts.length && ts.every((t) => !t.check.holds) && !s.reshoot[sh.id] && SCREEN.reshoots > 0; });
        if (failed.length) {
          const shots = failed.map((sh) => { const seconds = takeSeconds(job, sh); return { shot: sh.id, faults: s.takes[sh.id].filter(Boolean).map((t) => t.check.faults).join(" "), seconds, credits: Math.ceil(15.8 * seconds) }; });
          s.retake = { shots, credits: shots.reduce((n, x) => n + x.credits, 0) }; s.stage = "retake"; return;
        }
        delete s.retake;
        s.stage = "edits";
      },
    },
    // Several editors each make a piece from the same takes. Code cuts and joins what each one asks for.
    edits: {
      needs: () => [...new Set(SCREEN.editors.flatMap((m) => ["house", "screen/editor", `screen/editor_${m}`, "screen/step_edit"]))], media: true,
      run: async (job) => {
        const s = job.screen, script = scriptOf(job), takes = Object.values(s.takes).flat().filter(Boolean); s.edits = s.edits || {};
        const footage = takes.map((t) => { const sh = s.plan.shots.find((x) => x.id === t.shot); return { take: t.take, shot: t.shot, shows: sh.shows, size: sh.size, who: sh.who, seconds: t.seconds, holds: t.check.holds, faults: t.check.faults, usable: t.check.usable, heard: t.log.heard }; });
        await each(SCREEN.editors, SCREEN.at_once, async (m) => {
          const E = s.edits[m] = s.edits[m] || {};
          if (!E.edit) { E.edit = await ask(job, `editor_${m}`, { texts: ["house", "screen/editor", `screen/editor_${m}`, "screen/step_edit"], schema: FORMS.edit, user: material(["The script, its lines numbered", numbered(script)], ["The director's plan", planFor(s)], ["The takes", footage]) }); save(job); }
          if (!E.name) {
            const parts = []; let at = 0, i = 0;
            for (const c of E.edit.cut || []) {
              const t = takes.find((x) => x.take === c.take); if (!t) continue;
              const from = clamp(c.from, 0, Math.max(0, t.seconds - 0.2)), to = clamp(c.to, from + 0.2, t.seconds), len = r2(to - from);
              const h = c.heard_take && c.heard_take !== c.take ? takes.find((x) => x.take === c.heard_take) : null, hf = h ? clamp(c.heard_from, 0, Math.max(0, h.seconds - len)) : from;
              const out = local(job, `cuts/${m}/${String(i++).padStart(3, "0")}.mp4`);
              await media.part({ file: fileOf(t), from, to, heard: h ? { file: fileOf(h), from: hf } : null, out });
              parts.push({ take: t.take, from: r2(from), to: r2(to), sound_take: (h || t).take, sound_from: r2(hf), at: r2(at), seconds: len, file: path.relative(dirOf(job), out) }); at += len;
            }
            if (!parts.length) throw new Error(`The editor called ${m} asked for nothing that was shot.`);
            const name = `cut_${m}.mp4`, file = keep(job, name, `The cut of the editor called ${m}`, "cut");
            await media.join(parts.map((p) => local(job, p.file)), file);
            E.parts = parts; E.seconds = await media.duration(file); E.name = name; save(job);
          }
        });
        s.stage = "cut_pick";
      },
    },
    cut_pick: {
      needs: () => ["house", "director", "screen/step_cut_pick"], media: true,
      run: async (job) => {
        const s = job.screen, images = [];
        for (const m of SCREEN.editors) images.push(...(await shownAcross(job, local(job, s.edits[m].name), SCREEN.frames, `The cut of the editor called ${m}`)));
        const g = await ask(job, "director", { by: judge, room: 32000, texts: STAGES.cut_pick.needs(), schema: FORMS.cut_pick, images,
          user: material(["The script", numbered(scriptOf(job))], ["Your plan", planFor(s)], ["The cuts", SCREEN.editors.map((m) => ({ editor: m, seconds: s.edits[m].seconds, whose: s.edits[m].edit.whose, parts: s.edits[m].parts.map(({ take, from, to, sound_take }) => ({ take, from, to, sound_take })), left_out: s.edits[m].edit.left_out, sound_wanted: s.edits[m].edit.sound_wanted, missing: s.edits[m].edit.missing }))]) });
        s.cut = { by: g.pick, why: g.why, note: g.note };
        s.stage = "sound";
      },
    },
    // Made to the cut: each spoken line put in its player's own voice, the sound of the place, any sound the piece
    // calls for, and music.
    sound: {
      needs: () => ["house", "screen/sound", "screen/step_sound", "screen/composer", "screen/step_music"], media: true,
      run: async (job) => {
        const s = job.screen, script = scriptOf(job), cast = castOf(job), E = s.edits[s.cut.by], takes = Object.values(s.takes).flat().filter(Boolean);
        const S = s.sound = s.sound || { tracks: {} };
        // The voices. A line the listener found in a part is cut out, said again in the player's voice and laid
        // back where it was. A part in which the listener found no line keeps its own sound.
        const segs = [];
        E.parts.forEach((p, i) => {
          const src = takes.find((t) => t.take === p.sound_take), lo = p.sound_from, hi = p.sound_from + p.seconds;
          const found = (src.log.heard || []).filter((h) => h.line >= 1 && h.line <= script.lines.length && h.from < hi && h.to > lo).map((h) => ({ line: h.line, from: Math.max(h.from, lo), to: Math.min(h.to, hi) })).filter((h) => h.to - h.from >= 0.5 && roleOfLine(s, script.lines[h.line - 1]));
          if (!found.length) segs.push({ key: `own:${i}`, own: true, part: p, at: p.at });
          for (const h of found) segs.push({ key: `said:${i}:${h.line}:${r2(h.from)}`, src, from: h.from, to: h.to, at: r2(p.at + (h.from - lo)), voice: cast.find((c) => c.role === roleOfLine(s, script.lines[h.line - 1])).voice });
        });
        await each(segs.filter((g) => !S.tracks[g.key]), SCREEN.at_once, async (g) => {
          const mp3 = local(job, `sound/${crypto.createHash("sha1").update(g.key).digest("hex").slice(0, 12)}.mp3`);
          if (g.own) { await media.sound(local(job, g.part.file), 0, g.part.seconds, mp3); S.tracks[g.key] = { file: path.relative(dirOf(job), mp3), at: g.at, gain: SCREEN.levels.own, what: "the part's own sound" }; return save(job); }
          const clip = local(job, `sound/${path.basename(mp3, ".mp3")}.mp4`);
          await media.part({ file: fileOf(g.src), from: g.from, to: g.to, out: clip });
          const made = await call(job, g.key, "sound", `a line in ${g.voice}'s voice`, TOOLS.revoice({ uri: await uri(job, { file: clip }), voice: g.voice }));
          await media.sound(fileOf(made), 0, g.to - g.from, mp3);
          S.tracks[g.key] = { file: path.relative(dirOf(job), mp3), at: g.at, gain: SCREEN.levels.voices, what: `a line in ${g.voice}'s voice` }; save(job);
        });
        for (const k of Object.keys(S.tracks)) if (/^(own|said):/.test(k) && !segs.some((g) => g.key === k)) delete S.tracks[k];
        // The sound of the place and anything the piece calls for.
        const cutShown = E.parts.map((p) => ({ at: p.at, seconds: p.seconds, shows: (s.plan.shots.find((x) => x.id === p.take.split(".")[0]) || {}).shows }));
        if (!S.design) { S.design = await ask(job, "sound", { texts: ["house", "screen/sound", "screen/step_sound"], schema: FORMS.sound, user: material(["The script", numbered(script)], ["The place", s.looks[s.look.by].place], ["The cut, part by part", cutShown], ["How long the cut runs, in seconds", E.seconds], ["What the editor asked for", E.edit.sound_wanted], ["What the director said of the cut", s.cut.note]) }); save(job); }
        if (S.design.room && !S.tracks.room) { const made = await call(job, "room", "sound", "the sound of the place", TOOLS.effect({ prompt: S.design.room, seconds: clamp(Math.ceil(E.seconds), 1, 30) })); S.tracks.room = { ...made, at: 0, gain: SCREEN.levels.room, what: "the sound of the place" }; save(job); }
        const fx = (S.design.sounds || []).slice(0, SCREEN.effects).map((x, i) => ({ ...x, key: `effect:${i}` })).filter((x) => x.what && x.at >= 0 && x.at < E.seconds);
        await each(fx.filter((x) => !S.tracks[x.key]), SCREEN.at_once, async (x) => { const made = await call(job, x.key, "sound", `a sound: ${x.what}`.slice(0, 60), TOOLS.effect({ prompt: x.what, seconds: clamp(Math.ceil(x.seconds || 1), 1, 5) })); S.tracks[x.key] = { ...made, at: r2(x.at), gain: SCREEN.levels.effect, what: x.what }; save(job); });
        // The music, written to the cut.
        if (!S.music) { S.music = await ask(job, "composer", { texts: ["house", "screen/composer", "screen/step_music"], schema: FORMS.music, user: material(["What you chose before the shoot", s.music_brief], ["The script", numbered(script)], ["The cut, part by part", cutShown], ["How long the cut runs, in seconds", E.seconds]) }); save(job); }
        if (S.music.music && S.music.prompt && !S.tracks.music) {
          if (!TOOLS.music) S.music_not_made = "The composer asked for music. No way to make it is wired, so the short is finished without it.";
          else { const from = clamp(S.music.from, 0, E.seconds - 1), made = await call(job, "music", "sound", "the music", TOOLS.music({ prompt: S.music.prompt, seconds: Math.ceil(clamp(S.music.to, from + 1, E.seconds) - from) })); S.tracks.music = { ...made, at: r2(from), gain: SCREEN.levels.music, what: "the music" }; save(job); }
        }
        s.stage = "finish";
      },
    },
    // The finish. Code lays every sound over the chosen cut. Nothing is judged here.
    finish: {
      needs: () => [], media: true,
      run: async (job) => {
        const s = job.screen, E = s.edits[s.cut.by];
        const tracks = Object.values(s.sound.tracks).map((t) => ({ file: t.id ? fileOf(t) : local(job, t.file), at: t.at, gain: t.gain }));
        const file = keep(job, "final.mp4", "The finished short", "final");
        await media.mix({ video: local(job, E.name), tracks, keep: false, out: file });
        await media.still(file, 0.5, keep(job, "poster.jpg", "The poster", "final"), 720);
        s.final = { name: "final.mp4", poster: "poster.jpg", seconds: await media.duration(file) };
        s.stage = "last_look";
      },
    },
    // The last look: the director watches the finished short, with what is said in it written down, and the
    // stance is asked once more, since a cut can move the hit.
    last_look: {
      needs: () => ["house", "director", "stance", "screen/step_last_look", "screen/step_take_log"], media: true,
      run: async (job) => {
        const s = job.screen, script = scriptOf(job), file = local(job, s.final.name);
        const heard = await listen(job, file, material(["The script, its lines numbered", numbered(script)], ["How long the recording runs, in seconds", s.final.seconds]), ["screen/step_take_log"], "listener");
        const rec = records.getRecord(job.run, job.story) || {};
        s.last_look = await ask(job, "director", { by: judge, room: 32000, texts: ["house", "director", "stance", "screen/step_last_look"], schema: FORMS.last_look, images: await shownAcross(job, file, 8, "The finished short"),
          user: material(["The story", rec.post || job.headline], ["The script as written", numbered(script)], ["What is said in the finished short, and when", heard.heard], ["How long it runs, in seconds", s.final.seconds], ["What could not be made", s.sound.music_not_made || ""]) });
        s.stage = "publish";
      },
    },
  };

  const allTexts = () => [...new Set(["house", "director", "stance", "screen/eye", "screen/cinematographer", ...SCREEN.cinematographers.map((f) => `screen/cinematographer_${f}`), "screen/set_designer", "screen/costume_designer", "screen/continuity", "screen/composer", "screen/sound", "screen/editor", ...SCREEN.editors.map((m) => `screen/editor_${m}`),
    "screen/step_plan", "screen/step_look", "screen/step_place", "screen/step_look_pick", "screen/step_costume", "screen/step_board", "screen/step_board_check", "screen/step_music_brief", "screen/step_picture_check", "screen/step_take_log", "screen/step_edit", "screen/step_cut_pick", "screen/step_sound", "screen/step_music", "screen/step_last_look"])];

  const begin = (job) => (job.screen = job.screen || { stage: "plan", blocked: "", calls: {}, uris: {}, made: [], log: [], notes: [] });
  // Take one step on the screen. Triage and publishing are his, and are not steps.
  async function advance(id) {
    const job = records.getJob(id);
    if (!job) throw new Error("No such story.");
    if (job.state !== "ready for the screen") return job;
    const s = begin(job), done = (why) => { s.blocked = why; save(job); return job; };
    if (job.held) return done(job.held);
    const stage = STAGES[s.stage];
    if (!stage) return done(s.stage === "triage" ? "Waiting for your triage." : s.stage === "retake" ? "Waiting for your word on the shots that did not hold." : s.stage === "publish" ? "Waiting for your word to publish." : `The stage "${s.stage}" is not built.`);
    const miss = prompts.missing(stage.needs(job));
    if (miss.length) return done(`No text yet for: ${miss.join(", ")}`);
    if (stage.media && !(await media.available())) return done("ffmpeg does not answer on this machine, so nothing can be cut or joined.");
    const was = s.stage, t0 = Date.now();
    try { await stage.run(job); s.blocked = ""; s.log.push({ at: new Date().toISOString(), stage: was, ok: true, ms: Date.now() - t0 }); }
    catch (e) { s.blocked = String(e.message || e); s.log.push({ at: new Date().toISOString(), stage: was, ok: false, why: s.blocked }); }
    save(job);
    return job;
  }
  // His triage at the animatic. Nothing is shot before he says so.
  function triage(id, verdict, note = "") {
    const job = records.getJob(id), s = job && job.screen;
    if (!s || s.stage !== "triage") throw new Error("That production is not at triage.");
    s.triage = [...(s.triage || []), { at: new Date().toISOString(), verdict, note }];
    if (verdict === "shoot") s.stage = "shoot";
    else if (verdict === "boards") { s.notes.push({ at: new Date().toISOString(), note }); for (const k of ["boards", "boards_together", "animatic"]) delete s[k]; for (const k of Object.keys(s.calls)) if (k.startsWith("board:")) delete s.calls[k]; s.stage = "boards"; }
    else if (verdict === "plan") { s.notes.push({ at: new Date().toISOString(), note }); for (const k of ["plan", "plan_scene", "looks", "look", "costumes", "props", "boards", "boards_together", "music_brief", "voices", "animatic"]) delete s[k]; s.calls = {}; s.stage = "plan"; }
    else if (verdict === "kill") { job.state = "closed"; job.closed_why = `Stopped at triage${note ? `: ${note}` : "."}`; }
    else throw new Error("Shoot, back to the first frames, back to the plan, or stop.");
    s.blocked = ""; save(job);
    return job;
  }
  // His word on shots that did not hold: shoot them again, or go on with what was shot. Going on is also his way
  // out of a shoot that has stopped.
  function retake(id, verdict) {
    const job = records.getJob(id), s = job && job.screen;
    if (!s || !["retake", "shoot"].includes(s.stage)) throw new Error("That production has no shots waiting on your word.");
    s.retakes = [...(s.retakes || []), { at: new Date().toISOString(), verdict, from: s.stage }];
    if (verdict === "again" && s.stage === "retake") { for (const x of s.retake.shots) s.reshoot[x.shot] = x.faults; s.stage = "shoot"; }
    else if (verdict === "go_on") { s.go_on = true; s.stage = "check"; }
    else throw new Error("Shoot them again, or go on with what was shot.");
    s.blocked = ""; save(job);
    return job;
  }
  // Publishing is his word. The short goes to the bucket if it answers, and onto the feed.
  async function publish(id) {
    const job = records.getJob(id), s = job && job.screen;
    if (!s || s.stage !== "publish" || !s.final) throw new Error("That production has no finished short waiting.");
    let kept = "";
    if (bucket && bucket.set()) { try { kept = await bucket.put(`shorts/${job.id}.mp4`, fs.readFileSync(local(job, s.final.name)), "video/mp4"); } catch (e) { s.bucket_note = String(e.message || e).slice(0, 200); } }
    if (feed) feed.add({ id: job.id, title: pieceOf(job).title, video: `/v/${job.id}.mp4`, poster: `/v/${job.id}.jpg`, seconds: s.final.seconds, at: new Date().toISOString() });
    s.published = { at: new Date().toISOString(), bucket: kept }; s.stage = "published"; job.state = "published"; save(job);
    return job;
  }
  const fileFor = (id, name) => { if (!/^[a-z0-9-]+$/.test(id) || !/^[a-z0-9_]+\.(mp4|mp3|jpg)$/.test(name)) return null; const f = path.join(store.dir, "screen", id, name); return fs.existsSync(f) ? f : null; };

  return { advance, triage, retake, publish, begin, allTexts, fileFor, shootEstimate, STAGES, STAGE_NAMES, SCREEN, FORMS, TOOLS };
}

module.exports = { makeScreen, SCREEN, STAGE_NAMES, FORMS, TOOLS };
