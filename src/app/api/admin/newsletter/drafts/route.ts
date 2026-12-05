import { createClient } from "@supabase/supabase-js";

import { requireNewsletterAdmin } from "../auth";
import { errorResponse, jsonResponse } from "../responses";
import { normalizeNewsletterBodyHtml } from "../../../../../lib/newsletterHtml";

type DraftRequestBody = {
  draftId?: unknown;
  subject?: unknown;
  previewText?: unknown;
  campaignType?: unknown;
  targetAudience?: unknown;
  body?: unknown;
};

type ComposerAudience =
  | "all_newsletter_contacts"
  | "lead_only"
  | "active_members"
  | "unclear_app_users";
const canonicalAudiences: ComposerAudience[] = [
  "all_newsletter_contacts",
  "lead_only",
  "active_members",
  "unclear_app_users",
];

function readSafeErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "object" && error && "message" in error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === "string" && message.trim() ? message.trim() : "Unknown error";
  }

  return "Unknown error";
}

function isCanonicalAudience(value: string): value is ComposerAudience {
  return canonicalAudiences.includes(value as ComposerAudience);
}

async function requireAdmin(request: Request) {
  return requireNewsletterAdmin(request, {
    routeName: "newsletter-drafts",
    serviceConfigError: "Newsletter draft service is not configured.",
  });
}

export async function GET(request: Request) {
  const admin = await requireAdmin(request);

  if ("error" in admin) {
    return admin.error;
  }

  const draftId = new URL(request.url).searchParams.get("id")?.trim() || "";
  const adminSupabase = createClient(admin.supabaseUrl, admin.serviceRoleKey);

  if (draftId) {
    const { data, error } = await adminSupabase
      .from("marketing_email_draft")
      .select("id,created_date,updated_date,created_by,subject,preview_text,body,target_audience,campaign_type,status,sent_count,scheduled_date")
      .eq("id", draftId)
      .maybeSingle();

    if (error) {
      console.error("Newsletter draft detail error:", error);
      return errorResponse("Could not load newsletter draft.", 500);
    }

    if (!data) {
      return errorResponse("Newsletter draft not found.", 404);
    }

    return jsonResponse({ success: true, draft: data }, 200);
  }

  const drafts = [];
  // Keyset pagination is stable under new draft creation and cannot silently stop at the API cap.
  let beforeId: string | null = null;
  for (;;) {
    const query = adminSupabase.from("marketing_email_draft")
      .select("id,created_date,updated_date,created_by,subject,preview_text,body,target_audience,campaign_type,status,sent_count,scheduled_date")
      .order("id", { ascending: true }).limit(500);
    if (new URL(request.url).searchParams.get("scope") !== "history") query.eq("status", "draft");
    if (beforeId) query.gt("id", beforeId);
    const { data, error } = await query;
    if (error || !data) return errorResponse("Could not load the complete newsletter draft list.", 503);
    drafts.push(...data);
    if (data.length < 500) break;
    const next = data[data.length - 1].id;
    if (next === beforeId) return errorResponse("Draft pagination did not advance.", 503);
    beforeId = next;
  }
  drafts.sort((a, b) => String(b.created_date).localeCompare(String(a.created_date)) || a.id.localeCompare(b.id));
  return jsonResponse({ success: true, drafts }, 200);
}

export async function POST(request: Request) {
  const admin = await requireAdmin(request);

  if ("error" in admin) {
    return admin.error;
  }

  let payload: DraftRequestBody;

  try {
    payload = await request.json();
  } catch {
    return errorResponse("Invalid JSON body.", 400);
  }

  const draftId = typeof payload.draftId === "string" ? payload.draftId : "";
  // Older deployed editors omit draftId and retain server-assigned identities.
  // Once supplied, an invalid identity must never fall back to a fresh insert.
  if ("draftId" in payload && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(draftId)) {
    return errorResponse("A permanent UUID draftId is required for safe creation retries.", 428);
  }
  const subject = typeof payload.subject === "string" ? payload.subject.trim() : "";
  const previewText = typeof payload.previewText === "string" ? payload.previewText.trim() : "";
  const body = typeof payload.body === "string" ? normalizeNewsletterBodyHtml(payload.body) : "";
  const campaignType =
    typeof payload.campaignType === "string" ? payload.campaignType.trim() : "";
  const targetAudience =
    typeof payload.targetAudience === "string" ? payload.targetAudience.trim() : "";

  if (!subject || !body || !campaignType || !targetAudience) {
    return errorResponse("Subject, body, campaignType and targetAudience are required.", 400);
  }

  if (!isCanonicalAudience(targetAudience)) {
    return errorResponse(
      "targetAudience must be all_newsletter_contacts, lead_only, active_members, or unclear_app_users.",
      400,
    );
  }

  const adminSupabase = createClient(admin.supabaseUrl, admin.serviceRoleKey);
  const { data, error } = await adminSupabase
    .from("marketing_email_draft")
    .insert({
      ...(draftId ? { id: draftId } : {}),
      created_by: admin.adminUserId,
      subject,
      preview_text: previewText,
      body,
      campaign_type: campaignType,
      target_audience: [targetAudience],
      status: "draft",
      sent_count: 0,
    })
    .select("id,created_date,updated_date,created_by,subject,preview_text,body,target_audience,campaign_type,status,sent_count,scheduled_date")
    .single();

  if (draftId && error?.code === "23505") {
    // A repeated primary key is a retry, never an upsert. Do not mutate an
    // existing draft, including one edited or queued since the first request.
    const { data: existing, error: readError } = await adminSupabase.from("marketing_email_draft")
      .select("id,created_date,updated_date,created_by,subject,preview_text,body,target_audience,campaign_type,status,sent_count,scheduled_date")
      .eq("id", draftId).eq("created_by", admin.adminUserId).maybeSingle();
    if (readError) return errorResponse("Could not confirm the draft. Retry with the same draft identity.", 503);
    if (existing?.status === "draft" && existing.subject === subject && existing.preview_text === previewText &&
        existing.body === body && existing.campaign_type === campaignType &&
        JSON.stringify(existing.target_audience) === JSON.stringify([targetAudience])) {
      return jsonResponse({ success: true, draft: existing }, 200);
    }
    return errorResponse("This draft identity already exists with different content or is locked. Review the latest server copy before saving.", 409);
  }
  if (error) {
    const safeMessage = readSafeErrorMessage(error);
    console.error("Newsletter draft create error:", {
      campaignType,
      targetAudience,
      error,
    });
    return errorResponse(`Could not save newsletter draft: ${safeMessage}`, 500);
  }

  return jsonResponse({ success: true, draft: data }, 201);
}
