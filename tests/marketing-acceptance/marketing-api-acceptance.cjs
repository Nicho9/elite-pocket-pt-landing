const assert = require("node:assert/strict");
const base = "http://localhost:43100";

async function request(path, token, options = {}) {
  return fetch(base + path, {
    ...options,
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...options.headers
    },
    signal: AbortSignal.timeout(60000)
  });
}

(async () => {
  for (const path of [
    "/api/admin/marketing/report",
    "/api/admin/marketing/campaigns"
  ]) {
    for (const [token, expected] of [
      [null, 401],
      ["invalid", 401],
      ["fixture-member", 403]
    ]) {
      const response = await request(path, token);
      assert.equal(response.status, expected, path);
      await response.text();
    }
  }

  console.log("PASS: unauthorised marketing API access rejected");

  const response = await request(
    "/api/admin/marketing/report",
    "fixture-admin"
  );

  assert.equal(response.status, 200);

  const report = await response.json();

  assert.equal(report.schema_version, 1);
  assert.equal(report.status.enabled, false);
  assert.equal(report.aggregate_campaign_requests, 0);
  assert.equal(report.commercial.schema_version, 1);
  assert.equal(
    report.operational_health.commercial_sync_status,
    "disabled"
  );

  console.log("PASS: real reporting API connected to acceptance database");
  console.log("PASS: commercial and operational reporting available");

  const campaigns = await request(
    "/api/admin/marketing/campaigns",
    "fixture-admin"
  );

  assert.equal(campaigns.status, 200);
  assert.ok(Array.isArray((await campaigns.json()).campaigns));

  console.log("PASS: authorised campaign history available");

  const invalid = await request("/go/invalid-code");
  assert.equal(invalid.status, 404);

  console.log("PASS: invalid campaign redirect rejected");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
