const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { makeStore } = require("../web/store.js");
const { makeCost } = require("../web/cost.js");
const { makePrompts } = require("../web/prompts.js");
const { VARIABLES } = require("../web/config.js");
const { tmp, standInTexts, fakeModel, fakeNewsShirt, app, serve, json } = require("../testkit/helpers.js");

const prices = require("../web/prices.json");

test("the store writes whole files and reads back what it wrote", () => {
  const s = makeStore(tmp("store"));
  assert.strictEqual(s.readJson("a/b.json", "none"), "none");
  s.writeJson("a/b.json", { n: 1 });
  assert.deepStrictEqual(s.readJson("a/b.json"), { n: 1 });
  s.append("l.jsonl", { a: 1 }); s.append("l.jsonl", { a: 2 });
  fs.appendFileSync(path.join(s.dir, "l.jsonl"), '{"torn":');
  assert.deepStrictEqual(s.lines("l.jsonl"), [{ a: 1 }, { a: 2 }]);
  assert.deepStrictEqual(s.list("a"), ["b.json"]);
});

test("cost: nothing may be spent with no cap, no price, or the cap reached", () => {
  const none = makeCost({ store: makeStore(tmp("c0")), prices, capUsd: 0 });
  assert.match(none.allow("claude-opus-5-5").why, /No spending cap/);
  const c = makeCost({ store: makeStore(tmp("c1")), prices, capUsd: 0.05 });
  assert.match(c.allow("some-other-model").why, /No price/);
  assert.strictEqual(c.allow("claude-opus-5-5").ok, true);
  // 10,000 in and 1,000 out on Opus at $4 and $20 a million is 4 cents and 2 cents.
  const usd = c.record({ label: "t", model: "claude-opus-5-5", job: "j1", usage: { input: 10000, output: 1000 } });
  assert.ok(Math.abs(usd - 0.06) < 1e-9);
  assert.match(c.allow("claude-opus-5-5").why, /cap of \$0\.05 is reached/);
  assert.deepStrictEqual(c.byJob("j1").calls, 1);
});

test("texts: only what is in prompts/ is used, and only what is below the dashes", () => {
  const dir = tmp("p");
  fs.mkdirSync(path.join(dir, "drafts")); fs.mkdirSync(path.join(dir, "company"));
  fs.writeFileSync(path.join(dir, "house.md"), "A note for people.\n\n---\n\nThe world is real.\n");
  fs.writeFileSync(path.join(dir, "drafts", "director.md"), "---\nA draft.");
  fs.writeFileSync(path.join(dir, "company", "booster.md"), "No dashes here.");
  fs.writeFileSync(path.join(dir, "empty.md"), "Only a note.\n---\n");
  const p = makePrompts(dir);
  assert.strictEqual(p.get("house"), "The world is real.");
  assert.strictEqual(p.get("company/booster"), "No dashes here.");
  assert.strictEqual(p.get("drafts/director"), null);
  assert.strictEqual(p.get("../house"), null);
  assert.deepStrictEqual(p.missing(["house", "director", "empty"]), ["director", "empty"]);
});

test("News Shirt: only a published shirt opens a story, a failed read is not skipped, a pulled shirt holds its story", async () => {
  const rows = [
    { run: 48, story: "s-pub", state: "published", updated: "2026-12-09T10:00:00Z", revision: 1 },
    { run: 48, story: "s-wait", state: "waiting in triage", updated: "2026-12-09T11:00:00Z", revision: 1 },
    { run: 48, story: "s-broke", state: "published", updated: "2026-12-09T12:00:00Z", revision: 1 },
  ];
  const seen = [], broken = ["s-broke"];
  const a = app({}, fakeNewsShirt({ rows, broken, seen }));
  const first = await a.records.sync();
  assert.deepStrictEqual([first.listed, first.read, first.opened, first.failed.length], [3, 2, 1, 1]);
  assert.strictEqual(seen[0].key, "the-key");
  assert.ok(seen[0].url.endsWith("/api/records"), "the place was not moved on, so the next reading asks for everything");
  assert.strictEqual(a.records.jobs().length, 1);
  assert.strictEqual(a.records.getJob("48-s-wait"), null);

  broken.length = 0;
  const second = await a.records.sync();
  assert.deepStrictEqual([second.read, second.opened, second.failed.length], [3, 1, 0]);
  assert.strictEqual(a.records.jobs().length, 2);

  rows[0].state = "archived"; rows[0].revision = 2; rows[0].updated = "2026-12-10T09:00:00Z";
  seen.length = 0;
  const third = await a.records.sync();
  assert.ok(seen[0].url.includes("since=2026-12-09T12"), "now it asks only for what changed");
  assert.strictEqual(third.held, 1);
  assert.match(a.records.getJob("48-s-pub").held, /no longer published/);
  const step = await a.page.advance("48-s-pub");
  assert.match(step.blocked, /no longer published/);
});

test("the page: a stage without its texts does not run, and says which are missing", async () => {
  const calls = [];
  const rows = [{ run: 48, story: "s1", state: "published", updated: "2026-12-09T10:00:00Z", revision: 1 }];
  const news = fakeNewsShirt({ rows }), model = fakeModel({ calls });
  const a = app({}, (url, o) => (url.includes("anthropic") ? model(url, o) : news(url, o)));
  await a.records.sync();
  standInTexts(a.dirs.prompts, ["writer_witness", "step_pitch"]);
  const j = await a.page.advance("48-s1");
  assert.strictEqual(j.stage, "pitch");
  assert.match(j.blocked, /No text yet for: step_pitch, writer_witness|No text yet for: .*writer_witness/);
  assert.strictEqual(calls.length, 0, "no model was asked");
});

test("the page: with no cap set a step is refused and nothing is spent", async () => {
  const calls = [];
  const rows = [{ run: 48, story: "s1", state: "published", updated: "2026-12-09T10:00:00Z", revision: 1 }];
  const news = fakeNewsShirt({ rows }), model = fakeModel({ calls });
  const a = app({ SPEND_CAP_USD: "" }, (url, o) => (url.includes("anthropic") ? model(url, o) : news(url, o)));
  await a.records.sync(); standInTexts(a.dirs.prompts);
  const j = await a.page.advance("48-s1");
  assert.match(j.blocked, /No spending cap/);
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(a.cost.spent(), 0);
});

test("the page: one more pass once, a kill takes the next pitch, and a shoot ends the page", async () => {
  const calls = [];
  const rows = [{ run: 48, story: "s1", state: "published", updated: "2026-12-09T10:00:00Z", revision: 1 }];
  const news = fakeNewsShirt({ rows });
  // First pitch: again, then again (a second again is a kill). Second pitch: shoot.
  const model = fakeModel({ calls, rulings: ["again", "again", "shoot"] });
  const a = app({}, (url, o) => (url.includes("anthropic") ? model(url, o) : news(url, o)));
  await a.records.sync(); standInTexts(a.dirs.prompts);
  const id = "48-s1", path = [];
  for (let i = 0; i < 40; i++) { const j = await a.page.advance(id); assert.strictEqual(j.blocked, "", `step ${i}: ${j.blocked}`); path.push(j.stage); if (j.state !== "open") break; }
  const j = a.records.getJob(id);
  assert.strictEqual(j.state, "ready for the screen");
  assert.strictEqual(j.pitches.length, 12, "four writers, up to three pitches each");
  assert.strictEqual(j.wishes.length, 4);
  assert.strictEqual(j.order.length, 2, "an unknown key and a repeat are dropped");
  assert.strictEqual(j.attempts.length, 2);
  assert.deepStrictEqual(j.attempts.map((x) => x.outcome), ["kill", "shoot"]);
  assert.strictEqual(j.attempts[0].passes, 1);
  assert.ok(j.attempts[0].script_3, "the extra pass wrote a third script");
  assert.strictEqual(j.attempts[0].treatment_notes.length, 4, "three writers and the director");
  assert.deepStrictEqual(j.attempts[1].read.troupe.map((t) => t.player), ["literalist", "plain_one"]);
  // The cold reader is given the script and nothing else.
  const cold = calls.find((c) => c.props.includes("understood"));
  assert.ok(cold.user.startsWith("## The script") && !cold.user.includes("The story record"));
  assert.ok(!cold.system.includes("house"));
  // Makers on one model, judges on the other.
  assert.ok(calls.filter((c) => c.props.includes("pitches")).every((c) => c.model === "claude-opus-5-5"));
  assert.ok(calls.filter((c) => c.props.includes("ruling")).every((c) => c.model === "claude-fable-5-2"));
  // Every call was counted, and the count is by story.
  assert.strictEqual(a.cost.byJob(id).calls, calls.length);
  assert.ok(a.cost.spent() > 0);
  // Every role but the cold reader is handed the sheet of facts about the piece.
  const isCold = (c) => c.props.includes("understood");
  assert.ok(calls.filter((c) => !isCold(c)).every((c) => c.user.startsWith("## The sheet of facts about this piece") && c.user.includes("15 to 30 seconds")));
  assert.ok(calls.filter(isCold).every((c) => c.user.startsWith("## The script") && !c.user.includes("sheet of facts")));
  // Casting is shown what each player has played; a part is written down only when a piece is ruled to shoot.
  const castings = calls.filter((c) => c.props.includes("cast"));
  assert.ok(castings.length === 2 && castings.every((c) => c.user.includes("Nobody has played anything yet.")));
  const played = a.records.recentParts(6);
  assert.deepStrictEqual(Object.keys(played).sort(), ["literalist", "plain_one"]);
  assert.deepStrictEqual([played.literalist.parts_played, played.literalist.to_lane, played.plain_one.against_lane], [1, 1, 1]);
  assert.strictEqual(played.literalist.latest[0].role, "the clerk");
  const after = await a.page.advance(id);
  assert.strictEqual(after.stage, "screen");
});

test("the page: a ruling to shoot with a stance that does not hold is a kill", async () => {
  const rows = [{ run: 48, story: "s1", state: "published", updated: "2026-12-09T10:00:00Z", revision: 1 }];
  const news = fakeNewsShirt({ rows }), model = fakeModel({ rulings: [{ ruling: "shoot", holds: false }] });
  const a = app({}, (url, o) => (url.includes("anthropic") ? model(url, o) : news(url, o)));
  await a.records.sync(); standInTexts(a.dirs.prompts);
  for (let i = 0; i < 40; i++) { const j = await a.page.advance("48-s1"); if (j.state !== "open") break; }
  const j = a.records.getJob("48-s1");
  assert.strictEqual(j.state, "closed");
  assert.match(j.closed_why, /No pitch survived/);
  assert.deepStrictEqual(j.attempts.map((x) => x.outcome), ["kill", "kill"]);
});

test("the service: status shows counts and no values; Admin opens only with the key", async () => {
  const full = Object.fromEntries(VARIABLES.map((n) => [n, "secret-value"]));
  const a = app({ ...full, SPEND_CAP_USD: "5", ADMIN_KEY: "open-sesame", RAILWAY_VOLUME_MOUNT_PATH: tmp("vol") }, async () => { throw new Error("no network in this test"); });
  await serve(a, async (call) => {
    const st = await call("/api/status");
    const s = JSON.parse(st.body);
    assert.strictEqual(s.variables.set, VARIABLES.length);
    assert.deepStrictEqual(s.variables.missing, []);
    assert.strictEqual(s.volume.mounted, true);
    assert.strictEqual(s.page_stages_built, 11);
    assert.strictEqual(s.texts.in_place, 0);
    assert.ok(!st.body.includes("secret-value") && !st.body.includes("open-sesame") && !st.body.includes("/tmp/"));

    const home = await call("/");
    assert.match(home.body, /Nothing here yet/); assert.match(home.body, /noindex/);
    assert.match((await call("/robots.txt")).body, /Disallow: \//);
    assert.strictEqual((await call("/nope")).code, 404);

    assert.strictEqual((await call("/admin")).headers.location, "/admin/login");
    assert.strictEqual((await call("/admin/login", { method: "POST", body: "key=wrong" })).code, 401);
    const inn = await call("/admin/login", { method: "POST", body: "key=open-sesame" });
    assert.strictEqual(inn.code, 303);
    const cookie = inn.headers["set-cookie"][0].split(";")[0];
    assert.ok(!cookie.includes("open-sesame"));
    const over = await call("/admin", { headers: { cookie } });
    assert.strictEqual(over.code, 200);
    assert.match(over.body, /0 of 33 are in place/);
    const sync = await call("/admin/sync", { method: "POST", headers: { cookie } });
    assert.match(sync.body, /News Shirt could not be read/);
    assert.match((await call("/admin/triage", { headers: { cookie } })).body, /Nothing is waiting/);
    assert.match((await call("/admin/texts", { headers: { cookie } })).body, /step_ruling\.md/);
  });
  const closed = app({ ADMIN_KEY: "" }, async () => { throw new Error("x"); });
  await serve(closed, async (call) => { assert.match((await call("/admin/login")).body, /nobody is let in/); assert.strictEqual((await call("/admin/login", { method: "POST", body: "key=" })).code, 401); });
});

test("Admin hands over the kept records as one file, and only to someone signed in", async () => {
  const rows = [{ run: 3, story: "b", state: "published", updated: "2026-12-02T00:00:00Z" }, { run: 2, story: "a", state: "archived", updated: "2026-12-01T00:00:00Z" }];
  const a = app({ ADMIN_KEY: "open-sesame" }, fakeNewsShirt({ rows }));
  await serve(a, async (call) => {
    assert.strictEqual((await call("/admin/records.json")).headers.location, "/admin/login");
    const inn = await call("/admin/login", { method: "POST", body: "key=open-sesame" });
    const cookie = inn.headers["set-cookie"][0].split(";")[0];
    assert.deepStrictEqual(JSON.parse((await call("/admin/records.json", { headers: { cookie } })).body).records, []);
    await call("/admin/sync", { method: "POST", headers: { cookie } });
    const got = JSON.parse((await call("/admin/records.json", { headers: { cookie } })).body).records;
    assert.deepStrictEqual(got.map((r) => [r.identity.run, r.identity.story_id]), [[2, "a"], [3, "b"]]);
    assert.strictEqual(got[0].kept_shirts[0].standing.state, "archived");
    assert.strictEqual((await call("/admin/ledger.json")).headers.location, "/admin/login");
    assert.deepStrictEqual(JSON.parse((await call("/admin/ledger.json", { headers: { cookie } })).body), { calls: [] });
  });
});

test("the record is sent as the part that is the same, the first pitch goes alone, and the sheet is cut to the role", async () => {
  const calls = [];
  const news = fakeNewsShirt({ rows: [{ run: 48, story: "s1", state: "published", updated: "2026-12-09T10:00:00Z" }] });
  const model = fakeModel({ calls });
  const a = app({}, (url, o) => (url.includes("anthropic") ? model(url, o) : news(url, o)));
  await a.records.sync(); standInTexts(a.dirs.prompts);
  for (let i = 0; i < 20; i++) { const j = await a.page.advance("48-s1"); if (j.state !== "open") break; }
  const j = a.records.getJob("48-s1");
  assert.strictEqual(j.state, "ready for the screen");
  // Seven kinds of call are given the record; each has it as the same part and not again in what follows.
  const withRecord = calls.filter((c) => c.same);
  assert.strictEqual(withRecord.length, 9, "four pitches, treatment, its revision, script, its revision, the ruling");
  // The head writer picks without the record: the story as the audience has it, and the pitches.
  const pick = calls.find((c) => c.props.includes("order"));
  assert.ok(pick && !pick.same && pick.user.includes("## The story") && pick.user.includes("## The pitches"));
  assert.ok(withRecord.every((c) => c.same.startsWith("## The story record") && c.same === withRecord[0].same && !c.user.includes("The story record") && !c.system.includes("The story record")));
  assert.ok(calls.filter((c) => !c.same).every((c) => !c.user.includes('"kept_shirts"')));
  // Only the director is told the frame.
  const director = calls.filter((c) => c.system.includes("director") && c.props.includes("note"));
  assert.ok(director.length === 2 && director.every((c) => c.user.includes('"frame"')));
  assert.ok(calls.filter((c) => !director.includes(c)).every((c) => !c.user.includes('"frame"')));
  assert.ok(calls.filter((c) => c.props.includes("pitches")).every((c) => c.user.includes('"length"')));
  // The head writer's reaction is kept on one scale at the pick and at the ruling.
  assert.deepStrictEqual(j.order[0].reaction, { amused: "a smile", also: ["surprised"] });
  assert.strictEqual(j.attempts[0].ruling.reaction.amused, "a flicker");
});

test("when one call of several fails, the answers that came back are kept and not asked for again", async () => {
  const calls = [];
  const news = fakeNewsShirt({ rows: [{ run: 48, story: "s1", state: "published", updated: "2026-12-09T10:00:00Z" }] });
  let down = true;
  // The director's note on the treatment fails the first time it is asked for.
  const model = fakeModel({ calls, fail: (body) => down && body.model === "claude-fable-5-2" && Object.keys(body.output_config.format.schema.properties).includes("note") && !(down = false) });
  const a = app({}, (url, o) => (url.includes("anthropic") ? model(url, o) : news(url, o)));
  await a.records.sync(); standInTexts(a.dirs.prompts);
  let j;
  for (let i = 0; i < 6; i++) { j = await a.page.advance("48-s1"); if (j.blocked) break; }
  assert.strictEqual(j.stage, "treatment_notes");
  assert.ok(/answered 500/.test(j.blocked));
  assert.strictEqual(Object.keys(a.records.getJob("48-s1").partial.got).length, 3, "the three writers' notes are kept");
  const before = calls.length;
  j = await a.page.advance("48-s1");
  assert.strictEqual(j.blocked, "");
  assert.strictEqual(j.stage, "treatment_revision");
  assert.strictEqual(calls.length - before, 1, "only the director is asked again");
  assert.strictEqual(j.attempts[0].treatment_notes.length, 4);
  assert.strictEqual(a.records.getJob("48-s1").partial, undefined);
});

test("the pitch test gives the writers the story without what News Shirt made of it, and leaves the story alone", async () => {
  const calls = [];
  const news = fakeNewsShirt({ rows: [{ run: 48, story: "s1", state: "published", updated: "2026-12-09T10:00:00Z" }] });
  const model = fakeModel({ calls });
  const a = app({}, (url, o) => (url.includes("anthropic") ? model(url, o) : news(url, o)));
  await a.records.sync(); standInTexts(a.dirs.prompts);
  const before = JSON.stringify(a.records.getJob("48-s1"));
  const out = await a.page.pitchTest("48-s1");
  assert.strictEqual(calls.length, 4);
  assert.ok(calls.every((c) => c.same.includes("Story s1") && !c.same.includes("kept_shirts") && !c.same.includes('"reading"') && !c.same.includes('"takes"')));
  assert.strictEqual(out.pitches.length, 12);
  assert.strictEqual(JSON.stringify(a.records.getJob("48-s1")), before);
  assert.strictEqual(a.records.tests("pitch-").length, 1);
  // The other arm puts each writer on a different model.
  calls.length = 0;
  const mix = await a.page.pitchTest("48-s1", "mix");
  assert.strictEqual(new Set(calls.map((c) => c.model)).size, 4);
  assert.strictEqual(mix.arm, "mix");
  assert.strictEqual(a.records.tests("pitch-").length, 2);
});

test("models from three makers are asked each in its own way, typed, and counted", async () => {
  const sent = [];
  const fetchImpl = async (url, o) => {
    const body = JSON.parse(o.body); sent.push({ url, headers: o.headers, body });
    const answer = JSON.stringify({ note: "ok" });
    if (url.includes("openai.com")) return json(200, { choices: [{ message: { content: answer }, finish_reason: "stop" }], usage: { prompt_tokens: 1000, completion_tokens: 200, prompt_tokens_details: { cached_tokens: 400 } } });
    if (url.includes("googleapis.com")) return json(200, { candidates: [{ content: { parts: [{ text: answer }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 150, thoughtsTokenCount: 50 } });
    return json(200, { content: [{ type: "text", text: answer }], stop_reason: "end_turn", usage: { input_tokens: 1000, output_tokens: 200 } });
  };
  const a = app({ OPENAI_API_KEY: "o-key", GOOGLE_API_KEY: "g-key" }, fetchImpl);
  const schema = { type: "object", properties: { note: { type: "string" } }, required: ["note"], additionalProperties: false };
  for (const model of ["claude-haiku-5-5", "gpt-5.4-nano", "gemini-3.1-flash-lite"]) assert.deepStrictEqual(await a.model.ask({ model, system: "S", same: "SAME", user: "U", schema, label: "t" }), { note: "ok" });
  assert.strictEqual(sent[1].headers.authorization, "Bearer o-key");
  assert.deepStrictEqual(sent[1].body.response_format.json_schema.schema, schema);
  assert.ok(sent[1].body.messages[0].content.startsWith("SAME"));
  assert.strictEqual(sent[2].headers["x-goog-api-key"], "g-key");
  assert.ok(sent[2].url.endsWith("/models/gemini-3.1-flash-lite:generateContent"));
  assert.deepStrictEqual(sent[2].body.generationConfig.responseJsonSchema, schema);
  const led = a.cost.entries();
  assert.deepStrictEqual([led[1].in, led[1].cacheRead, led[1].out], [600, 400, 200]);
  assert.deepStrictEqual([led[2].in, led[2].out], [1000, 200], "thinking is counted as output");
  assert.ok(led.every((e) => e.usd > 0));
  // With no key for a maker, its models cannot be asked.
  const b = app({}, fetchImpl);
  await assert.rejects(() => b.model.ask({ model: "gpt-5.4-nano", system: "S", user: "U", schema }), /OPENAI_API_KEY is not set/);
});

test("settings: Off adds nothing, a chosen option reaches only the roles it is meant for, and a story keeps its settings", async () => {
  const run = async (prepare) => {
    const calls = [];
    const news = fakeNewsShirt({ rows: [{ run: 48, story: "s1", state: "published", updated: "2026-12-09T10:00:00Z" }] });
    const model = fakeModel({ calls });
    const a = app({}, (url, o) => (url.includes("anthropic") ? model(url, o) : news(url, o)));
    await a.records.sync(); standInTexts(a.dirs.prompts);
    if (prepare) prepare(a);
    for (let i = 0; i < 20; i++) { const j = await a.page.advance("48-s1"); if (j.state !== "open") break; }
    return { a, calls, job: a.records.getJob("48-s1") };
  };
  const strip = (calls) => calls.map((c) => ({ system: c.system, same: c.same, user: c.user }));
  // With nothing in the library, and with options there but Off, every call is the same, word for word.
  const bare = await run();
  const off = await run((a) => { a.settings.saveOption("audience", { name: "Night shift", text: "AUDIENCE WORDS" }); a.settings.saveOption("tone", { name: "Dry", text: "TONE WORDS" }); });
  assert.deepStrictEqual(strip(off.calls), strip(bare.calls));
  assert.strictEqual(off.job.settings, null);
  assert.deepStrictEqual(off.a.status().settings, { audience: { pick: "Off", version: 0, options: 1 }, tone: { pick: "Off", version: 0, options: 1 } });
  // Chosen: writers, the head writer and the director read both; the cold reader reads who it is; casting and the troupe read neither.
  const on = await run((a) => { const au = a.settings.saveOption("audience", { name: "Night shift", text: "AUDIENCE WORDS" }), to = a.settings.saveOption("tone", { name: "Dry", text: "TONE WORDS" }); a.settings.set({ audience: au.id, tone: to.id }); });
  assert.strictEqual(on.calls.length, bare.calls.length);
  const has = (c, w) => c.system.includes(w);
  const kind = (c) => (c.system.includes("cold_reader") ? "cold" : c.system.includes("casting_director") || c.system.includes("troupe") ? "none" : "both");
  for (const c of on.calls) {
    const k = kind(c);
    assert.strictEqual(has(c, "AUDIENCE WORDS"), k !== "none", `audience, ${k}`);
    assert.strictEqual(has(c, "TONE WORDS"), k === "both", `tone, ${k}`);
  }
  assert.ok(on.calls.some((c) => kind(c) === "cold") && on.calls.some((c) => kind(c) === "none"));
  on.calls.forEach((c, i) => assert.ok(c.system.startsWith(bare.calls[i].system) && c.user === bare.calls[i].user, "a role's own text and what it is handed are unchanged"));
  // The story carries the words it was pitched under; a later edit to the option is a new version and does not reach it.
  assert.deepStrictEqual(on.job.settings.tone, { id: "dry", name: "Dry", rev: 1, text: "TONE WORDS" });
  assert.strictEqual(on.a.settings.saveOption("tone", { id: "dry", name: "Dry", text: "NEW WORDS" }).rev, 2);
  assert.strictEqual(on.a.records.getJob("48-s1").settings.tone.text, "TONE WORDS");
  // The one in use cannot be taken off the list; Off first.
  assert.throws(() => on.a.settings.retire("tone", "dry"), /in use/);
  on.a.settings.set({ tone: "" }); on.a.settings.retire("tone", "dry");
  assert.strictEqual(on.a.settings.options("tone").length, 0);
});

test("Runway: a call that can spend is counted, refused at the cap, followed to its end, and what it made is kept", async () => {
  const { makeRunway } = require("../web/runway.js");
  const { makeStore } = require("../web/store.js");
  const store = makeStore(tmp("runway"));
  let balance = 8000; const seen = [];
  const fetchImpl = async (url, opts = {}) => {
    seen.push({ url, method: opts.method || "GET", auth: (opts.headers || {}).authorization });
    const text = (code, body) => ({ status: code, ok: code < 300, text: async () => JSON.stringify(body), headers: { get: () => "application/json" } });
    if (url.endsWith("/v1/organization")) return text(200, { creditBalance: balance });
    if (url.endsWith("/v1/uploads")) return text(200, { uploadUrl: "https://upload.example/put", fields: { key: "k" }, runwayUri: "runway://abc" });
    if (url === "https://upload.example/put") return { ok: true, status: 204, headers: { get: () => "" }, text: async () => "" };
    if (url.endsWith("/v1/text_to_image")) { const b = JSON.parse(opts.body); if (!b.promptText) return text(400, { error: "promptText is required" }); return text(200, { id: "task-1" }); }
    if (url.endsWith("/v1/tasks/task-1")) { balance -= 8; return text(200, { id: "task-1", status: "SUCCEEDED", output: ["https://files.example/a.png?sig=1"] }); }
    if (url.startsWith("https://files.example/")) return { ok: true, status: 200, headers: { get: () => "image/png" }, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer };
    return text(404, { error: "no" });
  };
  const rw = makeRunway({ cfg: { runway: "the-runway-key", capCredits: 20 }, store, fetchImpl, wait: async () => {} });

  await assert.rejects(() => rw.run({ label: "x", path: "organization/delete_everything", body: {}, estimate: 1 }), /Not a call/);
  await assert.rejects(() => rw.run({ label: "x", path: "text_to_image", body: {} }), /expected to cost/);
  await assert.rejects(() => rw.ask("POST", "text_to_image", {}), /can spend/);

  const away = await rw.run({ label: "no prompt", path: "text_to_image", body: { model: "gen4_image" }, estimate: 8 });
  assert.equal(away.ok, false);
  assert.equal(rw.counted(), 0, "a call Runway turned away is not counted");

  const r = await rw.run({ label: "a still", path: "/v1/text_to_image", body: { model: "gen4_image", promptText: "a porch" }, estimate: 8 });
  assert.equal(r.ok, true);
  for (let i = 0; i < 20 && !rw.entries().find((e) => e.id === r.id && e.credits !== undefined); i++) await new Promise((x) => setTimeout(x, 5));
  const e = rw.entries().find((x) => x.id === r.id);
  assert.equal(e.status, "succeeded");
  assert.equal(e.credits, 8, "what the account says it cost");
  assert.equal(e.files[0].name, "0.png");
  assert.ok(rw.file(r.id, "0.png"));
  assert.equal(rw.file("../x", "0.png"), null);

  const up = await rw.upload(r.id, "0.png");
  assert.equal(up.uri, "runway://abc");
  assert.ok(seen.some((c) => c.url === "https://upload.example/put" && !c.auth), "the file goes to the address handed back, without the key");
  await assert.rejects(() => rw.run({ label: "too much", path: "text_to_video", body: { model: "kling_4" }, estimate: 13 }), /cap of 20/);
  assert.ok(seen.every((c) => c.url.startsWith("https://files.example/") || c.url.startsWith("https://upload.example/") || c.auth === "Bearer the-runway-key"));
  // Two calls that shared a moment are counted together, by the balance before the first and after the last.
  const st2 = makeStore(tmp("runway2"));
  const t = Date.parse("2026-12-14T20:00:00Z");
  st2.append("runway/ledger.jsonl", { id: "a", at: new Date(t).toISOString(), status: "succeeded", estimate: 80, seconds: 120, credits: 158, balance_before: 1000, balance_after: 842 });
  st2.append("runway/ledger.jsonl", { id: "b", at: new Date(t + 1000).toISOString(), status: "succeeded", estimate: 80, seconds: 90, balance_before: 1000, balance_after: 921 });
  st2.append("runway/ledger.jsonl", { id: "c", at: new Date(t + 600000).toISOString(), status: "succeeded", estimate: 25, seconds: 20, balance_before: 842, balance_after: 822 });
  st2.append("runway/ledger.jsonl", { id: "d", at: new Date(t + 900000).toISOString(), status: "started", estimate: 30, balance_before: 822 });
  assert.equal(makeRunway({ cfg: { runway: "k", capCredits: 500 }, store: st2, fetchImpl }).counted(), 158 + 20 + 30);
  const none = makeRunway({ cfg: { runway: "k", capCredits: 0 }, store: makeStore(tmp("runway0")), fetchImpl });
  await assert.rejects(() => none.run({ label: "x", path: "text_to_image", body: {}, estimate: 1 }), /No cap/);
});

test("the bench's ear: a sample is sent as sound to a model that takes it, typed, and what it heard is kept", async () => {
  const { makeBench } = require("../web/bench.js");
  const { makeModel } = require("../web/model.js");
  const store = makeStore(tmp("ear"));
  const f = path.join(store.dir, "a.mp3"); fs.writeFileSync(f, Buffer.from([1, 2, 3]));
  const sent = [];
  const fetchImpl = async (url, opts) => { sent.push({ url, body: JSON.parse(opts.body) }); return json(200, { candidates: [{ content: { parts: [{ text: JSON.stringify({ sounds_like: "a woman", apparent_age: "thirties", accent: "general American", american: true, character_voice: false, quality: "Warm and even." }) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 40 } }); };
  const cost = makeCost({ store, prices, capUsd: 5 });
  const model = makeModel({ cfg: { gemini: "g" }, cost, fetchImpl });
  const runway = { entries: () => [{ id: "abc1", label: "voice sample: Maya", files: [{ name: "0.mp3" }] }, { id: "abc2", label: "a still", files: [{ name: "0.png" }] }], file: () => f };
  const bench = makeBench({ runway, model, store });
  assert.equal((await bench.listen()).started, true);
  for (let i = 0; i < 50 && bench.working(); i++) await new Promise((x) => setTimeout(x, 5));
  assert.equal(sent.length, 1, "only the voice sample is listened to");
  assert.equal(sent[0].body.contents[0].parts[0].inlineData.mimeType, "audio/mp3");
  assert.ok(sent[0].body.generationConfig.responseJsonSchema);
  assert.equal(bench.heard().Maya.accent, "general American");
  assert.equal(cost.entries().length, 1);
  await assert.rejects(() => model.ask({ model: "claude-opus-5-5", system: "x", user: "y", schema: {}, audio: { mime: "audio/mp3", data: "AA==" } }), /sound can only be sent/);
  assert.throws(() => bench.setPicks({ nope: 1 }), /players/);
  assert.equal(bench.setPicks({ players: [{ player: "The plain one", voices: ["Maya"] }], set_aside: [] }).players.length, 1);
});

test("productions: a story ruled to shoot is a production, and what was made is shown under it only where it was filed", () => {
  const { makeProductions } = require("../web/productions.js");
  const store = makeStore(tmp("productions"));
  const job = { id: "s1", headline: "A headline", state: "ready for the screen", pitches: [{ key: "witness.1", title: "The Piece", pitch: "What happens." }],
    attempts: [{ pitch: "witness.1", cast: [{ role: "The carrier", player: "plain_one", why: "w" }], script: { place: "A porch.", seconds: 29 }, ruling: { ruling: "shoot" } }] };
  const records = { jobs: () => [job, { id: "s2", headline: "Still at pitch", state: "open" }] };
  const file = (name) => ({ name, type: name.endsWith("mp4") ? "video/mp4" : name.endsWith("mp3") ? "audio/mpeg" : "image/png" });
  const entries = [
    { id: "v1", label: "a take", files: [file("0.mp4")], production: ["s1"], kind: "video" },
    { id: "c1", label: "a costume", files: [file("0.png")] },
    { id: "x1", label: "a stray test", files: [file("0.png")] },
    { id: "vs1", label: "voice sample: Maya", files: [file("0.mp3")] },
  ];
  const runway = { entries: () => entries, file: () => null, cap: () => 1500 };
  const bench = { heard: () => ({ Claudia: { id: "vs9", file: "0.mp3", accent: "general American" } }), samples: () => entries.filter((e) => e.id === "vs1") };
  const prompts = { get: () => "Lane.\n\nThe person. A woman in her mid 30s.\n" };
  const pr = makeProductions({ records, runway, bench, prompts, store });
  assert.deepEqual(pr.list().map((x) => x.title), ["The Piece"]);
  assert.throws(() => pr.file({ c1: { kind: "hat", productions: ["s1"] } }), /kind/);
  pr.file({ c1: { kind: "costume", productions: ["s1", "s9"] } });
  const v = pr.view("s1");
  assert.deepEqual(v.videos.map((e) => e.id), ["v1"], "filed by the call itself");
  assert.deepEqual(v.costumes.map((e) => e.id), ["c1"], "filed by hand");
  assert.equal(v.cast[0].voice, "Claudia"); assert.equal(v.cast[0].person, "A woman in her mid 30s.");
  assert.deepEqual(pr.unfiled().map((e) => e.id), ["x1"], "a voice sample is not shown among the tests");
  const html = pr.html({ p: "s1", tab: "cast", account: { gone: 10 } });
  assert.ok(html.includes("The Piece") && html.includes("Claudia") && !html.includes("Maya"));
  for (const [k] of pr.TABS) assert.ok(pr.html({ p: "s1", tab: k }).includes(`tab=${k}`));
  assert.ok(pr.html({ p: "tests" }).includes("a stray test")); assert.ok(pr.html({ p: "company" }).includes("plain one"));
});

test("the screen: a script ruled to shoot goes stage by stage to a finished short, stops for his triage, and pays for nothing twice", async (t) => {
  const { makeScreen, SCREEN } = require("../web/screen.js");
  const { makeMedia } = require("../web/media.js");
  const { execFileSync } = require("node:child_process");
  const media = makeMedia();
  if (!(await media.available())) return t.skip("ffmpeg is not on this machine");
  const dir = tmp("screen"), store = makeStore(dir), fx = path.join(dir, "fx"); fs.mkdirSync(fx, { recursive: true });
  const ff = (...a) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...a]);
  ff("-f", "lavfi", "-i", "color=c=gray:size=544x960", "-frames:v", "1", path.join(fx, "still.png"));
  ff("-f", "lavfi", "-i", "sine=frequency=300", "-t", "1", path.join(fx, "said.mp3"));
  const clip = (sec) => { const f = path.join(fx, `clip${sec}.mp4`); if (!fs.existsSync(f)) ff("-f", "lavfi", "-i", "testsrc=size=360x640:rate=30", "-f", "lavfi", "-i", "sine=frequency=500", "-t", String(sec), "-pix_fmt", "yuv420p", f); return f; };
  // A stand-in for Runway: each call makes a small real file, and every call is written down.
  const entries = [], ran = [];
  const runway = {
    entries: () => entries, cap: () => 5000, counted: () => 0,
    file: (id, name) => path.join(dir, "runway/files", id, name),
    upload: async (id, name) => ({ uri: `runway://${id}/${name}` }), uploadFile: async (f) => ({ uri: `runway://local/${path.basename(f)}` }),
    done: async (id) => entries.find((e) => e.id === id),
    run: async (spec) => {
      const id = `e${entries.length + 1}`, p = spec.path; ran.push(spec);
      const [src, name, type] = p === "text_to_image" ? [path.join(fx, "still.png"), "0.png", "image/png"] : p === "image_to_video" ? [clip(spec.body.duration), "0.mp4", "video/mp4"] : p === "speech_to_speech" ? [clip(1), "0.mp4", "video/mp4"] : [path.join(fx, "said.mp3"), "0.mp3", "audio/mpeg"];
      fs.mkdirSync(path.join(dir, "runway/files", id), { recursive: true }); fs.copyFileSync(src, path.join(dir, "runway/files", id, name));
      entries.push({ id, status: "succeeded", label: spec.label, production: [spec.production], kind: spec.kind, files: [{ name, type }] });
      return { id, ok: true };
    },
  };
  // A stand-in for the roles: each answers in the form it was asked for.
  const asked = []; let boardChecks = 0, pictureChecks = 0;
  const model = { ask: async (o) => {
    const P = o.schema.properties, has = (k) => k in P; asked.push({ label: o.label, by: o.model, images: (o.images || []).length, audio: !!o.audio, user: o.user, system: o.system });
    if (has("floor")) return { scene: "A sale on a porch.", floor: "A porch, the door behind him, the street behind her.", line: "From the walk side.", people: [{ role: "The carrier", called: ["CARRIER"], where: "top of the steps", side: "left" }, { role: "The homeowner", called: ["homeowner"], where: "the doorway", side: "right" }], props: [{ name: "mug", what: "A travel mug." }] };
    if (has("shots")) return { shots: [{ id: "A", shows: "both", size: "wide", who: ["The carrier", "The homeowner"], camera: "the walk", direction: "They face each other.", covers: [1, 2, 3, 99], listening: false }, { id: "B", shows: "her face", size: "close", who: ["The carrier"], camera: "his shoulder", direction: "She listens.", covers: [2, 3], listening: true }, { id: "A", shows: "twice", size: "wide", who: [], camera: "", direction: "", covers: [1], listening: false }],
      sequence: [{ shot: "A", lines: [1, 2] }, { shot: "B", lines: [3] }, { shot: "Z", lines: [1] }], note: "" };
    if (has("playing_at")) return { playing_at: "ordinary life", light: "gray day", camera: "still", colors: "brick and blue", edge: "none", why: "plain" };
    if (has("place")) return { place: "A porch.", details: ["a planter"], colors: "brick", photograph: "A brick porch in winter." };
    if (has("pick")) return { pick: P.pick.enum[1], why: "the best", note: "" };
    if (has("costumes")) return { costumes: P.costumes.items.properties.role.enum.map((role) => ({ role, wears: "a blue jacket", colors: "blue" })) };
    if (has("boards")) { boardChecks++; return { boards: [{ shot: "A", holds: true, fault: "" }, { shot: "B", holds: boardChecks > 1, fault: boardChecks > 1 ? "" : "She looks the wrong way." }], together: "One place." }; }
    if (has("photograph")) return { photograph: "She stands frame left looking right." };
    if (has("with_or_against")) return { music: true, what: "a small band", with_or_against: "with", turn: "", stop: "" };
    if (has("usable")) { const bad = o.user.includes('"id": "B"') && ++pictureChecks === 1; return { holds: !bad, faults: bad ? "The mug is gone." : "", usable: "all of it" }; }
    if (has("heard")) return { heard: [{ line: 2, text: "Next.", from: 0.2, to: 1.4 }] };
    if (has("cut")) return { whose: "hers", cut: [{ take: "A.1", from: 0, to: 2, heard_take: "", heard_from: 0 }, { take: "B.2", from: 0.5, to: 99, heard_take: "A.1", heard_from: 1 }, { take: "nobody.7", from: 0, to: 1, heard_take: "", heard_from: 0 }], left_out: "", sound_wanted: "", missing: "" };
    if (has("room")) return { room: "A quiet street in snow.", sounds: [{ what: "a card reader beeps", at: 1, seconds: 1 }, { what: "too late", at: 500, seconds: 1 }], break_called_for: "" };
    if (has("prompt")) return { music: true, prompt: "a small band", from: 0, to: 3, why: "" };
    if (has("publish")) return { publish: true, great: "the look", missed: "nothing", why: "it lands", stance: { who_takes_the_hit: "the price", what_for: "absurd", taken_as_fact: false, holds: true, why: "" } };
    throw new Error(`no stand-in for ${Object.keys(P)}`);
  } };
  const job = { id: "s1", run: 1, story: "x", headline: "A headline", state: "ready for the screen", stage: "screen", held: "", pitches: [{ key: "w.1", title: "The Piece", pitch: "p" }],
    attempts: [{ pitch: "w.1", treatment: { who: "w" }, cast: [{ role: "The carrier", player: "plain_one" }, { role: "The homeowner", player: "booster" }], script_2: { seconds: 6, lines: [{ kind: "action", who: "", text: "A porch." }, { kind: "speech", who: "CARRIER", text: "Next." }, { kind: "speech", who: "homeowner", text: "Perfect." }] } }] };
  const jobs = { s1: job };
  const records = { getJob: (id) => jobs[id], saveJob: (j) => { jobs[j.id] = j; }, getRecord: () => ({ post: { headline: "A headline" } }) };
  let missing = ["screen/step_plan"];
  const prompts = { get: (n) => `text of ${n}\n\nThe person. Someone.`, join: (ns) => ns.map((n) => `[${n}]`).join(""), missing: (ns) => ns.filter((n) => missing.includes(n)) };
  const fed = [], put = [];
  const screen = makeScreen({ cfg: { models: { maker: "maker", judge: "judge" } }, store, prompts, model, records, runway, media, bucket: { set: () => true, put: async (k) => { put.push(k); return k; } }, feed: { add: (x) => fed.push(x) } });
  const step = async () => (await screen.advance("s1")).screen;

  // A stage whose texts are not all in place does not run, and says which are missing.
  let s = await step();
  assert.match(s.blocked, /No text yet for: screen\/step_plan/); assert.equal(asked.length, 0); assert.equal(s.stage, "plan");
  missing = [];
  s = await step();
  assert.equal(s.stage, "looks"); assert.deepEqual(s.plan.shots.map((x) => x.id), ["A", "B"], "a shot named twice is taken once");
  assert.deepEqual(s.plan.shots[0].covers, [1, 2, 3], "a line the script does not have is dropped"); assert.equal(s.plan.sequence.length, 2, "an order that names no shot is dropped");
  assert.equal(asked[0].by, "judge"); assert.ok(asked[0].system.includes("[director]") && asked[0].user.includes("9 wide by 16 high"), "the director is handed the sheet of facts");
  s = await step(); assert.equal(s.stage, "look_pick"); assert.equal(Object.keys(s.looks).length, SCREEN.cinematographers.length);
  assert.equal(ran.filter((r) => r.kind === "look").length, 4, "every offer is seen as a still");
  s = await step(); assert.equal(s.stage, "dress"); assert.equal(s.look.by, "documentary"); assert.equal(asked[asked.length - 1].images, 4, "the director is shown the four stills");
  s = await step(); assert.equal(s.stage, "boards"); assert.equal(ran.filter((r) => r.kind === "costume").length, 2); assert.equal(ran.filter((r) => r.kind === "prop").length, 1);
  assert.ok(ran.find((r) => r.kind === "costume").body.referenceImages[0].uri.startsWith("runway://"), "a player is dressed from their plate");
  s = await step(); assert.equal(s.stage, "music");
  assert.equal(ran.filter((r) => r.kind === "board").length, 3, "the frame continuity turned down is made once more, and only that one");
  assert.equal(s.boards.B.tries, 1); assert.equal(s.boards.B.check.holds, true); assert.equal(s.boards.A.tries, 0);
  assert.equal(ran.find((r) => r.kind === "board" && r.label.includes("shot A")).body.referenceImages.length, 4, "the place, both players in costume and the thing");
  s = await step(); assert.equal(s.stage, "voices");
  s = await step(); assert.equal(s.stage, "animatic"); assert.deepEqual(ran.filter((r) => r.kind === "voice").map((r) => r.body.voice.presetId), ["Claudia", "Vincent"], "each line in its player's voice");
  s = await step(); assert.equal(s.stage, "triage"); assert.ok(s.animatic.seconds > 3); assert.ok(s.animatic.shoot.credits > 0);
  assert.ok(screen.fileFor("s1", "animatic.mp4"));
  // Nothing is shot before his triage.
  const before = ran.length; s = await step(); assert.equal(s.stage, "triage"); assert.match(s.blocked, /triage/); assert.equal(ran.length, before);
  assert.throws(() => screen.triage("s1", "maybe"), /Shoot/);
  screen.triage("s1", "shoot");
  s = await step(); assert.equal(s.stage, "check"); assert.equal(ran.filter((r) => r.path === "image_to_video").length, 2);
  const take = ran.find((r) => r.path === "image_to_video"); assert.ok(take.body.promptImage.startsWith("runway://"), "a take begins from its first frame"); assert.ok(take.body.promptText.startsWith("This is one unbroken shot"), "a take is told it is one shot"); assert.ok(take.body.promptText.includes('The carrier says: "Next."'));
  s = await step(); assert.equal(s.stage, "retake", "a shot whose only take does not hold waits for his word"); assert.equal(s.retake.shots[0].shot, "B"); assert.ok(s.retake.credits > 0);
  const waited = ran.length; s = await step(); assert.equal(ran.length, waited); assert.match(s.blocked, /your word/);
  // He can go on with what was shot: nothing more is shot, and the edits come next.
  jobs.s2 = JSON.parse(JSON.stringify({ ...jobs.s1, id: "s2" })); screen.retake("s2", "go_on");
  let s2 = (await screen.advance("s2")).screen; assert.equal(s2.stage, "edits"); assert.equal(ran.length, waited, "going on shoots nothing");
  delete jobs.s2;
  screen.retake("s1", "again"); s = jobs.s1.screen; assert.equal(s.stage, "shoot"); assert.equal(s.reshoot.B, "The mug is gone.");
  s = await step(); assert.equal(s.stage, "check"); assert.equal(ran.filter((r) => r.path === "image_to_video").length, 3); assert.ok(ran[ran.length - 1].body.promptText.includes("The mug is gone."));
  s = await step(); assert.equal(s.stage, "edits"); assert.ok(asked.some((a) => a.audio && a.by === "gemini-3.5-flash"), "a listener is sent the sound");
  s = await step(); assert.equal(s.blocked, ""); assert.equal(s.stage, "cut_pick"); assert.equal(s.edits.witness.parts.length, 2, "a part from a take that does not exist is left out"); assert.equal(s.edits.witness.parts[1].sound_take, "A.1");
  assert.ok(s.edits.witness.parts[1].to <= s.takes.B[1].seconds, "a part cannot run past the end of its take");
  s = await step(); assert.equal(s.stage, "sound"); assert.equal(s.cut.by, "withheld");
  s = await step(); assert.equal(s.stage, "finish"); assert.ok(ran.some((r) => r.path === "text_to_music" && r.body.instrumental === true), "the music the composer asked for is made to the cut");
  assert.ok(ran.some((r) => r.path === "speech_to_speech" && r.body.voice.presetId === "Claudia"), "a heard line is said again in its player's voice");
  assert.equal(ran.filter((r) => r.path === "sound_effect").length, 2, "the room and the one sound that falls inside the cut");
  s = await step(); assert.equal(s.stage, "last_look"); assert.ok(screen.fileFor("s1", "final.mp4")); assert.ok(s.final.seconds > 1);
  s = await step(); assert.equal(s.stage, "publish"); assert.equal(s.last_look.publish, true); assert.equal(fed.length, 0, "the director's yes does not publish");
  const spent = ran.length; s = await step(); assert.equal(ran.length, spent); assert.match(s.blocked, /publish/);
  await screen.publish("s1");
  assert.equal(jobs.s1.state, "published"); assert.deepEqual(put, ["shorts/s1.mp4"]); assert.equal(fed[0].video, "/v/s1.mp4"); assert.equal(fed[0].title, "The Piece");
  assert.ok(ran.every((r) => r.production === "s1" && r.kind && Number.isFinite(r.estimate)), "every call says its production, its kind and what it should cost");
});

test("the model call: a long answer asked for as a stream is gathered whole, with its tokens counted", async () => {
  const { makeModel } = require("../web/model.js");
  const events = [
    { type: "message_start", message: { usage: { input_tokens: 120, cache_read_input_tokens: 0 } } },
    { type: "content_block_delta", delta: { type: "thinking_delta", thinking: "hm" } },
    { type: "content_block_delta", delta: { type: "text_delta", text: '{"note":"a lo' } },
    { type: "content_block_delta", delta: { type: "text_delta", text: 'ng one"}' } },
    { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 40 } },
  ];
  const wire = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
  const sent = [], recorded = [];
  const fetchImpl = async (url, o) => { sent.push(JSON.parse(o.body)); const half = Math.floor(wire.length / 2); return { ok: true, status: 200, headers: { get: () => "text/event-stream" }, body: (async function* () { yield Buffer.from(wire.slice(0, half)); yield Buffer.from(wire.slice(half)); })() }; };
  const model = makeModel({ cfg: { anthropic: "k" }, cost: { allow: () => ({ ok: true }), record: (r) => recorded.push(r) }, fetchImpl });
  const got = await model.ask({ model: "claude-fable-5-2", system: "s", user: "u", schema: { type: "object", properties: { note: { type: "string" } } }, stream: true });
  assert.equal(got.note, "a long one"); assert.equal(sent[0].stream, true);
  assert.equal(recorded[0].usage.input, 120); assert.equal(recorded[0].usage.output, 40);
});

test("Runway: calls sent at the same moment are counted against each other, so together they cannot pass the cap", async () => {
  const { makeRunway } = require("../web/runway.js");
  const { makeStore } = require("../web/store.js");
  const text = (code, body) => ({ status: code, ok: code < 300, text: async () => JSON.stringify(body), headers: { get: () => "application/json" } });
  let sent = 0;
  const fetchImpl = async (url) => {
    await new Promise((r) => setTimeout(r, 5));
    if (url.endsWith("/v1/organization")) return text(200, { creditBalance: 8000 });
    if (url.endsWith("/v1/image_to_video")) { sent++; return text(200, { id: `task-${sent}` }); }
    return text(200, { id: "t", status: "RUNNING" });
  };
  const rw = makeRunway({ cfg: { runway: "k", capCredits: 100 }, store: makeStore(tmp("runwayrace")), fetchImpl, wait: () => new Promise(() => {}) });
  const one = () => rw.run({ label: "a take", path: "image_to_video", body: { model: "kling_4" }, estimate: 40 }).then((r) => r.ok, (e) => String(e.message));
  const got = await Promise.all([one(), one(), one()]);
  assert.equal(got.filter((x) => x === true).length, 2, "two fit under a cap of 100 at 40 each; the third does not");
  assert.match(got.find((x) => x !== true), /cap of 100/); assert.equal(sent, 2);
});
