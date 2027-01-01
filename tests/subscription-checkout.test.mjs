import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);

// Execute the actual route/page with explicit dependencies. Never load .env,
// the Stripe SDK, Next's server or a real fetch implementation in these tests.
function loadSource(path, imports, globals = {}) {
  const source = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  });
  const loadedModule = { exports: {} };
  vm.runInNewContext(outputText, {
    module: loadedModule,
    exports: loadedModule.exports,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected import: ${name}`);
      return imports[name];
    },
    Request,
    Response,
    ...globals,
  }, { filename: path });
  return loadedModule.exports;
}

const fakeEnv = {
  STRIPE_SECRET_KEY: "isolated-test-key",
  STRIPE_FULL_APP_PRICE_ID: "price_test_monthly",
  STRIPE_FULL_APP_ANNUAL_PRICE_ID: "price_test_annual",
  STRIPE_VIP_PRICE_ID: "price_test_vip",
  NEXT_PUBLIC_SITE_URL: "https://website.example.test/",
  SB_URL: "https://signup.example.test/",
  WEBSITE_SIGNUP_SECRET: "isolated-signup-secret",
};

const validBody = {
  name: "Example Member",
  email: "member@example.test",
  password: "test-password-only",
  plan: "full_app",
};

function checkoutHarness({ env = {}, signupFails = false, stripeFails = false } = {}) {
  const signupCalls = [];
  const checkoutCalls = [];
  const stripeKeys = [];
  class FakeStripe {
    constructor(key) {
      stripeKeys.push(key);
      this.checkout = {
        sessions: {
          async create(params, opts) {
            if (opts) assert.match(opts.idempotencyKey, /^commercial-member-/);
            checkoutCalls.push(JSON.parse(JSON.stringify(params)));
            if (stripeFails) throw new Error("Isolated Stripe failure");
            return { url: "https://checkout.example.test/session" };
          },
        },
      };
    }
  }
  const route = loadSource("src/app/api/stripe/create-checkout-session/route.ts", {
    stripe: FakeStripe,
  }, {
    process: { env: { ...fakeEnv, ...env } },
    async fetch(url, options) {
      assert.equal(url, "https://signup.example.test/functions/v1/create-user-from-website");
      assert.equal(options.method, "POST");
      signupCalls.push(JSON.parse(options.body));
      return signupFails
        ? Response.json({ error: "Isolated signup failure" }, { status: 409 })
        : Response.json({ user_id: "test-user-id" });
    },
  });
  return {
    signupCalls,
    checkoutCalls,
    stripeKeys,
    submit(body) {
      return route.POST(new Request("https://website.example.test/api/stripe/create-checkout-session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }));
    },
  };
}

for (const [label, fields, price, metadata] of [
  ["omitted interval defaults to monthly", {}, fakeEnv.STRIPE_FULL_APP_PRICE_ID, { user_id: "test-user-id", plan: "full_app" }],
  ["explicit monthly", { billingInterval: "monthly" }, fakeEnv.STRIPE_FULL_APP_PRICE_ID, { user_id: "test-user-id", plan: "full_app" }],
  ["annual", { billingInterval: "annual" }, fakeEnv.STRIPE_FULL_APP_ANNUAL_PRICE_ID, { user_id: "test-user-id", plan: "full_app" }],
]) {
  test(`${label}: trusted price, unchanged metadata and redirect contract`, async () => {
    const h = checkoutHarness();
    const response = await h.submit({ ...validBody, ...fields, priceId: "untrusted-client-price", amount: 1 });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, url: "https://checkout.example.test/session" });
    assert.deepEqual(h.signupCalls, [{ email: validBody.email, password: validBody.password, full_name: validBody.name }]);
    assert.deepEqual(h.stripeKeys, [fakeEnv.STRIPE_SECRET_KEY]);
    assert.deepEqual(h.checkoutCalls, [{
      mode: "subscription",
      line_items: [{ price, quantity: 1 }],
      customer_email: validBody.email,
      client_reference_id: "test-user-id",
      metadata,
      subscription_data: { metadata },
      success_url: "https://website.example.test/checkout/success?session_id={CHECKOUT_SESSION_ID}",
      cancel_url: "https://website.example.test/checkout/cancelled",
      allow_promotion_codes: true,
    }]);
  });
}

for (const interval of ["weekly", "year", "MONTHLY", "", null, 1, {}, []]) {
  test(`invalid interval ${JSON.stringify(interval)} is rejected before signup or Stripe`, async () => {
    const h = checkoutHarness();
    const response = await h.submit({ ...validBody, billingInterval: interval });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /Billing interval/);
    assert.equal(h.signupCalls.length, 0);
    assert.equal(h.checkoutCalls.length, 0);
    assert.equal(h.stripeKeys.length, 0);
  });
}

for (const fields of [{plan:"vip"}, {plan:"vip",billingInterval:"monthly"}]) test("direct VIP checkout disabled " + JSON.stringify(fields), async()=>{
  const h=checkoutHarness();assert.equal((await h.submit({...validBody,...fields})).status,403);
  assert.equal(h.signupCalls.length+h.checkoutCalls.length,0);
});
test("VIP cannot accidentally use the Full App annual price", async () => {
  const h = checkoutHarness();
  const response = await h.submit({ ...validBody, plan: "vip", billingInterval: "annual" });
  assert.equal(response.status, 403);
  assert.equal(h.signupCalls.length, 0);
  assert.equal(h.checkoutCalls.length, 0);
});

test("missing annual configuration fails before signup without falling back", async () => {
  const h = checkoutHarness({ env: { STRIPE_FULL_APP_ANNUAL_PRICE_ID: undefined } });
  const response = await h.submit({ ...validBody, billingInterval: "annual" });
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /not configured/);
  assert.equal(h.signupCalls.length, 0);
  assert.equal(h.checkoutCalls.length, 0);
});

test("missing annual configuration does not disrupt monthly", async () => {
  const h = checkoutHarness({ env: { STRIPE_FULL_APP_ANNUAL_PRICE_ID: undefined } });
  assert.equal((await h.submit(validBody)).status, 200);
  assert.equal((await h.submit({ ...validBody, plan: "vip" })).status, 403);
  assert.deepEqual(h.checkoutCalls.map((call) => call.line_items[0].price), [
    fakeEnv.STRIPE_FULL_APP_PRICE_ID,
  ]);
});

test("signup failure still prevents checkout creation", async () => {
  const h = checkoutHarness({ signupFails: true });
  assert.equal((await h.submit({ ...validBody, billingInterval: "annual" })).status, 409);
  assert.equal(h.checkoutCalls.length, 0);
});

test("Stripe failure retains the existing error response", async () => {
  const h = checkoutHarness({ stripeFails: true });
  const response = await h.submit({ ...validBody, billingInterval: "annual" });
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { success: false, error: "Could not create checkout session." });
});

// Small hook harness for exercising the real homepage's selection and submit
// handlers without a browser, timers, external media or network access.
function homepageHarness() {
  const states = [];
  const requests = [];
  const location = { href: "" };
  let hookIndex = 0;
  const hooks = {
    ...React,
    useState(initial) {
      const index = hookIndex++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
    },
    useRef: () => ({ current: null }),
    useEffect: () => {},
  };
  const Home = loadSource("src/app/Home.tsx", {
    react: hooks,
    "react/jsx-runtime": require("react/jsx-runtime"),
    "next/image": ({ src, alt, width, height, className }) => React.createElement("img", { src, alt, width, height, className }),
    "next/link": "a",
    "./_components/AnalysisPromotion": () => null,
    "./_components/MemberTestimonials": {ClientResults:"client-results"},
    "./_components/PublicHeader": () => null,
    "./_components/PublicFooter": () => null,
    "./_components/OfferComparison": "offer-comparison",
    "./_components/CoachingVideo": { CoachingVideo: "coaching-video" },
    "@/lib/commercialOffers": loadSource("src/lib/commercialOffers.ts", {}),
    "@/lib/eliteBandPricing": loadSource("src/lib/eliteBandPricing.ts", {}),
  }, {
    window: { location },
    async fetch(url, options) {
      assert.equal(url, "/api/stripe/create-checkout-session");
      requests.push(JSON.parse(options.body));
      return Response.json({ url: "https://checkout.example.test/session" });
    },
  }).default;
  return {
    requests,
    location,
    render() { hookIndex = 0; return Home(); },
  };
}

function findAll(node, predicate) {
  const found = [];
  React.Children.forEach(node, (child) => {
    if (!React.isValidElement(child)) return;
    if (predicate(child)) found.push(child);
    found.push(...findAll(child.props.children, predicate));
  });
  return found;
}

function textOf(node) {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  return React.isValidElement(node) ? textOf(node.props.children) : "";
}

test("coach biography and explanation each have their own initially closed video disclosure", () => {
  const [coach] = findAll(homepageHarness().render(), node => node.props.id === "coach-mike");
  const panels = findAll(coach, node => node.type === "details");
  assert.equal(panels.length, 2);
  assert.equal(findAll(coach, node => node.type === "coaching-video").length, 2);
  assert.equal(textOf(findAll(coach, node => node.type === "h2")[0]), "Coach Mike Nicholson");
  for (const [index, label, intro, video, copy] of [
    [0, "Coach Mike's Story", "Discover how over 20 years of coaching experience, a master's degree in sports nutrition and a passion for helping people led Coach Mike to create Elite Pocket PT.", "founder", /20\+ years of coaching experience.*bridge the gap/s],
    [1, "Functional Longevity", "Discover why Coach Mike created a training modality designed to help you look better, move better and stay stronger as you age.", "longevity", /Our flagship training philosophy/],
  ]) {
    const panel = panels[index];
    assert.ok(!panel.props.open);
    const [summary] = findAll(panel, node => node.type === "summary");
    assert.deepEqual(findAll(summary, node => node.props.id === summary.props["aria-labelledby"]).map(textOf), [label]);
    assert.deepEqual(findAll(summary, node => node.props.id === summary.props["aria-describedby"]).map(textOf), [intro]);
    assert.deepEqual(findAll(panel, node => node.type === "coaching-video").map(node => node.props.id), [video]);
    assert.match(textOf(panel), copy);
  }
});

function button(tree, text) {
  const result = findAll(tree, (node) => node.type === "button" && textOf(node) === text);
  assert.equal(result.length, 1, `Expected one ${text} button`);
  return result[0];
}

for (const interval of ["monthly", "annual"]) {
  test(`homepage ${interval}: shared mobile/desktop markup and selected interval survives signup`, async () => {
    const h = homepageHarness();
    let tree = h.render();
    assert.equal(findAll(tree, node => node.props.id === "membership-options").length, 0);
    findAll(tree, node => node.type === "offer-comparison")[0].props.onMembership();
    tree = h.render();
    const selector = findAll(tree, (node) => node.type === "input" && node.props.type === "radio" && node.props.value === interval)[0];
    selector.props.onChange();
    tree = h.render();
    const pricing = findAll(tree, (node) => node.props.id === "membership-options")[0];
    const html = renderToStaticMarkup(pricing);
    const links = findAll(pricing, node => node.type === "a" && node.props["data-app-store"]).map(node => node.props.href);
    assert.deepEqual(links, [
      "https://apps.apple.com/ae/app/elite-pocket-pt/id6761879840",
      "https://play.google.com/store/apps/details?id=com.elitepocketpt.app",
    ]);
    assert.ok(html.indexOf("Apple App Store") < html.indexOf("Google Play"));
    assert.ok(html.indexOf("Google Play") < html.indexOf("Stripe web checkout"));
    assert.match(html, /Apple shows any eligible introductory offer and the recurring price before you confirm your subscription\./);
    assert.doesNotMatch(html, /3DAYFREE|offercodes|Check eligibility|3-day free trial/i);
    assert.match(html, /Monthly/);
    assert.match(html, /Annual/);
    assert.match(html, /\$29 USD\/month/);
    assert.match(html, /\$199 USD\/year/);
    assert.doesNotMatch(html, /\$39/);
    const checked = findAll(pricing, (node) => node.type === "input" && node.props.checked);
    assert.deepEqual(checked.map((node) => node.props.value), [interval]);

    button(tree, "Start web checkout").props.onClick();
    tree = h.render();
    const dialog = findAll(tree, (node) => node.props.role === "dialog")[0];
    assert.ok(textOf(dialog).includes(interval === "annual" ? "Annual subscription — $199 USD/year" : "Monthly subscription — $29 USD/month"));
    const fields = findAll(dialog, (node) => node.type === "input");
    assert.equal(fields.length, 4);
    for (const [index, value] of ["Example Member", "member@example.test", "test-password-only", "test-password-only"].entries()) {
      fields[index].props.onChange({ target: { value } });
    }
    tree = h.render();
    const form = findAll(tree, (node) => node.type === "form")[0];
    await form.props.onSubmit({ preventDefault() {} });
    assert.deepEqual(h.requests, [{ ...validBody, billingInterval: interval }]);
    assert.equal(h.location.href, "https://checkout.example.test/session");
  });
}

test("annual checkout can be cancelled without offering a VIP purchase", () => {
  const h = homepageHarness();
  let tree = h.render();
  findAll(tree, node => node.type === "offer-comparison")[0].props.onMembership();
  tree = h.render();
  findAll(tree, node => node.type === "input" && node.props.value === "annual")[0].props.onChange();
  button(h.render(), "Start web checkout").props.onClick();
  tree = h.render();
  assert.ok(textOf(findAll(tree, node => node.props.role === "dialog")[0]).includes("Annual subscription — $199 USD/year"));
  button(tree, "Cancel").props.onClick();
  assert.equal(findAll(h.render(), node => node.props.role === "dialog").length, 0);
  assert.equal(findAll(h.render(), node => node.type === "button" && /VIP/i.test(textOf(node))).length, 0);
  assert.equal(h.requests.length, 0);
});

const sessionId = "cs_live_isolatedfixture123";
const membershipItem = { quantity: 1, price: { id: fakeEnv.STRIPE_FULL_APP_PRICE_ID } };
const paidMembership = {
  id: sessionId, livemode: true, mode: "subscription", status: "complete",
  payment_status: "paid", subscription: "sub_private", amount_total: 2900,
  metadata: { plan: "full_app", user_id: "private-user" }, client_reference_id: "private-user",
  customer_details: { email: validBody.email, name: validBody.name },
  line_items: { data: [membershipItem], has_more: false },
};

async function renderReturn({ query = { session_id: sessionId }, session = {}, env = {}, fail = false } = {}) {
  const calls = [];
  class FakeStripe {
    constructor(key) {
      this.checkout = { sessions: {
        async retrieve(id, options) {
          calls.push({ key, id, expand: [...options.expand] });
          if (fail) throw new Error("Private Stripe error: " + key + validBody.email);
          return { ...paidMembership, ...session };
        },
      } };
    }
  }
  const page = loadSource("src/app/checkout/success/page.tsx", {
    stripe: FakeStripe,
    "next/link": "a",
    "react/jsx-runtime": require("react/jsx-runtime"),
    "@/lib/commercialOffers": loadSource("src/lib/commercialOffers.ts", {}),
  }, { process: { env: { ...fakeEnv, VERCEL_ENV: "production", ...env } } });
  assert.equal(page.dynamic, "force-dynamic");
  const html = renderToStaticMarkup(await page.default({ searchParams: Promise.resolve(query) }));
  assert.doesNotMatch(html, /member@example\.test|Example Member|private-user|sub_private|isolated-test-key|Private Stripe error|cs_live_|price_test_|has been created|being activated/);
  assert.ok(html.includes('href="https://apps.apple.com/ae/app/elite-pocket-pt/id6761879840"'));
  assert.ok(html.includes('href="https://play.google.com/store/apps/details?id=com.elitepocketpt.app"'));
  assert.doesNotMatch(html, /href="#"/);
  return { heading: html.match(/<h1[^>]*>([^<]+)<\/h1>/)?.[1], calls };
}

test("only a verified paid monthly or annual membership confirms payment, including discounts", async () => {
  for (const price of [fakeEnv.STRIPE_FULL_APP_PRICE_ID, fakeEnv.STRIPE_FULL_APP_ANNUAL_PRICE_ID]) {
    const { heading, calls } = await renderReturn({ session: {
      amount_total: 1500, line_items: { data: [{ quantity: 1, price: { id: price } }], has_more: false },
    } });
    assert.equal(heading, "Payment confirmed");
    assert.deepEqual(calls, [{ key: fakeEnv.STRIPE_SECRET_KEY, id: sessionId, expand: ["line_items"] }]);
  }
});

test("a completed membership awaiting payment stays pending", async () => {
  const { heading } = await renderReturn({ session: { payment_status: "unpaid" } });
  assert.equal(heading, "Payment pending");
});

test("missing, malformed, repeated or test IDs in production never reach Stripe", async () => {
  for (const query of [{}, { paid: "true" }, ...["", "invalid", "cs_live_invalid/path", [sessionId, sessionId], "cs_test_isolatedfixture"].map(session_id => ({ session_id }))]) {
    assert.deepEqual(await renderReturn({ query }), { heading: "Payment unconfirmed", calls: [] });
  }
});

test("unverified, unpaid, unrelated or inconsistent sessions cannot confirm membership", async () => {
  for (const session of [
    { id: "cs_live_otherreceipt" }, { livemode: false }, { status: "open" }, { status: "expired" },
    { payment_status: "no_payment_required" }, { amount_total: 0 }, { subscription: null },
    { mode: "payment" }, { metadata: null }, { metadata: { ...paidMembership.metadata, plan: "vip" } },
    { client_reference_id: "another-user" }, { line_items: undefined }, { line_items: { data: [] } },
    { line_items: { data: [membershipItem], has_more: true } },
    { line_items: { data: [membershipItem, membershipItem] } },
    { line_items: { data: [{ ...membershipItem, quantity: 2 }] } },
    { line_items: { data: [{ quantity: 1, price: { id: fakeEnv.STRIPE_VIP_PRICE_ID } }] } },
    { line_items: { data: [{ quantity: 1, price: { id: "price_other" } }] } },
  ]) {
    assert.equal((await renderReturn({ session })).heading, "Payment unconfirmed", JSON.stringify(session));
  }
});

test("configuration and lookup failures return safe unconfirmed copy", async () => {
  for (const options of [
    { fail: true }, { env: { STRIPE_SECRET_KEY: "" } }, { env: { STRIPE_FULL_APP_PRICE_ID: "" } },
    { env: { STRIPE_VIP_PRICE_ID: fakeEnv.STRIPE_FULL_APP_PRICE_ID } },
  ]) assert.equal((await renderReturn(options)).heading, "Payment unconfirmed");
});

test("leaving checkout makes no claim about the payment outcome", () => {
  const page = loadSource("src/app/checkout/cancelled/page.tsx", {
    "next/link": "a", "react/jsx-runtime": require("react/jsx-runtime"),
  });
  const html = renderToStaticMarkup(page.default());
  assert.match(html, /You left checkout/);
  assert.match(html, /check your email for a receipt/);
  assert.doesNotMatch(html, /no payment|not charged|payment (complete|confirmed|failed)|checkout (cancelled|not completed)/i);
});
