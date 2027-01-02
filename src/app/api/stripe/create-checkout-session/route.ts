import Stripe from "stripe";

export const runtime = "nodejs";

type CheckoutPlan = "full_app" | "vip";
type BillingInterval = "monthly" | "annual";

type CheckoutRequestBody = {
  name?: unknown;
  email?: unknown;
  password?: unknown;
  plan?: unknown;
  billingInterval?: unknown;
};

type CheckoutEnv = {
  stripeSecretKey: string;
  stripeFullAppPriceId: string;
  stripeFullAppAnnualPriceId?: string;
  siteUrl: string;
  supabaseUrl: string;
  websiteSignupSecret: string;
};

type WebsiteSignupResponse = {
  ok?: unknown;
  user_id?: unknown;
  email?: unknown;
  full_name?: unknown;
  stripe_customer_id?: unknown;
  error?: unknown;
  message?: unknown;
  code?: unknown;
  details?: unknown;
};

function jsonResponse(body: Record<string, unknown>, status: number) {
  return Response.json(body, { status });
}

function getRequiredEnv(): CheckoutEnv | null {
  const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
  const stripeFullAppPriceId = process.env.STRIPE_FULL_APP_PRICE_ID;
  const stripeFullAppAnnualPriceId = process.env.STRIPE_FULL_APP_ANNUAL_PRICE_ID;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const supabaseUrl = process.env.SB_URL;
  const websiteSignupSecret = process.env.WEBSITE_SIGNUP_SECRET;

  if (
    !stripeSecretKey ||
    !stripeFullAppPriceId ||
    !siteUrl ||
    !supabaseUrl ||
    !websiteSignupSecret
  ) {
    return null;
  }

  return {
    stripeSecretKey,
    stripeFullAppPriceId,
    stripeFullAppAnnualPriceId,
    siteUrl: siteUrl.replace(/\/+$/, ""),
    supabaseUrl: supabaseUrl.replace(/\/+$/, ""),
    websiteSignupSecret,
  };
}

function getString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function isCheckoutPlan(value: unknown): value is CheckoutPlan {
  return value === "full_app" || value === "vip";
}

function isBillingInterval(value: unknown): value is BillingInterval {
  return value === "monthly" || value === "annual";
}

function getSupabaseError(payload: WebsiteSignupResponse | null) {
  const error = getString(payload?.error).trim();
  const message = getString(payload?.message).trim();

  return error || message || "Could not create account.";
}

function getSupabaseErrorDetails(payload: WebsiteSignupResponse | null) {
  if (!payload) {
    return undefined;
  }

  const details: Record<string, unknown> = {};

  if (typeof payload.code === "string" && payload.code) {
    details.code = payload.code;
  }

  if (typeof payload.details === "string" && payload.details) {
    details.details = payload.details;
  }

  return Object.keys(details).length > 0 ? details : undefined;
}

async function readSupabaseResponse(response: Response) {
  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    try {
      return (await response.json()) as WebsiteSignupResponse;
    } catch {
      return null;
    }
  }

  try {
    const text = await response.text();
    return text ? ({ error: text } satisfies WebsiteSignupResponse) : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const env = getRequiredEnv();

  if (!env) {
    return jsonResponse(
      { success: false, error: "Checkout service is not configured." },
      500,
    );
  }

  let body: CheckoutRequestBody;

  try {
    body = (await request.json()) as CheckoutRequestBody;
  } catch {
    return jsonResponse({ success: false, error: "Invalid JSON body." }, 400);
  }

  const name = getString(body.name).trim();
  const email = getString(body.email).trim().toLowerCase();
  const password = getString(body.password);
  const plan = body.plan;

  if (!name) {
    return jsonResponse({ success: false, error: "Name is required." }, 400);
  }

  if (!email) {
    return jsonResponse({ success: false, error: "Email is required." }, 400);
  }

  if (!password || password.length < 8) {
    return jsonResponse(
      { success: false, error: "Password must be at least 8 characters." },
      400,
    );
  }

  if (!isCheckoutPlan(plan)) {
    return jsonResponse({ success: false, error: "Plan must be full_app or vip." }, 400);
  }

  // Only an omitted interval defaults to monthly; invalid values never fall back.
  const billingInterval = body.billingInterval === undefined ? "monthly" : body.billingInterval;

  if (!isBillingInterval(billingInterval)) {
    return jsonResponse(
      { success: false, error: "Billing interval must be monthly or annual." },
      400,
    );
  }

  if (plan === "vip") {
    return jsonResponse({ success: false, error: "VIP Coaching requires an approved invitation." }, 403);
  }
  const priceId = billingInterval === "annual"
      ? env.stripeFullAppAnnualPriceId
      : env.stripeFullAppPriceId;

  if (!priceId || priceId === process.env.STRIPE_VIP_PRICE_ID || priceId === "price_1TWYIrLuPG1NFWdshQCzSGbQ") {
    return jsonResponse(
      { success: false, error: "Selected subscription is not configured." },
      500,
    );
  }

  try {
    const commercial = process.env.COMMERCIAL_MODE === "sandbox" ? await import("@/lib/commercial/stripe") : null;
    if (commercial && (!commercial.enabled("vip") || env.stripeSecretKey !== process.env.COMMERCIAL_STRIPE_KEY)) {
      return jsonResponse({ success: false, error: "Isolated checkout is not configured." }, 503);
    }
    const signupResponse = await fetch(
      `${env.supabaseUrl}/functions/v1/create-user-from-website`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-website-signup-secret": env.websiteSignupSecret,
        },
        body: JSON.stringify({
          email,
          password,
          full_name: name,
        }),
      },
    );

    const signupPayload = await readSupabaseResponse(signupResponse);

    if (!signupResponse.ok) {
      const details = getSupabaseErrorDetails(signupPayload);

      return jsonResponse(
        {
          success: false,
          error: getSupabaseError(signupPayload),
          ...(details ? { details } : {}),
        },
        signupResponse.status,
      );
    }

    const userId = getString(signupPayload?.user_id);

    if (!userId) {
      return jsonResponse(
        { success: false, error: "Account creation returned an invalid response." },
        502,
      );
    }

    // Only isolated commercial acceptance uses the cross-checkout lock.
    const hold = await commercial?.memberProtection(email, userId, priceId, env.stripeSecretKey);
    const stripe = new Stripe(env.stripeSecretKey);
    const metadata: Stripe.MetadataParam = {
      user_id: userId,
      plan,
    };

    const params: Stripe.Checkout.SessionCreateParams = {
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      customer_email: email,
      client_reference_id: userId,
      metadata,
      subscription_data: {
        metadata,
      },
      success_url: `${env.siteUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.siteUrl}/checkout/cancelled`,
      allow_promotion_codes: true,
      ...(hold ? { expires_at: Math.floor(Date.parse(hold.expires_at)/1000) } : {}),
    };
    const session = hold
      ? await stripe.checkout.sessions.create(params, { idempotencyKey: "commercial-member-" + hold.attempt })
      : await stripe.checkout.sessions.create(params);

    if (!session.url) {
      return jsonResponse(
        { success: false, error: "Could not create checkout session." },
        502,
      );
    }

    if (session.livemode && session.id.startsWith("cs_live_")) {
      try {
        const { recordMeasurement } = await import("@/lib/marketing/metaConversions");
        await recordMeasurement(request, "checkout", session.id, { member: userId, price: priceId });
      } catch { console.error("measurement_membership_unavailable"); }
      if (process.env.WEBSITE_BEHAVIOUR_ENABLED === "true") {
        try {
          const { observeReceipt } = await import("@/lib/marketing/behaviourServer");
          observeReceipt(request, "membership", session.id, userId);
        } catch { /* Optional observation only. */ }
      }
    }
    return jsonResponse({ success: true, url: session.url }, 200);
  } catch {
    return jsonResponse(
      { success: false, error: "Could not create checkout session." },
      500,
    );
  }
}
