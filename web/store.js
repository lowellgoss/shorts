// State on the disk: plain JSON files under one folder (the volume on Railway). A file is written whole to a
// temporary name and then renamed, so a restart in the middle of a write leaves the old file, not half of a new one.
const fs = require("fs");
const path = require("path");

function makeStore(dir) {
  const at = (rel) => path.join(dir, rel);
  const readJson = (rel, fallback = null) => { try { return JSON.parse(fs.readFileSync(at(rel), "utf8")); } catch (e) { return fallback; } };
  function writeJson(rel, value) {
    const f = at(rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const tmp = `${f}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
    fs.renameSync(tmp, f);
    return value;
  }
  function append(rel, value) {
    const f = at(rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.appendFileSync(f, JSON.stringify(value) + "\n");
  }
  function lines(rel) {
    let text = ""; try { text = fs.readFileSync(at(rel), "utf8"); } catch (e) { return []; }
    const out = [];
    for (const line of text.split("\n")) { if (!line.trim()) continue; try { out.push(JSON.parse(line)); } catch (e) { /* a torn last line is skipped */ } }
    return out;
  }
  function list(rel) { try { return fs.readdirSync(at(rel)).filter((x) => !x.endsWith(".tmp")).sort(); } catch (e) { return []; } }
  return { dir, readJson, writeJson, append, lines, list };
}

module.exports = { makeStore };
