// The page: from a story's record to a script the head writer has ruled on. One stage at a time, each a typed
// question to a model, each using texts from prompts/ word for word. A stage whose texts are not all there does
// not run, and says which are missing.
//
// The order (Lowell, Dec 9, 2026): pitch, the head writer sends few on, treatment, casting, notes on the treatment
// and one revision, script, the read (a cold reader, the cast, the director) and one revision, the head writer rules:
// shoot, one more pass (once), or kill and take the next pitch. The stance is asked at the ruling.
//
// Code here owns order, counts and state. It supplies labeled material and a form for the answer. What to make of
// the material is the texts' business, and the model's.

// The sheet of facts about the piece being made: its frame, its length, where it is watched. No text names these;
// every role is handed the sheet (Lowell, Dec 10, 2026), so another kind of piece is another sheet and the same texts.
// The cold reader is the one exception: it gets the script and nothing else.
const FORMAT = require("./format.json");
const { textFor, labelOf } = require("./settings.js");
// How many of a player's most recent parts the casting director is shown.
const RECENT = 6;

const WRITERS = ["insister", "witness", "format_thief", "connector"];
const COMPANY = ["literalist", "booster", "proceduralist", "authority", "aggrieved", "convert", "plain_one", "professional_voice"];
// Counts are "up to". passes is how many times the head writer may ask for one more pass on a script.
const PAGE = { pitches: 3, send: 3, passes: 1 };

const str = { type: "string" }, bool = { type: "boolean" };
const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const arr = (items) => ({ type: "array", items });
// The forms of the answers. First drafts, his to change: a form shapes what a role is asked to say.
// A reader's reaction, on one scale every time, so the head writer's can be set beside his own at triage.
// How amused, in four steps, and whatever else happened. The words are his: a smile, a laugh, a surprise, a new angle
// that feels true; played out; raw or mean (Lowell, Dec 10 and 11, 2026). The scale is a first proposal and his to change.
const REACTION = obj({ amused: { type: "string", enum: ["nothing", "a flicker", "a smile", "a laugh"] }, also: arr({ type: "string", enum: ["surprised", "saw something true", "seen it before", "winced", "lost"] }) });
// Which lines of the sheet of facts a role is handed. Only the director needs the frame; the writers pitched camera
// placement when they were given it (the first run, Dec 10).
const SHEET_LINES = { director: ["kind", "frame", "length", "watched", "who_can_be_in_it"], everyone_else: ["kind", "length", "watched", "who_can_be_in_it"] };

const FORMS = {
  pitch: obj({ pitches: arr(obj({ title: str, pitch: str })) }),
  wish: obj({ key: str, why: str }),
  pick: obj({ order: arr(obj({ key: str, reaction: REACTION, why: str })) }),
  treatment: obj({ who: str, where: str, wrong: str, turn: str, end: str, beats: arr(str) }),
  casting: obj({ cast: arr(obj({ role: str, player: { type: "string", enum: COMPANY }, to_lane: bool, why: str })), nobody_fits: bool, why: str, hit: obj({ lands_on: str, on_a_position: bool, why: str }) }),
  note: obj({ note: str }),
  // A script opens with the place and where everyone is as it begins, and the cold reader says where it put
  // everyone (Lowell, Dec 14, 2026: the script carries the action, the placement and the setting).
  script: obj({ place: str, opening: str, lines: arr(obj({ kind: { type: "string", enum: ["action", "speech"] }, who: str, text: str })), seconds: { type: "integer" } }),
  cold_read: obj({ understood: str, placed: str, lost: str, joke: str }),
  ruling: obj({ ruling: { type: "string", enum: ["shoot", "again", "kill"] }, reaction: REACTION, why: str, stance: obj({ who_takes_the_hit: str, what_for: str, taken_as_fact: bool, holds: bool, why: str }) }),
};

// Room for every answer is 8,000, well above what the forms need. The first real run (Dec 10) had the head writer's
// pick cut off at 1,500 and then the director's one note cut off at 2,500: a judge can use far more room than its
// answer shows. News Shirt gives its calls 3,000 to 9,000. Room not used costs nothing.
const block = (title, value) => `## ${title}\n${typeof value === "string" ? value : JSON.stringify(value, null, 1)}`;
const material = (...pairs) => pairs.map(([t, v]) => block(t, v)).join("\n\n");
const writerTexts = (w, step) => ["house", "writers", `writer_${w}`, step];
const sheets = (players) => players.map((p) => `company/${p}`);

function makePage({ cfg, prompts, model, records, settings = null }) {
  const maker = cfg.models.maker, judge = cfg.models.judge, pitcher = cfg.models.pitch || maker;
  const now = (job) => job.attempts[job.attempts.length - 1];
  const castOf = (a) => [...new Set((a.cast || []).map((c) => c.player))];
  const latestTreatment = (a) => a.treatment_2 || a.treatment;
  const latestScript = (a) => a.script_3 || a.script_2 || a.script;
  const sheetFor = (label) => block("The sheet of facts about this piece", Object.fromEntries((SHEET_LINES[label] || SHEET_LINES.everyone_else).map((k) => [k, FORMAT[k]])));
  // o.record: the story's record, sent as the part that is the same from call to call.
  // A story carries its settings from the pitch on (see settings.js). A role is handed the parts meant for it, after
  // its own text. With everything Off this adds nothing, and the call is exactly what it was.
  const ask = (job, label, { record, ...o }) => model.ask({ ...o, system: o.system + textFor(job.settings, label), same: record ? block("The story record", record) : "", user: label === "cold_reader" ? o.user : [sheetFor(label), o.user].filter(Boolean).join("\n\n"), label: `${job.stage}:${label}`, job: job.id });
  // Several calls at one stage. An answer that came back is kept on the story at once, so if one call fails the step
  // can be taken again without paying for the others twice. With `lead`, the first runs alone so the rest can re-read
  // what it sent.
  async function gather(job, labels, fn, { lead = false } = {}) {
    const key = `${job.stage}:${job.attempts.length}:${(now(job) || {}).passes || 0}`;
    const kept = (job.partial = job.partial && job.partial.key === key ? job.partial : { key, got: {} }).got;
    const run = async (l) => { if (!(l in kept)) { kept[l] = await fn(l); records.saveJob(job); } };
    const todo = labels.filter((l) => !(l in kept));
    if (lead && todo.length) await run(todo.shift());
    const failed = (await Promise.allSettled(todo.map(run))).find((r) => r.status === "rejected");
    if (failed) throw failed.reason;
    const out = labels.map((l) => kept[l]); delete job.partial; return out;
  }
  const sys = (names) => prompts.join(names);

  const STAGES = {
    pitch: {
      needs: () => ["house", "writers", "step_pitch", ...WRITERS.map((w) => `writer_${w}`)],
      async run(job, record) {
        if (!("settings" in job)) { job.settings = settings ? settings.stamp() : null; records.saveJob(job); }
        const got = await gather(job, WRITERS, (w) => ask(job, w, { model: pitcher, system: sys(writerTexts(w, "step_pitch")), record, user: "", schema: FORMS.pitch, maxTokens: 8000 }), { lead: true });
        job.pitches = got.flatMap((g, i) => (g.pitches || []).slice(0, PAGE.pitches).map((p, n) => ({ key: `${WRITERS[i]}.${n + 1}`, writer: WRITERS[i], title: p.title, pitch: p.pitch })));
        if (!job.pitches.length) throw new Error("No writer gave a pitch.");
        job.stage = "wish";
      },
    },
    // Each writer names the pitch, not their own, they wish they had written. A signal for the head writer, not a vote.
    wish: {
      needs: () => ["house", "writers", "step_wish", ...WRITERS.map((w) => `writer_${w}`)],
      async run(job) {
        const got = await gather(job, WRITERS, (w) => {
          const others = job.pitches.filter((p) => p.writer !== w).map(({ key, title, pitch }) => ({ key, title, pitch }));
          return ask(job, w, { model: maker, system: sys(writerTexts(w, "step_wish")), user: material(["The other writers' pitches", others]), schema: FORMS.wish, maxTokens: 8000 });
        });
        job.wishes = got.map((g, i) => ({ from: WRITERS[i], key: g.key, why: g.why })).filter((x) => job.pitches.some((p) => p.key === x.key && p.writer !== x.from));
        job.stage = "pick";
      },
    },
    // The head writer picks as the audience would meet the piece: the headline and summary, not the record
    // (Lowell, Dec 11). The record comes back at the ruling, where the stance needs the facts.
    pick: {
      needs: () => ["house", "head_writer", "step_pick"],
      async run(job, record) {
        const g = await ask(job, "head_writer", { model: judge, system: sys(["house", "head_writer", "step_pick"]), user: material(["The story", record.post || job.headline], ["The pitches", job.pitches], ["What the writers wished they had written", job.wishes]), schema: FORMS.pick, maxTokens: 8000 });
        const seen = new Set();
        job.order = (g.order || []).filter((o) => job.pitches.some((p) => p.key === o.key) && !seen.has(o.key) && seen.add(o.key)).slice(0, PAGE.send);
        if (!job.order.length) { job.state = "closed"; job.closed_why = "The head writer sent no pitch on."; return; }
        job.attempts.push({ pitch: job.order[0].key, passes: 0 });
        job.stage = "treatment";
      },
    },
    treatment: {
      needs: (job) => writerTexts(author(job), "step_treatment"),
      async run(job, record) {
        const a = now(job);
        a.treatment = await ask(job, author(job), { model: maker, system: sys(writerTexts(author(job), "step_treatment")), record, user: material(["Your pitch", pitchOf(job, a)]), schema: FORMS.treatment, maxTokens: 8000 });
        job.stage = "casting";
      },
    },
    casting: {
      needs: () => ["house", "casting_director", "step_casting", ...sheets(COMPANY)],
      async run(job, record) {
        const a = now(job);
        const company = Object.fromEntries(COMPANY.map((p) => [p, prompts.get(`company/${p}`)]));
        const g = await ask(job, "casting_director", { model: judge, system: sys(["house", "casting_director", "step_casting"]), user: material(["The treatment", a.treatment], ["Who the record says takes the hit", { reading: record.reading || null, takes: record.takes || null }], ["The company", company], ["What each player has played lately", records.recentParts(RECENT)]), schema: FORMS.casting, maxTokens: 8000 });
        // nobody_fits can be about one part of several (the first time it came up, Dec 11, it was a child among three
        // parts), so the parts that were cast are kept.
        a.cast = g.cast || [];
        a.nobody_fits = !!g.nobody_fits; a.casting_why = g.why; a.hit = g.hit;
        job.stage = "treatment_notes";
      },
    },
    // Shape is the writers' business: one note from each of the other three, and one from the director.
    treatment_notes: {
      needs: (job) => ["house", "writers", "step_treatment_note", "director", "step_director_note", ...WRITERS.filter((w) => w !== author(job)).map((w) => `writer_${w}`)],
      async run(job) {
        const a = now(job), others = WRITERS.filter((w) => w !== author(job));
        const seen = material(["The pitch", pitchOf(job, a)], ["The treatment", a.treatment], ["The cast", a.cast]);
        const got = await gather(job, [...others, "director"], (l) => l === "director"
          ? ask(job, "director", { model: judge, system: sys(["house", "director", "step_director_note"]), user: seen, schema: FORMS.note, maxTokens: 8000 })
          : ask(job, l, { model: maker, system: sys(writerTexts(l, "step_treatment_note")), user: seen, schema: FORMS.note, maxTokens: 8000 }));
        a.treatment_notes = [...others, "director"].map((from, i) => ({ from, note: got[i].note }));
        job.stage = "treatment_revision";
      },
    },
    treatment_revision: {
      needs: (job) => writerTexts(author(job), "step_treatment_revision"),
      async run(job, record) {
        const a = now(job);
        a.treatment_2 = await ask(job, author(job), { model: maker, system: sys(writerTexts(author(job), "step_treatment_revision")), record, user: material(["Your treatment", a.treatment], ["The cast", a.cast], ["The notes", a.treatment_notes]), schema: FORMS.treatment, maxTokens: 8000 });
        job.stage = "script";
      },
    },
    script: {
      needs: (job) => [...writerTexts(author(job), "step_script"), ...sheets(castOf(now(job)))],
      async run(job, record) {
        const a = now(job);
        a.script = await ask(job, author(job), { model: maker, system: sys(writerTexts(author(job), "step_script")), record, user: material(["Your treatment", latestTreatment(a)], ["The cast", castWithSheets(a)]), schema: FORMS.script, maxTokens: 8000 });
        job.stage = "read";
      },
    },
    // Playing is the troupe's and the director's business. The cold reader gets the script and nothing else.
    read: {
      needs: (job) => ["cold_reader", "step_cold_read", "house", "director", "step_director_note", ...(castOf(now(job)).length ? ["troupe", "step_troupe_note"] : []), ...sheets(castOf(now(job)))],
      async run(job) {
        const a = now(job), players = castOf(a), script = latestScript(a);
        const got = await gather(job, ["cold_reader", "director", ...players], (l) => l === "cold_reader"
          ? ask(job, "cold_reader", { model: judge, system: sys(["cold_reader", "step_cold_read"]), user: material(["The script", script]), schema: FORMS.cold_read, maxTokens: 8000 })
          : l === "director"
            ? ask(job, "director", { model: judge, system: sys(["house", "director", "step_director_note"]), user: material(["The treatment", latestTreatment(a)], ["The script", script], ["The cast", a.cast]), schema: FORMS.note, maxTokens: 8000 })
            : ask(job, l, { model: maker, system: sys(["house", "troupe", `company/${l}`, "step_troupe_note"]), user: material(["The script", script], ["Your part", a.cast.filter((c) => c.player === l).map((c) => c.role)]), schema: FORMS.note, maxTokens: 8000 }));
        a.read = { cold: got[0], director: got[1].note, troupe: players.map((p, i) => ({ player: p, note: got[2 + i].note })) };
        job.stage = "script_revision";
      },
    },
    script_revision: {
      needs: (job) => writerTexts(author(job), "step_script_revision"),
      async run(job, record) {
        const a = now(job), again = !!a.script_2;
        const got = await ask(job, author(job), { model: maker, system: sys(writerTexts(author(job), "step_script_revision")), record, user: material(["Your treatment", latestTreatment(a)], ["Your script", latestScript(a)], ["The cast", castWithSheets(a)], again ? ["The head writer's note", a.ruling.why] : ["The read", a.read]), schema: FORMS.script, maxTokens: 8000 });
        if (again) a.script_3 = got; else a.script_2 = got;
        job.stage = "ruling";
      },
    },
    ruling: {
      needs: () => ["house", "head_writer", "step_ruling", "stance"],
      async run(job, record) {
        const a = now(job);
        const g = await ask(job, "head_writer", { model: judge, system: sys(["house", "head_writer", "stance", "step_ruling"]), record, user: material(["The pitch", pitchOf(job, a)], ["The treatment", latestTreatment(a)], ["The cast", a.cast], ["The script", latestScript(a)], ["The read", a.read], ["Passes already asked for", a.passes]), schema: FORMS.ruling, maxTokens: 8000 });
        a.ruling = g; (a.rulings = a.rulings || []).push(g);
        // A short whose stance does not hold is not shot, and a second "again" is a kill: one more pass, once.
        let ruling = g.ruling;
        if (ruling === "shoot" && !g.stance.holds) ruling = "kill";
        if (ruling === "again" && a.passes >= PAGE.passes) ruling = "kill";
        a.outcome = ruling;
        if (ruling === "shoot") { records.playedParts(job, a.cast); job.state = "ready for the screen"; job.stage = "screen"; return; }
        if (ruling === "again") { a.passes++; job.stage = "script_revision"; return; }
        const next = job.order[job.attempts.length];
        if (!next) { job.state = "closed"; job.closed_why = "No pitch survived the head writer's ruling."; return; }
        job.attempts.push({ pitch: next.key, passes: 0 });
        job.stage = "treatment";
      },
    },
  };

  function pitchOf(job, a) { return job.pitches.find((p) => p.key === a.pitch); }
  function author(job) { const a = now(job); return a ? pitchOf(job, a).writer : WRITERS[0]; }
  function castWithSheets(a) { return (a.cast || []).map((c) => ({ role: c.role, player: c.player, sheet: prompts.get(`company/${c.player}`) })); }

  // Every text the page can ask for, so Admin can say which exist.
  const allTexts = () => [...new Set(["house", "writers", ...WRITERS.map((w) => `writer_${w}`), "head_writer", "casting_director", "director", "cold_reader", "troupe", "stance",
    "step_pitch", "step_wish", "step_pick", "step_treatment", "step_casting", "step_treatment_note", "step_director_note", "step_treatment_revision", "step_script", "step_cold_read", "step_troupe_note", "step_script_revision", "step_ruling",
    ...sheets(COMPANY)])];

  // Take one step. Nothing runs by itself: a step is taken when someone asks for it.
  async function advance(id) {
    const job = records.getJob(id);
    if (!job) throw new Error("No such story.");
    const done = (why) => { job.blocked = why; records.saveJob(job); return job; };
    if (job.held) return done(job.held);
    if (job.state !== "open") return done("");
    const stage = STAGES[job.stage];
    if (!stage) return done(`The stage "${job.stage}" is not built.`);
    const miss = prompts.missing(stage.needs(job));
    if (miss.length) return done(`No text yet for: ${miss.join(", ")}`);
    const record = records.getRecord(job.run, job.story);
    if (!record) return done("Its record is not on the disk. Read News Shirt again.");
    const was = job.stage, t0 = Date.now();
    try {
      await stage.run(job, record);
      job.blocked = "";
      job.log.push({ at: new Date().toISOString(), stage: was, ok: true, ms: Date.now() - t0 });
    } catch (e) {
      job.blocked = String(e.message || e);
      job.log.push({ at: new Date().toISOString(), stage: was, ok: false, why: job.blocked });
    }
    records.saveJob(job);
    return job;
  }

  // THE PITCH TEST (Dec 11, 2026). A one-off, to remove once he has ruled on it. The question: do the writers pitch
  // more widely when they are given the story and not what News Shirt made of it? It runs the pitch stage alone on a
  // story, with the same texts, and gives the writers only what was reported and said (for a theme, its subject):
  // no reading, no takes, no lines, no designs, no shirts. It touches no story's own state.
  // Arms. "story": all four writers on the usual model. "mix": each writer on a different model, to see whether four
  // different minds pitch more widely than four copies of one (the writer and the model change together, so it
  // cannot say which model is better at which method).
  const MIX = { insister: "claude-fable-5-2", witness: "claude-sonnet-5-5", format_thief: "claude-opus-5-5", connector: "claude-haiku-5-5" };
  // "funnel": a wider top. Every writer pitches on the cheapest quick model of each of three makers, so twelve calls
  // and up to 36 pitches a story (Lowell, Dec 11: the stronger models seem trained toward the one expected answer;
  // "use only the cheap fast models from the three providers to generate a larger top of funnel"). A call that
  // fails is written down and the rest stand.
  const CHEAP = { haiku: "claude-haiku-5-5", nano: "gpt-5.4-nano", flashlite: "gemini-3.1-flash-lite" };
  // The same on the middle model of each maker (Lowell, Dec 11: "a test with Sonnet level models from all three
  // labs"). "funnel2" is the cheap set again on the texts as they now stand, kept apart so the set he rated is not
  // written over.
  const MID = { sonnet: "claude-sonnet-5-5", sol: "gpt-6.2-sol", flash: "gemini-3.5-flash" };
  // And on the largest of each (Lowell, Dec 11: "rerun the pitch test with Opus level models").
  const TOP = { opus: "claude-opus-5-5", astra: "gpt-6.2-astra", pro: "gemini-3.1-pro-preview" };
  // One model alone, for a base and a set side by side (Lowell, Dec 11: "Let's use the middle tier Sol model").
  const SETS = { funnel: CHEAP, funnel2: CHEAP, funnelmid: MID, funneltop: TOP, sol: { sol: "gpt-6.2-sol" } };
  // "set": the same pitch stage under a set of settings (or none, for the base), on one of the model sets above, so
  // a base and two or three sets can be put side by side on one story.
  async function funnelTest(id, job, given, arm = "funnel", set = null) {
    const CHEAP = SETS[set ? set.on : arm];
    if (!CHEAP) throw new Error("No such set of models.");
    const stamp = set && settings ? settings.stamp(set.picks) : null;
    const tag = set ? `set-${(set.picks.audience || "off")}.${(set.picks.tone || "off")}` : arm;
    const pairs = WRITERS.flatMap((w) => Object.entries(CHEAP).map(([short, m]) => ({ w, short, m })));
    const got = await Promise.allSettled(pairs.map(({ w, short, m }) => model.ask({ model: m, system: sys(writerTexts(w, "step_pitch")) + textFor(stamp, w), same: block("The story record", given), user: sheetFor(w), schema: FORMS.pitch, maxTokens: 16000, timeoutMs: 400000, label: `pitchtest-${tag}:${w}:${short}`, job: `test-${id}` })));
    const out = { id, arm: tag, settings: set ? labelOf(stamp) : undefined, models: CHEAP, headline: job.headline, at: new Date().toISOString(), given: Object.keys(given), given_chars: JSON.stringify(given).length,
      pitches: got.flatMap((g, i) => (g.status === "fulfilled" ? (g.value.pitches || []).slice(0, PAGE.pitches).map((x, n) => ({ key: `${pairs[i].w}.${pairs[i].short}.${n + 1}`, writer: pairs[i].w, model: pairs[i].m, title: x.title, pitch: x.pitch })) : [])),
      failed: got.map((g, i) => (g.status === "rejected" ? { writer: pairs[i].w, model: pairs[i].m, why: String(g.reason.message || g.reason).slice(0, 400) } : null)).filter(Boolean) };
    records.saveTest(`pitch-${tag}-${id}`, out);
    return out;
  }
  // "rate": the head writer reacts to a funnel's pitches as he did (Dec 11): the same order, no writer or model
  // shown, the same evened-out punctuation, and only the headline and summary of the story, not the record. The
  // question in the user message is the session's own wording for this test and is not one of his texts.
  const plain = (t) => String(t).replace(/\s+/g, " ").replace(/\s*\u2014\s*/g, ", ").replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/\u2013/g, " to ").trim();
  async function rateTest(id, job, record, order, of = "funnel") {
    if (!/^[a-z0-9.-]+$/.test(of)) throw new Error("No such set.");
    const funnel = records.tests(`pitch-${of}-${id}`).find((t) => t.id === id && t.arm === of);
    if (!funnel) throw new Error("No funnel has been run on this story.");
    const by = new Map(funnel.pitches.map((x) => [x.key, x]));
    const keys = order.length ? order : funnel.pitches.map((x) => x.key);
    if (keys.some((k) => !by.has(k)) || keys.length !== funnel.pitches.length) throw new Error("The order does not match the funnel's pitches.");
    const shown = keys.map((k, i) => ({ number: i + 1, title: plain(by.get(k).title), pitch: plain(by.get(k).pitch) }));
    const g = await model.ask({ model: judge, system: sys(["house", "head_writer"]), user: [block("The story", record.post || job.headline), block("The pitches", shown), "Read each pitch once, as the audience. Give your reaction to every one, by its number."].join("\n\n"),
      schema: obj({ ratings: arr(obj({ number: { type: "integer" }, reaction: REACTION, why: str })) }), maxTokens: 12000, label: "pitchtest-rate:head_writer", job: `test-${id}` });
    const out = { id, arm: "rate", of, model: judge, headline: job.headline, at: new Date().toISOString(), ratings: (g.ratings || []).map((r) => ({ ...r, key: keys[r.number - 1], title: (shown[r.number - 1] || {}).title })) };
    records.saveTest(of === "funnel" ? `pitch-rate-${id}` : `pitch-rate-${of}-${id}`, out);
    return out;
  }
  // A pitch he picked in a blind rating, opened as a story of its own at the treatment, so the page's own stages
  // take it on to a script (Lowell, Dec 11: "Let's do scripts for the USPS pitches that got smiles"). It carries the
  // settings its pitch was written under. Marked as a test; it is a second piece on a story that has one.
  function develop(id, of, key, note = "") {
    const job = records.getJob(id);
    const set = records.tests(`pitch-${of}-${id}`).find((t) => t.id === id && t.arm === of);
    const p = set && (set.pitches || []).find((x) => x.key === key);
    if (!job || !p) throw new Error("No such story, set or pitch.");
    const m = /^set-([a-z0-9-]+)\.([a-z0-9-]+)$/.exec(of), off = (x) => (x === "off" ? "" : x);
    const nid = `${id}-${of.replace(/[^a-z0-9]+/g, "")}-${key.replace(/[^a-z0-9]+/g, "")}`;
    if (records.getJob(nid)) return records.getJob(nid);
    const pitch = { key: `${p.writer}.1`, writer: p.writer, title: p.title, pitch: p.pitch };
    const made = { id: nid, run: job.run, story: job.story, type: job.type, headline: `${job.headline} (from the pitch "${p.title}")`, opened: new Date().toISOString(), record_revision: job.record_revision,
      stage: "treatment", state: "open", held: "", blocked: "", log: [], test: true, from: { story: id, set: of, key, model: p.model, note },
      settings: m && settings ? settings.stamp({ audience: off(m[1]), tone: off(m[2]) }) : null,
      pitches: [pitch], wishes: [], order: [{ key: pitch.key, why: note || "Picked by him in a blind rating." }], attempts: [{ pitch: pitch.key, passes: 0 }] };
    records.saveJob(made);
    return made;
  }
  // A one-off (Dec 14, 2026): a script written before the form carried the place is given one pass to gain a
  // place and an opening, and a cold reader then says where it put everyone. The story stays where it is on the
  // line. The writer is handed the script step's text as well, since that is where setting a scene is taught.
  const RESTAGE_NOTE = "The script's form now opens with the place and with where everyone is as it begins. Your script was written before that. Give it again in the new form: set the place and the opening, and where someone moves say from where and to where. Change no line of speech and no beat that does not need it.";
  async function restage(id) {
    const job = records.getJob(id), record = job && records.getRecord(job.run, job.story);
    if (!job || !record) throw new Error("No such story, or its record is not on the disk.");
    const a = now(job), before = latestScript(a);
    if (!before) throw new Error("This story has no script yet.");
    const script = await ask(job, author(job), { model: maker, system: sys([...writerTexts(author(job), "step_script"), "step_script_revision"]), record, user: material(["Your treatment", latestTreatment(a)], ["Your script", before], ["The cast", castWithSheets(a)], ["The head writer's note", RESTAGE_NOTE]), schema: FORMS.script, maxTokens: 8000 });
    const cold = await ask(job, "cold_reader", { model: judge, system: sys(["cold_reader", "step_cold_read"]), user: material(["The script", script]), schema: FORMS.cold_read, maxTokens: 8000 });
    a.script_before_restage = before; a.script_3 = script; a.restaged = { at: new Date().toISOString(), cold };
    records.saveJob(job);
    return { id, place: script.place, opening: script.opening, seconds: script.seconds, lines: script.lines, cold };
  }
  async function pitchTest(id, arm = "story", order = [], of = "funnel", set = null) {
    const job = records.getJob(id), record = job && records.getRecord(job.run, job.story);
    if (!record) throw new Error("No such story, or its record is not on the disk.");
    const given = Object.fromEntries(["post", "reported", "talk", "theme"].filter((k) => record[k]).map((k) => [k, record[k]]));
    if (arm === "set") return funnelTest(id, job, given, arm, set);
    if (SETS[arm]) return funnelTest(id, job, given, arm);
    if (arm === "rate") return rateTest(id, job, record, order, of);
    const modelFor = (w) => (arm === "mix" ? MIX[w] : maker);
    const call = (w) => model.ask({ model: modelFor(w), system: sys(writerTexts(w, "step_pitch")), same: block("The story record", given), user: sheetFor(w), schema: FORMS.pitch, maxTokens: 8000, label: `pitchtest-${arm}:${w}`, job: `test-${id}` });
    const first = await call(WRITERS[0]), rest = await Promise.all(WRITERS.slice(1).map(call));
    const out = { id, arm, models: Object.fromEntries(WRITERS.map((w) => [w, modelFor(w)])), headline: job.headline, at: new Date().toISOString(), given: Object.keys(given), given_chars: JSON.stringify(given).length,
      pitches: [first, ...rest].flatMap((g, i) => (g.pitches || []).slice(0, PAGE.pitches).map((x, n) => ({ key: `${WRITERS[i]}.${n + 1}`, writer: WRITERS[i], title: x.title, pitch: x.pitch }))) };
    records.saveTest(arm === "story" ? `pitch-${id}` : `pitch-${arm}-${id}`, out);
    return out;
  }

  return { advance, allTexts, pitchTest, develop, restage, STAGES, WRITERS, COMPANY, PAGE, FORMS };
}

module.exports = { makePage, WRITERS, COMPANY, PAGE, FORMS, FORMAT };
