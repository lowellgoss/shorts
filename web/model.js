// The one way a model is asked anything. Every answer is typed: a schema goes with the question and the reply is
// JSON that matches it. A call is refused when its cost could not be counted or the cap is reached.
// Three makers of models can be asked (Anthropic's from the start; OpenAI's and Google's from Dec 11, 2026). Which
// one is told by the model's name. Each has its own way of being asked for a typed answer and of reporting tokens;
// everything after that is the same.
const makerOf = (model) => (/^(gpt-|o\d)/.test(model) ? "openai" : /^gemini-/.test(model) ? "google" : "anthropic");

// An answer that arrives as a stream of events, gathered into the same shape as one that arrives whole.
async function readStream(res, label) {
  const dec = new TextDecoder(); let buf = "", text = "", usage = {}, stop = "";
  const take = (ev) => {
    const line = ev.split("\n").find((l) => l.startsWith("data:")); if (!line) return;
    let d; try { d = JSON.parse(line.slice(5)); } catch (e) { return; }
    if (d.type === "message_start") usage = { ...((d.message || {}).usage || {}) };
    else if (d.type === "content_block_delta" && d.delta && d.delta.type === "text_delta") text += d.delta.text;
    else if (d.type === "message_delta") { if (d.usage) usage = { ...usage, ...d.usage }; if (d.delta && d.delta.stop_reason) stop = d.delta.stop_reason; }
    else if (d.type === "error") throw new Error(`${label}: the model service stopped the answer: ${JSON.stringify(d.error || d).slice(0, 300)}`);
  };
  for await (const chunk of res.body) { buf += dec.decode(chunk, { stream: true }).replace(/\r\n/g, "\n"); let i; while ((i = buf.indexOf("\n\n")) >= 0) { take(buf.slice(0, i)); buf = buf.slice(i + 2); } }
  if (buf.trim()) take(buf);
  return { content: [{ type: "text", text }], stop_reason: stop, usage };
}

function makeModel({ cfg, cost, fetchImpl = fetch }) {
  const WAYS = {
    anthropic: {
      key: () => cfg.anthropic, keyName: "ANTHROPIC_API_KEY",
      // `same` is sent first and marked so the service keeps it a few minutes and charges a fraction to read it again.
      request: ({ model, system, same, user, schema, maxTokens, images }) => ({
        url: "https://api.anthropic.com/v1/messages",
        headers: { "x-api-key": cfg.anthropic, "anthropic-version": "2023-06-01" },
        body: { model, system: same ? [{ type: "text", text: same, cache_control: { type: "ephemeral" } }, { type: "text", text: system }] : system, messages: [{ role: "user", content: images && images.length ? [...images.flatMap((im) => [...(im.label ? [{ type: "text", text: im.label }] : []), { type: "image", source: { type: "base64", media_type: im.mime, data: im.data } }]), { type: "text", text: user }] : user }], max_tokens: maxTokens, output_config: { format: { type: "json_schema", schema } } },
      }),
      read: (d) => ({
        text: (d.content || []).filter((b) => b.type === "text").map((b) => b.text).join(""),
        cut: d.stop_reason === "max_tokens", declined: d.stop_reason === "refusal",
        usage: { input: (d.usage || {}).input_tokens, output: (d.usage || {}).output_tokens, cacheRead: (d.usage || {}).cache_read_input_tokens, cacheWrite: (d.usage || {}).cache_creation_input_tokens },
      }),
    },
    openai: {
      key: () => cfg.openai, keyName: "OPENAI_API_KEY",
      request: ({ model, system, same, user, schema, maxTokens }) => ({
        url: "https://api.openai.com/v1/chat/completions",
        headers: { authorization: `Bearer ${cfg.openai}` },
        body: { model, messages: [{ role: "system", content: [same, system].filter(Boolean).join("\n\n") }, { role: "user", content: user || "Go on." }], max_completion_tokens: maxTokens, response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema } } },
      }),
      read: (d) => {
        const c = (d.choices || [])[0] || {}, u = d.usage || {}, cached = (u.prompt_tokens_details || {}).cached_tokens || 0;
        return { text: (c.message || {}).content || "", cut: c.finish_reason === "length", declined: !!(c.message || {}).refusal || c.finish_reason === "content_filter",
          usage: { input: (u.prompt_tokens || 0) - cached, output: u.completion_tokens || 0, cacheRead: cached, cacheWrite: 0 } };
      },
    },
    google: {
      key: () => cfg.gemini, keyName: "GEMINI_API_KEY",
      request: ({ model, system, same, user, schema, maxTokens, audio, images }) => ({
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        headers: { "x-goog-api-key": cfg.gemini },
        body: { systemInstruction: { parts: [{ text: [same, system].filter(Boolean).join("\n\n") }] }, contents: [{ role: "user", parts: [...(audio ? [{ inlineData: { mimeType: audio.mime, data: audio.data } }] : []), ...(images || []).flatMap((im) => [...(im.label ? [{ text: im.label }] : []), { inlineData: { mimeType: im.mime, data: im.data } }]), { text: user || "Go on." }] }], // The maker's page shows responseFormat.text for this; the service refused its mime type value on Dec 11, 2026,
        // so the older pair of fields is used.
        generationConfig: { maxOutputTokens: maxTokens, responseMimeType: "application/json", responseJsonSchema: schema } },
      }),
      read: (d) => {
        const c = (d.candidates || [])[0] || {}, u = d.usageMetadata || {}, cached = u.cachedContentTokenCount || 0;
        return { text: ((c.content || {}).parts || []).filter((x) => !x.thought).map((x) => x.text || "").join(""), cut: c.finishReason === "MAX_TOKENS", declined: !c.content && !!(c.finishReason || (d.promptFeedback || {}).blockReason),
          usage: { input: (u.promptTokenCount || 0) - cached, output: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0), cacheRead: cached, cacheWrite: 0 } };
      },
    },
  };

  // `same` is material that is identical from one call to the next (a story's record). It comes before the role's
  // own text. The role is given exactly the same words either way.
  // `audio` is a recording to listen to ({ mime, data in base64 }). Only Google's models are sent sound here.
  // `images` are pictures to look at ([{ mime, data in base64, label }]), for the screen's judges. Anthropic's and
  // Google's models are sent them.
  async function ask({ model, system, user, same = "", schema, maxTokens = 2000, label = "call", job = null, timeoutMs = 180000, audio = null, images = null, stream = false }) {
    if (!schema) throw new Error(`${label}: every model answer is typed; no schema was given`);
    const way = WAYS[makerOf(model)];
    if (audio && makerOf(model) !== "google") throw new Error(`${label}: sound can only be sent to one of Google's models here`);
    if (images && images.length && makerOf(model) === "openai") throw new Error(`${label}: pictures are not sent to OpenAI's models here`);
    if (!way.key()) throw new Error(`${way.keyName} is not set`);
    const may = cost.allow(model);
    if (!may.ok) { const e = new Error(may.why); e.refused = true; throw e; }
    const t0 = Date.now();
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let data;
    try {
      const r = way.request({ model, system, same, user, schema, maxTokens, audio, images });
      // A long answer is asked for as a stream (Anthropic's models only): a call that sends nothing back for five
      // minutes is dropped by the connection, and a long plan can take longer than that to write.
      const streamed = stream && makerOf(model) === "anthropic";
      const res = await fetchImpl(r.url, { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", ...r.headers }, body: JSON.stringify(streamed ? { ...r.body, stream: true } : r.body) });
      if (!res.ok) throw new Error(`${label}: the model service answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
      data = streamed && /event-stream/.test(String(res.headers && res.headers.get && res.headers.get("content-type"))) ? await readStream(res, label) : await res.json();
    } finally { clearTimeout(timer); }
    const got = way.read(data);
    cost.record({ label, model, job, ms: Date.now() - t0, usage: got.usage });
    if (got.declined) throw new Error(`${label}: the model declined this request`);
    if (got.cut) throw new Error(`${label}: the answer was cut off; this call needs more room`);
    try { return JSON.parse(got.text); } catch (e) { throw new Error(`${label}: the answer was not the JSON asked for`); }
  }
  return { ask };
}

module.exports = { makeModel, makerOf, readStream };
