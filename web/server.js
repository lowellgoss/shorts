// Shirt to Short. As of Dec 9, 2026: the service stands up, answers a holding page and a status address, and does
// nothing else. No model is called, nothing is generated and nothing is spent.
//
// Code is the skeleton, the model is the judgment. This file is skeleton only.

const http = require("http");

const STARTED = new Date().toISOString();

// The variables the line will need. The status address says which are set, by name, and never shows a value.
// The five BUCKET_ names are the ones set on the service on Dec 9, 2026, as references to the bucket's own variables.
const VARIABLES = [
  "ANTHROPIC_API_KEY", "RUNWAY_API_KEY", "ELEVENLABS_API_KEY", "RECORDS_KEY",
  "BUCKET_NAME", "BUCKET_ENDPOINT", "BUCKET_REGION", "BUCKET_ACCESS_KEY_ID", "BUCKET_SECRET_ACCESS_KEY",
];

// Railway names the attached volume's mount path itself. Job state will live there. Without it (a laptop, a test)
// the line would be writing to a disk that is wiped on every deploy, so the status address says which it is.
const VOLUME_VARIABLE = "RAILWAY_VOLUME_MOUNT_PATH";

function status(env = process.env) {
  const set = VARIABLES.filter((name) => !!env[name]);
  const missing = VARIABLES.filter((name) => !env[name]);
  return {
    service: "shorts",
    built: "holding page and status only",
    started: STARTED,
    stages_built: 0,
    shorts_made: 0,
    variables: { expected: VARIABLES.length, set: set.length, missing },
    volume: { named_by: VOLUME_VARIABLE, mounted: !!env[VOLUME_VARIABLE] },
  };
}

const HOLDING = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Shorts</title>
<style>
  html, body { height: 100%; margin: 0; }
  body { display: flex; align-items: center; justify-content: center; background: #111; color: #ddd;
         font: 16px/1.5 system-ui, sans-serif; }
</style>
</head>
<body><p>Nothing here yet.</p></body>
</html>`;

function handle(req, res) {
  const path = (req.url || "/").split("?")[0];
  if (path === "/api/status") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    return res.end(JSON.stringify(status(), null, 2));
  }
  if (path === "/robots.txt") {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    return res.end("User-agent: *\nDisallow: /\n");
  }
  if (path === "/") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    return res.end(HOLDING);
  }
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("Not found\n");
}

function start(port = Number(process.env.PORT) || 8080) {
  const server = http.createServer(handle);
  server.listen(port, "0.0.0.0", () => console.log(`shorts: listening on ${port}`));
  return server;
}

if (require.main === module) start();

module.exports = { handle, status, start, VARIABLES, VOLUME_VARIABLE };
