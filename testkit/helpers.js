const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { makeApp } = require("../web/server.js");
const { makePage } = require("../web/page.js");

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `shorts-${name}-`));

// Every text the page can ask for, written as a stand-in, so a test can run the whole page.
function standInTexts(dir, except = []) {
  const page = makePage({ cfg: { models: {} }, prompts: { get: () => "x", missing: () => [], join: () => "" }, model: {}, records: {} });
  for (const n of page.allTexts()) {
    if (except.includes(n)) continue;
    const f = path.join(dir, `${n}.md`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, `A note for people.\n\n---\n\nStand-in text for ${n}.`);
  }
}

const json = (code, body) => ({ ok: code >= 200 && code < 300, status: code, json: async () => body, text: async () => JSON.stringify(body) });

// A stand-in for the model service: it answers in the form asked for. rulings is what the head writer says, in order.
function fakeModel({ rulings = ["shoot"], calls = [], fail = null } = {}) {
  let r = 0;
  return async (url, opts) => {
    const body = JSON.parse(opts.body), props = Object.keys(body.output_config.format.schema.properties), user = body.messages[0].content;
    const parts = Array.isArray(body.system) ? body.system : [{ text: body.system }];
    const same = parts.filter((x) => x.cache_control).map((x) => x.text).join(""), system = parts.filter((x) => !x.cache_control).map((x) => x.text).join("");
    if (fail && fail(body, calls)) { calls.push({ model: body.model, system, same, user, props, failed: true }); return json(500, { error: "down" }); }
    calls.push({ model: body.model, system, same, user, props });
    const keys = [...(same + user).matchAll(/"key": "([a-z_]+\.\d)"/g)].map((m) => m[1]);
    let a;
    if (props.includes("pitches")) a = { pitches: [{ title: "One", pitch: "First." }, { title: "Two", pitch: "Second." }, { title: "Three", pitch: "Third." }, { title: "Four", pitch: "Over the count." }] };
    else if (props.includes("order")) a = { order: [{ key: keys[0], reaction: { amused: "a smile", also: ["surprised"] }, why: "a" }, { key: keys[3], why: "b" }, { key: "nobody.9", why: "not a pitch" }, { key: keys[0], why: "twice" }] };
    else if (props.includes("key")) a = { key: keys[0], why: "I wish it were mine." };
    else if (props.includes("beats")) a = { who: "w", where: "x", wrong: "y", turn: "t", end: "e", beats: ["one", "two"] };
    else if (props.includes("cast")) a = { cast: [{ role: "the clerk", player: "literalist", to_lane: true, why: "" }, { role: "the customer", player: "plain_one", to_lane: false, why: "" }], nobody_fits: false, why: "", hit: { lands_on: "the price", on_a_position: true, why: "" } };
    else if (props.includes("lines")) a = { place: "A shop, the door behind the customer.", opening: "The clerk stands behind the counter, facing the door.", lines: [{ kind: "action", who: "", text: "A counter." }, { kind: "speech", who: "the clerk", text: "Next." }], seconds: 20 };
    else if (props.includes("understood")) a = { understood: "u", placed: "p", lost: "", joke: "j" };
    else if (props.includes("ruling")) { const rule = rulings[Math.min(r++, rulings.length - 1)]; a = { ruling: rule.ruling || rule, reaction: { amused: "a flicker", also: [] }, why: "because", stance: { who_takes_the_hit: "the price", what_for: "being absurd", taken_as_fact: false, holds: rule.holds !== false, why: "" } }; }
    else a = { note: "A note." };
    return json(200, { content: [{ type: "text", text: JSON.stringify(a) }], stop_reason: "end_turn", usage: { input_tokens: 1000, output_tokens: 100 } });
  };
}

const record = (run, story, state, revision = 1) => ({ format: 2, revision, identity: { run, story_id: story, type: "theme" }, post: { headline: `Story ${story}` }, reading: { hit: "the price" }, takes: [], kept_shirts: [{ key: "k1", title: "A shirt", line: { text: "A line." }, standing: { state } }] });

// A stand-in for News Shirt. rows is what it lists; broken names stories it fails to hand over.
function fakeNewsShirt({ rows, broken = [], seen = [] }) {
  return async (url, opts) => {
    seen.push({ url, key: (opts.headers || {})["x-records-key"] });
    if ((opts.headers || {})["x-records-key"] !== "the-key") return json(401, { error: "no" });
    const m = /\/api\/records\/(\d+)\/([a-z0-9-]+)\.json$/.exec(url);
    if (m) { const row = rows.find((x) => String(x.run) === m[1] && x.story === m[2]); return !row || broken.includes(m[2]) ? json(500, { error: "x" }) : json(200, record(row.run, row.story, row.state, row.revision)); }
    return json(200, { records: rows.map(({ run, story, updated, revision }) => ({ run, story, updated, revision })) });
  };
}

function app(env = {}, fetchImpl) {
  const data = tmp("data"), prompts = tmp("prompts");
  const a = makeApp({ DATA_DIR: data, PROMPTS_DIR: prompts, ANTHROPIC_API_KEY: "k", MODEL_PITCH: "claude-opus-5-5", RECORDS_KEY: "the-key", SPEND_CAP_USD: "5", ...env }, { fetchImpl });
  return { ...a, dirs: { data, prompts } };
}

async function serve(a, fn) {
  const server = http.createServer(a.handle);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  const call = (path, { method = "GET", body = "", headers = {} } = {}) => new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path, method, headers: body ? { "content-type": "application/x-www-form-urlencoded", "content-length": Buffer.byteLength(body), ...headers } : headers }, (res) => {
      let b = ""; res.on("data", (c) => (b += c)); res.on("end", () => resolve({ code: res.statusCode, headers: res.headers, body: b }));
    });
    req.on("error", reject); req.end(body);
  });
  try { return await fn(call); } finally { server.close(); }
}

module.exports = { tmp, standInTexts, fakeModel, fakeNewsShirt, record, app, serve, json };
