// The settings (Lowell, Dec 11, 2026), built the way News Shirt built its brief (its web/brief.js, Dec 8 and 10): one
// set of choices that sits above the roles' texts. Two parts here: Audience (who the piece is for, which is what the
// joke may assume) and Tone (how the joke is told). Each part has a library of named options, each a text of his,
// and one is chosen, or Off.
//
// A part that is Off adds nothing: every message to every model is then exactly what it is with no settings at all,
// and a test holds that. A chosen option adds its text, under a heading, after the text a role already reads. No
// role's own text is changed.
//
// The library starts from prompts/settings_options.md when that file is there ("## Audience" opens a part,
// "### Dry" an option, the paragraph under it is its text). An option is copied from the file only when the library
// has none of that name; after that it is his to edit in Admin, and nothing rewrites it. Every change of words raises
// the option's version.
//
// A story carries its settings: they are written onto the story when it is pitched, words and all, and hold through
// its whole page, so a later change to the library or the picks does not reach a story already under way.
const SETTINGS = { parts: ["audience", "tone"], max: 4000, nameMax: 40 };
const HEADS = { audience: "Who this piece is for", tone: "The tone of this piece" };
const TITLES = { audience: "Audience", tone: "Tone" };
// Which parts a role is handed. A role not named here is handed none. The cold reader is the audience, so it is told
// who it is and not how the joke is meant to be told.
const BOTH = ["audience", "tone"];
const HANDED = { insister: BOTH, witness: BOTH, format_thief: BOTH, connector: BOTH, head_writer: BOTH, director: BOTH, cold_reader: ["audience"] };

const clean = (s) => String(s ?? "").replace(/\r/g, "").trim().slice(0, SETTINGS.max);
const nameOf = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, SETTINGS.nameMax);
const idOf = (name) => nameOf(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function parseOptions(md) {
  const out = Object.fromEntries(SETTINGS.parts.map((k) => [k, []]));
  let part = "", cur = null;
  for (const line of String(md || "").replace(/\r/g, "").split("\n")) {
    const h2 = /^## (.+)$/.exec(line), h3 = /^### (.+)$/.exec(line);
    if (h2) { part = SETTINGS.parts.find((k) => TITLES[k].toLowerCase() === h2[1].trim().toLowerCase()) || ""; cur = null; continue; }
    if (h3) { cur = part ? { name: nameOf(h3[1]), text: "" } : null; if (cur) out[part].push(cur); continue; }
    if (cur && line.trim()) cur.text = cur.text ? `${cur.text}\n\n${line.trim()}` : line.trim();
  }
  for (const k of SETTINGS.parts) out[k] = out[k].filter((o) => o.name && o.text);
  return out;
}

// What a stamp (the settings a story carries) adds to a role's text. Nothing, when nothing it is handed is on.
function textFor(stamp, role) {
  const parts = (HANDED[role] || []).filter((k) => stamp && stamp[k] && stamp[k].text).map((k) => `${HEADS[k]}\n\n${stamp[k].text}`);
  return parts.length ? `\n\n---\n\nThe settings for this piece. They sit on top of everything above and change none of it.\n\n${parts.join("\n\n")}` : "";
}
const labelOf = (stamp) => SETTINGS.parts.map((k) => `${TITLES[k]}: ${stamp && stamp[k] ? stamp[k].name : "Off"}`).join(", ");

function makeSettings({ store, seed = () => "" }) {
  const LIB = "settings/options.json", PICKS = "settings/picks.json";
  function library() {
    const saved = store.readJson(LIB, {}) || {}, lib = {}, start = parseOptions(seed());
    let added = false;
    for (const k of SETTINGS.parts) {
      lib[k] = Array.isArray(saved[k]) ? saved[k] : [];
      for (const o of start[k]) if (!lib[k].some((x) => x.id === idOf(o.name))) { lib[k].push({ id: idOf(o.name), name: o.name, text: clean(o.text), rev: 1, at: new Date().toISOString(), retired: false }); added = true; }
    }
    if (added) store.writeJson(LIB, lib);
    return lib;
  }
  const options = (k) => (library()[k] || []).filter((o) => !o.retired);
  const find = (k, id) => (id ? options(k).find((o) => o.id === id) || null : null);
  // Add an option, or change the name or the words of one. Changed words are a new version.
  function saveOption(k, { id = "", name = "", text = "" } = {}) {
    if (!SETTINGS.parts.includes(k)) throw new Error("No such part of the settings.");
    const lib = library(), nm = nameOf(name), tx = clean(text);
    if (!nm || !tx) throw new Error("An option needs a name and its words.");
    const cur = id ? lib[k].find((o) => o.id === id) : null;
    if (id && !cur) throw new Error("No such option.");
    if (lib[k].some((o) => o !== cur && !o.retired && o.name.toLowerCase() === nm.toLowerCase())) throw new Error("Another option has that name.");
    if (cur) { if (cur.text !== tx) { cur.rev += 1; cur.at = new Date().toISOString(); } cur.name = nm; cur.text = tx; cur.retired = false; store.writeJson(LIB, lib); return cur; }
    let nid = idOf(nm) || "option", n = 2; while (lib[k].some((o) => o.id === nid)) nid = `${idOf(nm) || "option"}-${n++}`;
    const o = { id: nid, name: nm, text: tx, rev: 1, at: new Date().toISOString(), retired: false };
    lib[k].push(o); store.writeJson(LIB, lib); return o;
  }
  // An option taken off the list. It is kept, since stories made under it still show its name. The one in use stays.
  function retire(k, id) {
    const lib = library(), cur = (lib[k] || []).find((o) => o.id === id);
    if (!cur) throw new Error("No such option.");
    if (picks()[k] === id) throw new Error("That option is the one in use. Choose another, or Off, first.");
    cur.retired = true; store.writeJson(LIB, lib); return cur;
  }
  // What is chosen: an option's id for each part, or "" for Off.
  function picks() { const o = store.readJson(PICKS, {}) || {}; return Object.fromEntries(SETTINGS.parts.map((k) => [k, typeof o[k] === "string" && find(k, o[k]) ? o[k] : ""])); }
  function set(next) { const cur = picks(); for (const k of SETTINGS.parts) if (next && typeof next[k] === "string") cur[k] = find(k, next[k]) ? next[k] : ""; store.writeJson(PICKS, { ...cur, at: new Date().toISOString() }); return cur; }
  // The stamp for a set of picks: for each part that is on, the option's id, name, version and words. Null when all are Off.
  function stamp(p = picks()) {
    const o = {};
    for (const k of SETTINGS.parts) { const got = find(k, (p || {})[k]); if (got) o[k] = { id: got.id, name: got.name, rev: got.rev, text: got.text }; }
    return Object.keys(o).length ? o : null;
  }
  const get = () => { const p = picks(); return Object.fromEntries(SETTINGS.parts.map((k) => [k, { pick: p[k], options: options(k) }])); };
  // Names and counts only, for the status address.
  const status = () => { const p = picks(); return Object.fromEntries(SETTINGS.parts.map((k) => { const o = find(k, p[k]); return [k, { pick: o ? o.name : "Off", version: o ? o.rev : 0, options: options(k).length }]; })); };
  return { get, set, picks, options, find, saveOption, retire, stamp, status };
}

module.exports = { makeSettings, parseOptions, textFor, labelOf, idOf, SETTINGS, HEADS, TITLES, HANDED };
