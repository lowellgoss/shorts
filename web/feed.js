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
  return { all, page };
}
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

module.exports = { makeFeed, esc };
