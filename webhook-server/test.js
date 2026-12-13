"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const tmpFile = path.join(os.tmpdir(), `rover_leads_test_${Date.now()}.jsonl`);
process.env.LEADS_FILE = tmpFile;
process.env.ADMIN_TOKEN = "test-secret-token-123";

const { createServer } = require("./server");

async function main() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Health check
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    const hJson = await health.json();
    assert.equal(hJson.ok, true);
    assert.equal(hJson.leads_in_memory, 0);

    // 2. CORS preflight
    const preflight = await fetch(`${base}/lead`, { method: "OPTIONS" });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "*");

    // 3. Reject invalid email
    const bad = await fetch(`${base}/lead`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test", email: "not-an-email" })
    });
    assert.equal(bad.status, 400);

    // 4. Accept valid lead with extra battery
    const ok = await fetch(`${base}/lead`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        res_id: "ROVER-TEST123",
        name: "Alex Golfer",
        email: "alex@example.com",
        phone: "415-555-0199",
        bag: "clicgear",
        extra_battery: true,
        utm_campaign: "meta_v1_fairway"
      })
    });
    assert.equal(ok.status, 201);
    const okJson = await ok.json();
    assert.equal(okJson.ok, true);
    assert.equal(okJson.res_id, "ROVER-TEST123");
    assert.equal(okJson.est_price_usd, 1698);

    // 5. Auth check on /leads
    const unauth = await fetch(`${base}/leads`);
    assert.equal(unauth.status, 401);

    const authJson = await fetch(`${base}/leads`, {
      headers: { Authorization: "Bearer test-secret-token-123" }
    });
    assert.equal(authJson.status, 200);
    const leadsBody = await authJson.json();
    assert.equal(leadsBody.count, 1);
    assert.equal(leadsBody.leads[0].email, "alex@example.com");

    // 6. Authenticated CSV export
    const csvRes = await fetch(`${base}/leads.csv?token=test-secret-token-123`);
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes("ROVER-TEST123,Alex Golfer,alex@example.com"));
    assert.ok(csvText.includes(",Yes,1698,meta_v1_fairway,New"));

    console.log("ALL 6/6 ROVER WEBHOOK SERVER TESTS PASSED");
  } finally {
    server.close();
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
