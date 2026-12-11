// Reading News Shirt. It writes one record for each story that has a post (format 2) and serves them with a key.
// This reads what changed, keeps a copy of each record on the disk, and opens a job for each story that may be
// made into a short: one whose shirt came through News Shirt's whole process, human triage included, and is
// published. One short a story.
// Whether a shirt is published is read from the standing News Shirt's own code wrote. Nothing here reads meaning.
function makeRecords({ cfg, store, fetchImpl = fetch }) {
  const head = () => ({ "x-records-key": cfg.recordsKey });
  async function getJson(url) {
    const res = await fetchImpl(url, { headers: head() });
    if (!res.ok) throw new Error(`News Shirt answered ${res.status} for ${url.replace(cfg.newsShirt, "")}`);
    return res.json();
  }
  const list = (since = "") => getJson(`${cfg.newsShirt}/api/records${since ? `?since=${encodeURIComponent(since)}` : ""}`).then((d) => d.records || []);
  const fetchOne = (run, story) => getJson(`${cfg.newsShirt}/api/records/${run}/${story}.json`);

  // The shirts of a record that are on sale now.
  const published = (record) => ((record && record.kept_shirts) || []).filter((s) => s && s.standing && s.standing.state === "published");
  const eligible = (record) => published(record).length > 0;

  const idOf = (run, story) => `${run}-${story}`;
  const recordFile = (run, story) => `records/${run}/${story}.json`;
  const jobFile = (id) => `jobs/${id}.json`;
  const getRecord = (run, story) => store.readJson(recordFile(run, story));
  const getJob = (id) => store.readJson(jobFile(id));
  const saveJob = (job) => store.writeJson(jobFile(job.id), job);
  const jobs = () => store.list("jobs").filter((f) => f.endsWith(".json")).map((f) => store.readJson(`jobs/${f}`)).filter(Boolean);

  // Read everything that changed since the last full reading. If any record could not be read, the place is not
  // moved on, so the next reading asks for all of them again: nothing is skipped quietly.
  async function sync() {
    if (!cfg.recordsKey) throw new Error("RECORDS_KEY is not set");
    const state = store.readJson("records/state.json", { since: "" });
    const listed = await list(state.since);
    const out = { since: state.since, listed: listed.length, read: 0, failed: [], opened: 0, held: 0, released: 0 };
    let latest = state.since;
    for (const row of listed) {
      let rec;
      try { rec = await fetchOne(row.run, row.story); } catch (e) { out.failed.push({ run: row.run, story: row.story, why: String(e.message || e) }); continue; }
      store.writeJson(recordFile(row.run, row.story), rec);
      out.read++;
      if (row.updated && row.updated > latest) latest = row.updated;
      const id = idOf(row.run, row.story), had = getJob(id), ok = eligible(rec);
      if (!had && ok) {
        saveJob({ id, run: row.run, story: row.story, type: (rec.identity || {}).type || "", headline: (rec.post || {}).headline || "", opened: new Date().toISOString(), record_revision: rec.revision, stage: "pitch", state: "open", held: "", blocked: "", pitches: [], wishes: [], order: [], attempts: [], log: [] });
        out.opened++;
      } else if (had) {
        const held = ok ? "" : "Its shirt is no longer published.";
        if (held && !had.held) out.held++;
        if (!held && had.held) out.released++;
        if (had.held !== held || had.record_revision !== rec.revision) saveJob({ ...had, held, record_revision: rec.revision });
      }
    }
    if (!out.failed.length) store.writeJson("records/state.json", { since: latest, read_at: new Date().toISOString() });
    store.writeJson("records/last_sync.json", { at: new Date().toISOString(), ...out });
    return out;
  }

  const counts = () => { const j = jobs(); return { records: store.list("records").filter((x) => /^\d+$/.test(x)).reduce((a, run) => a + store.list(`records/${run}`).length, 0), jobs: j.length, held: j.filter((x) => x.held).length, last_sync: store.readJson("records/last_sync.json") }; };
  // What each player has played, kept so the casting director can see it. A part is written down when the head writer
  // rules to shoot, which is as near as the page gets to the audience having seen it; when publishing is built it
  // should move there. Whether a part was to the player's lane is the casting director's own word, kept as given.
  const HISTORY = "company/history.json";
  function playedParts(job, cast) {
    const h = store.readJson(HISTORY, {});
    for (const c of cast || []) (h[c.player] = h[c.player] || []).push({ at: new Date().toISOString(), story: job.id, headline: job.headline, role: c.role, to_lane: !!c.to_lane });
    store.writeJson(HISTORY, h);
  }
  function recentParts(n) {
    const h = store.readJson(HISTORY, {}), out = {};
    for (const [player, parts] of Object.entries(h)) out[player] = { parts_played: parts.length, to_lane: parts.filter((x) => x.to_lane).length, against_lane: parts.filter((x) => !x.to_lane).length, latest: parts.slice(-n).reverse().map(({ at, headline, role, to_lane }) => ({ at, piece: headline, role, to_lane })) };
    return Object.keys(out).length ? out : "Nobody has played anything yet.";
  }
  // Every record kept on the disk, whole, oldest run first. For reading them all at once from Admin.
  const all = () => store.list("records").filter((x) => /^\d+$/.test(x)).sort((a, b) => Number(a) - Number(b))
    .flatMap((run) => store.list(`records/${run}`).filter((f) => f.endsWith(".json")).sort().map((f) => store.readJson(`records/${run}/${f}`)).filter(Boolean));
  // Results of a test, kept apart from the stories.
  const saveTest = (name, value) => store.writeJson(`tests/${name}.json`, value);
  const tests = (prefix) => store.list("tests").filter((f) => f.startsWith(prefix) && f.endsWith(".json")).sort().map((f) => store.readJson(`tests/${f}`)).filter(Boolean);
  return { list, fetchOne, published, eligible, sync, getRecord, getJob, saveJob, jobs, counts, idOf, all, playedParts, recentParts, saveTest, tests };
}

module.exports = { makeRecords };
