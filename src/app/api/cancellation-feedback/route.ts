import {
  serviceClient,
  readObject,
  json,
} from "@/lib/newsletterDelivery/service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body;

  try {
    body = await readObject(request, 16384);
  } catch {
    return json({ status: "invalid_request" }, 400);
  }

  const { action, token, answers } = body;

  if (
    (action !== "validate" && action !== "submit") ||
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/.test(token)
  ) {
    return json({ status: "invalid" }, 400);
  }

  if (
    action === "submit" &&
    (!answers ||
      typeof answers !== "object" ||
      Array.isArray(answers))
  ) {
    return json({ status: "invalid_answers" }, 400);
  }

  try {
    const { data, error } = await serviceClient().rpc(
      "customer_cancellation_survey_v1",
      {
        p_action: action,
        p_token: token,
        p_answers: action === "submit" ? answers : {},
      }
    );

    if (error || !data) {
      return json({ status: "unavailable" }, 503);
    }

    return json(data);
  } catch {
    return json({ status: "unavailable" }, 503);
  }
}
