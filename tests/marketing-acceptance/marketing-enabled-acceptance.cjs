const assert = require("node:assert/strict");
const base = "http://localhost:43100";

async function request(path, options = {}) {
  return fetch(base + path, {
    ...options,
    signal: AbortSignal.timeout(30000)
  });
}

async function report() {
  const response = await request("/api/admin/marketing/report", {
    headers: { Authorization: "Bearer fixture-admin" }
  });

  assert.equal(response.status, 200);
  return response.json();
}

(async () => {
  const before = await report();

  assert.equal(before.status.enabled, true);

  const payload = {
    requestId: require("node:crypto").randomUUID(),
    name: "Enabled acquisition acceptance",
    platform: "organic",
    source: "instagram",
    medium: "organic_social",
    destination: "/",
    campaign: "enabled_acceptance"
  };

  async function createCampaign() {
    const response = await request(
      "/api/admin/marketing/campaigns",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer fixture-admin",
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      }
    );

    assert.equal(response.status, 201);
    return response.json();
  }

  const campaign = await createCampaign();
  const repeated = await createCampaign();

  assert.equal(campaign.tracking_code, repeated.tracking_code);

  console.log("PASS: campaign creation and duplicate protection");

  const redirect = await request(
    "/go/" + campaign.tracking_code,
    { redirect: "manual" }
  );

  assert.equal(redirect.status, 302);

  const destination = new URL(
    redirect.headers.get("location"),
    base
  );

  assert.equal(destination.origin, base);
  assert.equal(destination.pathname, "/");
  assert.equal(
    destination.searchParams.get("eppt_campaign"),
    campaign.tracking_code
  );

  assert.equal(redirect.headers.get("set-cookie"), null);

  console.log("PASS: valid campaign redirect without tracking cookies");

  let current;

  for (let i = 0; i < 30; i++) {
    current = await report();

    if (
      current.aggregate_campaign_requests ===
      before.aggregate_campaign_requests + 1
    ) break;

    await new Promise(resolve => setTimeout(resolve, 500));
  }

  assert.equal(
    current.aggregate_campaign_requests,
    before.aggregate_campaign_requests + 1
  );

  assert.equal(
    current.observed_sessions,
    before.observed_sessions
  );

  assert.equal(
    current.recorded_touchpoints,
    before.recorded_touchpoints
  );

  console.log("PASS: aggregate request recorded without consent");
  console.log("PASS: no individual session or touchpoint created");
  console.log("PASS: enabled acquisition API acceptance complete");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
