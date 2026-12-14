// Shirt to Short. The framework (Dec 10, 2026): the service reads News Shirt's story records, keeps state on the
// volume, counts what it spends against a cap, and can take a story through the page one stage at a time. Admin
// shows it by stage. The feed shows finished shorts. The screen is not built, and no text is in place yet, so
// today nothing can be spent and no short can be made.
//
// Code is the skeleton, the model is the judgment. Everything in web/ is skeleton.

const http = require("http");
const path = require("path");
const { config, VARIABLES, OTHER_VARIABLES, VOLUME_VARIABLE } = require("./config.js");
const { makeStore } = require("./store.js");
const { makeCost } = require("./cost.js");
const { makePrompts } = require("./prompts.js");
const { makeModel } = require("./model.js");
const { makeRecords } = require("./records.js");
const { makePage } = require("./page.js");
const { makeSettings } = require("./settings.js");
const { makeBucket } = require("./bucket.js");
const { makeRunway } = require("./runway.js");
const { makeBench } = require("./bench.js");
const { makeFeed } = require("./feed.js");
const { makeAdmin } = require("./admin.js");
const { makeProductions } = require("./productions.js");
const { makeScreen } = require("./screen.js");
const { makeMedia } = require("./media.js");
const { serveFile } = require("./feed.js");

const STARTED = new Date().toISOString();

function makeApp(env = process.env, { fetchImpl = fetch } = {}) {
  const cfg = config(env);
  const store = makeStore(cfg.dataDir);
  const prices = require("./prices.json");
  const cost = makeCost({ store, prices, capUsd: cfg.capUsd });
  const prompts = makePrompts(cfg.promptsDir);
  const model = makeModel({ cfg, cost, fetchImpl });
  const records = makeRecords({ cfg, store, fetchImpl });
  const settings = makeSettings({ store, seed: () => prompts.get("settings_options") || "" });
  const page = makePage({ cfg, prompts, model, records, settings });
  const bucket = makeBucket({ cfg });
  const feed = makeFeed({ store });
  const runway = makeRunway({ cfg, store, fetchImpl });
  const bench = makeBench({ runway, model, store });
  const media = makeMedia();
  const screen = makeScreen({ cfg, store, prompts, model, records, runway, media, bucket, feed });
  const admin = makeAdmin({ cfg, records, page, prompts, cost, bucket, feed, settings, runway, bench, screen, productions: makeProductions({ records, runway, bench, prompts, store }) });
  let cutter = null; media.available().then((ok) => { cutter = ok; });

  // Counts only. No value, no path, no story's words.
  function status() {
    const set = VARIABLES.filter((n) => !!env[n]), missing = VARIABLES.filter((n) => !env[n]);
    const jobs = records.jobs(), texts = page.allTexts(), absent = prompts.missing(texts);
    const by = {}; for (const j of jobs) { const k = j.state === "open" ? j.stage : j.state; by[k] = (by[k] || 0) + 1; }
    return {
      service: "shorts",
      built: "the page and the screen, stage by stage; Admin; the feed. Nothing runs by itself.",
      started: STARTED,
      page_stages_built: Object.keys(page.STAGES).length,
      screen_stages_built: Object.keys(screen.STAGES).length,
      screen: { texts: { expected: screen.allTexts().length, in_place: screen.allTexts().length - prompts.missing(screen.allTexts()).length }, cutter_answers: cutter, by_stage: jobs.filter((j) => j.screen).reduce((a, j) => { a[j.screen.stage] = (a[j.screen.stage] || 0) + 1; return a; }, {}) },
      shorts_made: feed.all().length,
      variables: { expected: VARIABLES.length, set: set.length, missing, others_set: OTHER_VARIABLES.filter((n) => !!env[n]) },
      volume: { named_by: VOLUME_VARIABLE, mounted: !!env[VOLUME_VARIABLE] },
      texts: { expected: texts.length, in_place: texts.length - absent.length },
      stories: { opened: jobs.length, held: jobs.filter((j) => j.held).length, by_stage: by },
      settings: settings.status(),
      spend: cost.summary(),
      runway: runway.status(),
    };
  }

  async function handle(req, res) {
    const p = (req.url || "/").split("?")[0];
    try {
      if (p === "/api/status") { res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); return res.end(JSON.stringify(status(), null, 2)); }
      if (p === "/robots.txt") { res.writeHead(200, { "content-type": "text/plain; charset=utf-8" }); return res.end("User-agent: *\nDisallow: /\n"); }
      if (p === "/") { res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }); return res.end(feed.page()); }
      // A published short and its poster, from the volume.
      const v = /^\/v\/([a-z0-9-]+)\.(mp4|jpg)$/.exec(p);
      if (v) { const j = records.getJob(v[1]), f = j && j.state === "published" ? screen.fileFor(v[1], v[2] === "mp4" ? "final.mp4" : "poster.jpg") : null; if (!f) { res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }); return res.end("Not found\n"); } return serveFile(req, res, f, v[2] === "mp4" ? "video/mp4" : "image/jpeg"); }
      if (p === "/admin" || p.startsWith("/admin/")) return await admin.handle(req, res, p);
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }); res.end("Not found\n");
    } catch (e) {
      console.error(`${req.method} ${p}: ${e.stack || e}`);
      if (!res.headersSent) res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end("Something went wrong.\n");
    }
  }
  return { cfg, store, cost, prompts, model, records, settings, page, bucket, feed, runway, screen, media, admin, status, handle };
}

function start() {
  const app = makeApp();
  const server = http.createServer(app.handle);
  server.listen(app.cfg.port, "0.0.0.0", () => console.log(`shorts: listening on ${app.cfg.port}`));
  // A deploy swap sends SIGTERM to the old deployment. Finish what is in flight and leave with code 0, so the host
  // does not call the swap a crash (News Shirt met this on Nov 22, 2026). Idle connections are dropped at once and
  // the rest after three seconds: the host waits only its draining time before it kills the process, and a kill
  // counts as a crash. This needs the service to start as `node web/server.js` (npm does not pass the signal on)
  // and RAILWAY_DEPLOYMENT_DRAINING_SECONDS set above five.
  for (const sig of ["SIGTERM", "SIGINT"]) {
    process.on(sig, () => {
      console.log(`${sig}: closing`);
      server.close(() => process.exit(0));
      if (server.closeIdleConnections) server.closeIdleConnections();
      setTimeout(() => { if (server.closeAllConnections) server.closeAllConnections(); }, 3000).unref();
      setTimeout(() => process.exit(0), 5000).unref();
    });
  }
  return server;
}

if (require.main === module) start();

module.exports = { makeApp, start, VARIABLES, VOLUME_VARIABLE };
