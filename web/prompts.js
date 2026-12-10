// The texts. Every file in prompts/ is his text, used word for word. A text is used only if its file is there:
// drafts wait in prompts/drafts/, which is never read, and a draft moves up only on his OK.
// As in News Shirt, everything above the first line of three dashes is a note for people and is not sent to a model.
const fs = require("fs");
const path = require("path");

function makePrompts(dir) {
  function get(name) {
    if (!/^[a-z0-9_]+(\/[a-z0-9_]+)?$/.test(name) || name.startsWith("drafts")) return null;
    let text = ""; try { text = fs.readFileSync(path.join(dir, `${name}.md`), "utf8"); } catch (e) { return null; }
    const lines = text.split("\n");
    const cut = lines.findIndex((l) => l.trim() === "---");
    const body = (cut >= 0 ? lines.slice(cut + 1) : lines).join("\n").trim();
    return body || null;
  }
  const missing = (names) => names.filter((n) => !get(n));
  const join = (names) => names.map(get).join("\n\n");
  return { get, missing, join };
}

module.exports = { makePrompts };
