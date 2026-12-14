// The feed: the finished shorts, newest first, one to a screen, scrolled by hand. Nothing is in it until a short
// has been made, looked at and published. It is kept out of search engines for now.
function makeFeed({ store }) {
  const all = () => store.readJson("feed.json", []);
  const page = () => {
    const items = all();
    const body = items.length
      ? items.map((s) => `<section><video src="${esc(s.video)}" ${s.poster ? `poster="${esc(s.poster)}"` : ""} playsinline loop muted controls preload="metadata"></video></section>`).join("\n")
      : `<section class="empty"><p>Nothing here yet.</p></section>`;
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Shorts</title>
<style>
  html, body { height: 100%; margin: 0; background: #111; color: #ddd; font: 16px/1.5 system-ui, sans-serif; }
  main { height: 100%; overflow-y: scroll; scroll-snap-type: y mandatory; }
  section { height: 100%; scroll-snap-align: start; display: flex; align-items: center; justify-content: center; }
  video { height: 100%; max-width: 100%; aspect-ratio: 9 / 16; background: #000; }
</style></head>
<body><main>
${body}
</main>
<script>
  // The short on screen plays; the others wait.
  const seen = new IntersectionObserver((es) => es.forEach((e) => { const v = e.target; if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }), { threshold: 0.6 });
  document.querySelectorAll("video").forEach((v) => seen.observe(v));
</script>
</body></html>`;
  };
  // A finished short, put first. Publishing the same one again replaces it.
  const add = (item) => store.writeJson("feed.json", [item, ...all().filter((x) => x.id !== item.id)]);
  return { all, add, page };
}
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// A file from the volume, sent whole or in the part a player asks for. Phones ask for video in parts.
function serveFile(req, res, file, type, cache = "public, max-age=3600") {
  const fs = require("fs"), size = fs.statSync(file).size, m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ""));
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) { res.writeHead(416, { "content-range": `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { "content-type": type, "content-length": end - start + 1, "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes", "cache-control": cache });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { "content-type": type, "content-length": size, "accept-ranges": "bytes", "cache-control": cache });
  return fs.createReadStream(file).pipe(res);
}

module.exports = { makeFeed, esc, serveFile };
