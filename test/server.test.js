const test = require("node:test");
const assert = require("node:assert");
const http = require("http");
const { handle, status, VARIABLES } = require("../web/server.js");

function get(server, path) {
  return new Promise((resolve, reject) => {
    const { port } = server.address();
    http.get({ host: "127.0.0.1", port, path }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ code: res.statusCode, type: res.headers["content-type"], body }));
    }).on("error", reject);
  });
}

test("the service answers and shows no values", async () => {
  const server = http.createServer(handle);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const home = await get(server, "/");
    assert.strictEqual(home.code, 200);
    assert.match(home.body, /noindex/);

    const st = await get(server, "/api/status");
    assert.strictEqual(st.code, 200);
    const json = JSON.parse(st.body);
    assert.strictEqual(json.service, "shorts");
    assert.strictEqual(json.variables.expected, VARIABLES.length);

    const robots = await get(server, "/robots.txt");
    assert.match(robots.body, /Disallow: \//);

    assert.strictEqual((await get(server, "/nope")).code, 404);
  } finally {
    server.close();
  }
});

test("status names what is missing and never a value", () => {
  const s = status({ ANTHROPIC_API_KEY: "secret-value", RUNWAY_API_KEY: "another" });
  assert.strictEqual(s.variables.set, 2);
  assert.deepStrictEqual(s.variables.missing, [
    "ELEVENLABS_API_KEY", "RECORDS_KEY",
    "BUCKET_NAME", "BUCKET_ENDPOINT", "BUCKET_REGION", "BUCKET_ACCESS_KEY_ID", "BUCKET_SECRET_ACCESS_KEY",
  ]);
  assert.ok(!JSON.stringify(s).includes("secret-value"));
  assert.strictEqual(s.volume.mounted, false);

  const full = Object.fromEntries(VARIABLES.map((n) => [n, "x"]));
  const t = status({ ...full, RAILWAY_VOLUME_MOUNT_PATH: "/somewhere" });
  assert.strictEqual(t.variables.set, VARIABLES.length);
  assert.deepStrictEqual(t.variables.missing, []);
  assert.strictEqual(t.volume.mounted, true);
  assert.ok(!JSON.stringify(t).includes("/somewhere"));
});
