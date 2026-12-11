// The one way a model is asked anything. Every answer is typed: a schema goes with the question and the reply is
// JSON that matches it. A call is refused when its cost could not be counted or the cap is reached.
function makeModel({ cfg, cost, fetchImpl = fetch }) {
  // `same` is material that is identical from one call to the next (a story's record). It is sent first, marked so the
  // service keeps it for a few minutes and charges a fraction to read it again. It comes before the role's own text
  // because only what comes before the first difference can be re-read. The role is given exactly the same words.
  async function ask({ model, system, user, same = "", schema, maxTokens = 2000, label = "call", job = null, timeoutMs = 180000 }) {
    if (!schema) throw new Error(`${label}: every model answer is typed; no schema was given`);
    if (!cfg.anthropic) throw new Error("ANTHROPIC_API_KEY is not set");
    const may = cost.allow(model);
    if (!may.ok) { const e = new Error(may.why); e.refused = true; throw e; }
    const t0 = Date.now();
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let data;
    try {
      const res = await fetchImpl("https://api.anthropic.com/v1/messages", {
        method: "POST", signal: ctl.signal,
        headers: { "content-type": "application/json", "x-api-key": cfg.anthropic, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model, system: same ? [{ type: "text", text: same, cache_control: { type: "ephemeral" } }, { type: "text", text: system }] : system, messages: [{ role: "user", content: user }], max_tokens: maxTokens, output_config: { format: { type: "json_schema", schema } } }),
      });
      if (!res.ok) throw new Error(`${label}: the model service answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
      data = await res.json();
    } finally { clearTimeout(timer); }
    const u = data.usage || {};
    cost.record({ label, model, job, ms: Date.now() - t0, usage: { input: u.input_tokens, output: u.output_tokens, cacheRead: u.cache_read_input_tokens, cacheWrite: u.cache_creation_input_tokens } });
    if (data.stop_reason === "refusal") throw new Error(`${label}: the model declined this request`);
    if (data.stop_reason === "max_tokens") throw new Error(`${label}: the answer was cut off; this call needs more room`);
    const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    try { return JSON.parse(text); } catch (e) { throw new Error(`${label}: the answer was not the JSON asked for`); }
  }
  return { ask };
}

module.exports = { makeModel };
