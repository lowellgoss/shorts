// The bench's ear (a one-off, Dec 14, 2026). The build session cannot hear, so a model that takes sound is asked
// to describe each sample of Runway's named voices: what accent, who it sounds like, and whether it is a
// put-on character voice. What it says is kept beside the sample. Which voices are put forward for which player
// is a list the session sets from those descriptions; he picks by ear.
const fs = require("fs");

const HEARD = "runway/heard.json", PICKS = "runway/voice_picks.json";
const LISTENER = "gemini-3.5-flash";
const FORM = {
  type: "object", additionalProperties: false, required: ["sounds_like", "apparent_age", "accent", "american", "character_voice", "quality"],
  properties: {
    sounds_like: { type: "string", enum: ["a woman", "a man", "unclear"] },
    apparent_age: { type: "string" },
    accent: { type: "string" },
    american: { type: "boolean" },
    character_voice: { type: "boolean" },
    quality: { type: "string" },
  },
};
const ASK = "You are listening to a short recording of one voice reading a line. Describe only what you hear. Say whether it sounds like a woman or a man, the apparent age in a few words, the accent as exactly as you can place it, and whether it is a general American accent. Say whether it is a character voice: a put-on, cartoon, creature or heavily exaggerated voice, as opposed to an ordinary person speaking. Then give the quality of the voice in one plain sentence: pitch, pace, texture, warmth.";

function makeBench({ runway, model, store }) {
  const heard = () => store.readJson(HEARD, {});
  const samples = () => runway.entries().filter((e) => /^voice sample: /.test(e.label || "") && (e.files || []).some((f) => f.name));
  let working = false;
  async function listen() {
    if (working) return { started: false, why: "Already listening." };
    working = true;
    (async () => {
      try {
        for (const e of samples()) {
          const name = e.label.replace(/^voice sample: /, "");
          if (heard()[name] && !heard()[name].error) continue;
          let got;
          try {
            const f = runway.file(e.id, e.files[0].name);
            got = await model.ask({ model: LISTENER, system: ASK, user: "Describe this voice.", audio: { mime: "audio/mp3", data: fs.readFileSync(f).toString("base64") }, schema: FORM, maxTokens: 2000, label: `bench:listen:${name}`, job: "bench" });
          } catch (err) { got = { error: String(err.message || err).slice(0, 300) }; }
          store.writeJson(HEARD, { ...heard(), [name]: { ...got, id: e.id, file: e.files[0].name } });
        }
      } finally { working = false; }
    })();
    return { started: true, samples: samples().length };
  }
  const picks = () => store.readJson(PICKS, null);
  function setPicks(p) {
    if (!p || typeof p !== "object" || !Array.isArray(p.players)) throw new Error("The picks must be sent as { players: [{ player, described, voices: [names] }], set_aside: [{ name, why }] }.");
    return store.writeJson(PICKS, { ...p, at: new Date().toISOString() });
  }
  return { listen, heard, picks, setPicks, samples, working: () => working };
}

module.exports = { makeBench };
