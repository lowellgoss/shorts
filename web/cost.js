// What the line has spent on models, and the cap. Code counts; nothing here judges anything.
// Every model call is written to a ledger with its tokens and its dollars at the prices in prices.json.
// Before a call the ledger is added up: at or over the cap, the call is refused. A call already under way can
// carry the total past the cap by its own cost, and no further.
function makeCost({ store, prices, capUsd }) {
  const priceOf = (model) => (prices.models || {})[model] || null;
  function dollars(model, u) {
    const p = priceOf(model); if (!p) return null;
    return ((u.input || 0) * p.in + (u.output || 0) * p.out + (u.cacheRead || 0) * p.cacheRead + (u.cacheWrite || 0) * p.cacheWrite) / 1e6;
  }
  const entries = () => store.lines("ledger.jsonl");
  const spent = () => entries().reduce((a, e) => a + (e.usd || 0), 0);
  function allow(model) {
    if (!priceOf(model)) return { ok: false, why: `No price is set for ${model}, so its cost could not be counted.` };
    if (!(capUsd > 0)) return { ok: false, why: "No spending cap is set (SPEND_CAP_USD), so nothing may be spent." };
    const s = spent();
    if (s >= capUsd) return { ok: false, why: `The cap of $${capUsd.toFixed(2)} is reached ($${s.toFixed(2)} spent).` };
    return { ok: true, why: "" };
  }
  function record({ label, model, usage, job = null, ms = 0 }) {
    const usd = dollars(model, usage) || 0;
    store.append("ledger.jsonl", { at: new Date().toISOString(), label, model, job, ms, in: usage.input || 0, out: usage.output || 0, cacheRead: usage.cacheRead || 0, cacheWrite: usage.cacheWrite || 0, usd });
    return usd;
  }
  function byJob(id) { const mine = entries().filter((e) => e.job === id); return { calls: mine.length, usd: mine.reduce((a, e) => a + (e.usd || 0), 0) }; }
  const summary = () => { const e = entries(); return { cap_usd: capUsd, spent_usd: Number(spent().toFixed(4)), calls: e.length }; };
  return { allow, record, spent, dollars, byJob, summary, entries };
}

module.exports = { makeCost };
