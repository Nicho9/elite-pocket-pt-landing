"use client";
import SavedAudienceDetails from "@/app/admin/newsletter/_components/SavedAudienceDetails";
import { isNewsletterAudience, type NewsletterAudience } from "@/lib/newsletterAudience";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useRef } from "react";
import { useNewsletterDraft } from "../../_components/useNewsletterDraft";
import { useNewsletterEditor } from "../../_components/useNewsletterEditor";
import DeliveryProgress from "../../_components/DeliveryProgress";
import NewsletterRecovery from "../../_components/NewsletterRecovery";
import { createBrowserSupabaseClient } from "../../../../../lib/supabaseClient";
import {
  normalizeNewsletterBodyHtml,
} from "../../../../../lib/newsletterHtml";

type CampaignType = "newsletter" | "launch" | "promotion" | "update";
type Audience = NewsletterAudience;

type RecipientCounts = {
  allNewsletterContactsCount: number;
  leadOnlyCount: number;
  activeMembersCount: number;
  unclearAppUsersCount: number;
};

type NewsletterDraft = {
  id: string;
  created_date: string | null;
  updated_date: string | null;
  subject: string | null;
  preview_text: string | null;
  body: string | null;
  target_audience: string[] | null;
  campaign_type: string | null;
  status: string | null;
};

type DraftDetailResponse =
  | {
      success: true;
      draft: NewsletterDraft;
    }
  | {
      success: false;
      error: string;
    };

type NewsletterSummaryResponse =
  | {
      success: true;
      summary: RecipientCounts;
    }
  | {
      success: false;
      error: string;
    };

type QueueCampaignResponse =
  | {
      success: true;
      queuedCount: number;
    }
  | {
      success: false;
      error: string;
    };

type RecipientPreviewRow = {
  email: string;
  name: string;
  newsletterName: string;
  appFullName: string;
  audienceSegment: string;
  newsletterSources: unknown;
  hasAppAccount: boolean | null;
  subscriptionStatus: string | null;
  subscriptionTier: string | null;
  onboardingCompleted: boolean | null;
};

type RecipientPreviewResponse =
  | {
      success: true;
      targetAudience: Audience;
      total: number;
      audienceDigest: string;
      segmentBreakdown: Record<string, number>;
      recipients: RecipientPreviewRow[];
    }
  | {
      success: false;
      error: string;
    };

const campaignTypeOptions: CampaignType[] = ["newsletter", "launch", "promotion", "update"];
const audienceOptions: Array<[Audience, string]> = [
  ["all_newsletter_contacts", "All newsletter contacts"],
  ["lead_only", "Lead only"],
  ["active_members", "Active members"],
  ["unclear_app_users", "Unclear app users"],
];
const fontSizeOptions = [
  ["Small", "font-size:14px;line-height:1.6;"],
  ["Normal", "font-size:16px;line-height:1.7;"],
  ["Large", "font-size:20px;line-height:1.55;font-weight:700;"],
  ["Feature / Hero", "font-size:26px;line-height:1.25;font-weight:800;"],
] as const;

function titleCase(value: string) {
  return value
    .split("_")
    .map((part) => (part ? `${part[0].toUpperCase()}${part.slice(1)}` : part))
    .join(" ");
}

function isCanonicalTargetAudience(value: string[] | null): value is [Audience] {
  return (
    Array.isArray(value) &&
    value.length === 1 &&
    isNewsletterAudience(value[0])
  );
}

function getRecipientEstimate(counts: RecipientCounts | null, audience: Audience) {
  if (audience.startsWith("segment:") || !counts) {
    return null;
  }

  if (audience === "lead_only") {
    return counts.leadOnlyCount;
  }

  if (audience === "active_members") {
    return counts.activeMembersCount;
  }

  if (audience === "unclear_app_users") {
    return counts.unclearAppUsersCount;
  }

  return counts.allNewsletterContactsCount;
}

function formatAudienceLabel(value: Audience) {
  return value.startsWith("segment:") ? "Saved audience filters · review recipients before approval" : audienceOptions.find(([option]) => option === value)?.[1] || titleCase(value);
}

function formatDateTime(value: string | null) {
  if (!value) {
    return "Not set";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatCount(value: number | null | undefined) {
  return typeof value === "number" ? value.toLocaleString() : "0";
}

function formatBoolean(value: boolean | null | undefined) {
  if (value === true) {
    return "Yes";
  }

  if (value === false) {
    return "No";
  }

  return "Unknown";
}

function formatNewsletterSources(value: unknown) {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string").join(", ") || "Not set";
  }

  if (typeof value === "string") {
    return value || "Not set";
  }

  return "Not set";
}

const previewMaxAge = 15 * 60 * 1000;
const recipientKey = (rows: RecipientPreviewRow[]) => JSON.stringify(
  [...new Set(rows.map(row => row.email.trim().toLowerCase()))].sort(),
);

function getStatusBanner(value: string) {
  if (value === "queued") {
    return {
      className: "border-blue-100 bg-blue-50 text-blue-700",
      message: "This campaign is queued. Editing and queueing are locked, but test emails can still be sent.",
    };
  }

  if (value === "sent") {
    return {
      className: "border-emerald-100 bg-emerald-50 text-emerald-700",
      message: "This campaign has been sent. Editing and queueing are locked, but test emails can still be sent.",
    };
  }

  return null;
}

export default function NewsletterDraftDetailPage() {
  const params = useParams<{ id: string }>();
  return <NewsletterDraftEditor key={params.id} draftId={params.id} />;
}

function NewsletterDraftEditor({ draftId }: { draftId: string }) {
  const router = useRouter();
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const recovery = useNewsletterDraft(draftId);
  const {open: openRecovery} = recovery;
  const {subject, previewText, campaignType, audience, body, testEmail} = recovery.fields;
  const setSubject = (v: string) => recovery.setField("subject", v);
  const setPreviewText = (v: string) => recovery.setField("previewText", v);
  const setCampaignType = (v: CampaignType) => recovery.setField("campaignType", v);
  const setAudience = (v: Audience) => recovery.setField("audience", v);
  const setTestEmail = (v: string) => recovery.setField("testEmail", v);
  const [deliveryStatus, setStatus] = useState("draft");
  const status = deliveryStatus !== "draft" ? deliveryStatus : recovery.state?.record.server?.status || "draft";
  const [createdDate, setCreatedDate] = useState<string | null>(null);
  const updatedDate = recovery.state?.record.server?.updated_date || null;
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState("");
  const [saveErrorMessage, setSaveErrorMessage] = useState("");
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testSuccessMessage, setTestSuccessMessage] = useState("");
  const [testErrorMessage, setTestErrorMessage] = useState("");
  const [isQueueing, setIsQueueing] = useState(false);
  const [scheduledAt, setScheduledAt] = useState("");
  const sendRequestKey = useRef<string>("");
  const testRequestKey = useRef<string>("");
  const [queueSuccessMessage, setQueueSuccessMessage] = useState("");
  const [queueErrorMessage, setQueueErrorMessage] = useState("");
  const hasLegacyAudience = Boolean(recovery.state?.record.server && !isCanonicalTargetAudience(recovery.state.record.server.target_audience));
  const [recipientCounts, setRecipientCounts] = useState<RecipientCounts | null>(null);
  const [isLoadingEstimate, setIsLoadingEstimate] = useState(false);
  const [estimateErrorMessage, setEstimateErrorMessage] = useState("");
  const [recipientPreview, setRecipientPreview] = useState<RecipientPreviewRow[]>([]);
  const [recipientSegmentBreakdown, setRecipientSegmentBreakdown] = useState<Record<string, number>>({});
  const [isLoadingRecipientPreview, setIsLoadingRecipientPreview] = useState(false);
  const [recipientPreviewErrorMessage, setRecipientPreviewErrorMessage] = useState("");
  const [recipientSearchTerm, setRecipientSearchTerm] = useState("");
  const [previewReview, setPreviewReview] = useState<{ audience: string; recipients: string; audienceDigest: string; total: number; loadedAt: number } | null>(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const savedAudience = recovery.state?.record.server?.target_audience?.join(",") || "";


  useEffect(() => {
    let isMounted = true;

    async function loadDraft() {
      setIsLoading(true);
      setErrorMessage("");

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();

      if (sessionError) {
        if (isMounted) {
          setErrorMessage(sessionError.message);
          setIsLoading(false);
        }
        return;
      }

      const session = sessionData.session;

      if (!session) {
        router.replace("/login");
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("User")
        .select("role")
        .eq("id", session.user.id)
        .single();

      if (profileError) {
        if (isMounted) {
          setErrorMessage(profileError.message);
          setIsLoading(false);
        }
        return;
      }

      if (profile?.role !== "admin") {
        router.replace("/account");
        return;
      }

      if (!isMounted) return;
      const editor = openRecovery(session.user.id);

      if (isMounted) {
        setIsLoadingEstimate(true);
        setEstimateErrorMessage("");
      }

      fetch("/api/admin/newsletter/summary", {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      })
        .then(async (response) => {
          const payload = (await response.json()) as NewsletterSummaryResponse;

          if (!isMounted) {
            return;
          }

          if (!response.ok || !payload.success) {
            setRecipientCounts(null);
            setEstimateErrorMessage(payload.success ? "Could not load recipient estimate." : payload.error);
          } else {
            setRecipientCounts(payload.summary);
          }
        })
        .catch((error: unknown) => {
          if (isMounted) {
            setRecipientCounts(null);
            setEstimateErrorMessage(error instanceof Error ? error.message : "Could not load recipient estimate.");
          }
        })
        .finally(() => {
          if (isMounted) {
            setIsLoadingEstimate(false);
          }
        });

      try {
        const response = await fetch(`/api/admin/newsletter/drafts?id=${encodeURIComponent(draftId)}`, {
          cache: "no-store",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        });
        const payload = (await response.json()) as DraftDetailResponse;

        if (!isMounted) {
          return;
        }

        if (!response.ok || !payload.success) {
          setErrorMessage(payload.success ? "Could not load newsletter draft." : payload.error);
          return;
        }

        editor.receiveServer(payload.draft);
        setStatus(payload.draft.status || "draft");
        setCreatedDate(payload.draft.created_date);


      } catch (error) {
        if (isMounted) {
          setErrorMessage(error instanceof Error ? error.message : "Could not load newsletter draft.");
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadDraft();

    return () => {
      isMounted = false;
    };
  }, [draftId, router, supabase, openRecovery]);

  useEffect(() => {
    if (!savedAudience) return;
    let active = true;
    async function loadPreview() {
      setIsLoadingRecipientPreview(true); setRecipientPreviewErrorMessage(""); setPreviewReview(null);
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session) throw new Error("Sign in again to load recipients.");
        const response = await fetch(`/api/admin/newsletter/recipient-preview?draftId=${encodeURIComponent(draftId)}`, {
          cache: "no-store", headers: { Authorization: `Bearer ${data.session.access_token}` },
        });
        const result = await response.json() as RecipientPreviewResponse;
        if (!response.ok || !result.success) throw new Error(result.success ? "Could not load recipients." : result.error);
        if (active) {
          setRecipientPreview(result.recipients); setRecipientSegmentBreakdown(result.segmentBreakdown || {});
          setPreviewReview({ audience: result.targetAudience, recipients: recipientKey(result.recipients), audienceDigest: result.audienceDigest, total: result.total, loadedAt: Date.now() });
        }
      } catch (error) {
        if (active) { setRecipientPreview([]); setRecipientPreviewErrorMessage(error instanceof Error ? error.message : "Could not load recipients."); }
      } finally { if (active) setIsLoadingRecipientPreview(false); }
    }
    void loadPreview();
    return () => { active = false; };
  }, [draftId, savedAudience, previewAttempt, supabase]);

  useEffect(() => {
    if (!previewReview) return;
    const timer = setTimeout(() => {
      setPreviewReview(null);
      setRecipientPreviewErrorMessage("Recipient preview expired. Refresh recipients before queueing.");
    }, Math.max(0, previewReview.loadedAt + previewMaxAge - Date.now()));
    return () => clearTimeout(timer);
  }, [previewReview]);

  const estimatedRecipients = getRecipientEstimate(recipientCounts, audience);
  const isLockedCampaign = status !== "draft" || isQueueing;
  const statusBanner = getStatusBanner(status);
  const canQueueCampaign =
    status === "draft" &&
    !queueSuccessMessage &&
    !hasLegacyAudience &&
    Boolean(recovery.state?.record.server) &&
    !recovery.state?.dirty && !recovery.state?.saving && !recovery.state?.conflict &&
    previewReview?.audience === audience && savedAudience === audience &&
    !isLoadingRecipientPreview &&
    !recipientPreviewErrorMessage &&
    recipientPreview.length > 0;
  const normalizedRecipientSearch = recipientSearchTerm.trim().toLowerCase();
  const filteredRecipientPreview = recipientPreview.filter((recipient) => {
    if (!normalizedRecipientSearch) {
      return true;
    }

    return [
      recipient.email,
      recipient.name,
      recipient.newsletterName,
      recipient.appFullName,
      recipient.audienceSegment,
      recipient.subscriptionStatus,
      recipient.subscriptionTier,
    ].some((value) => (value || "").toLowerCase().includes(normalizedRecipientSearch));
  });
  const sanitizedPreviewBody = useMemo(() => normalizeNewsletterBodyHtml(body), [body]);

  const { editorRef, editorMessage, syncEditorBody, protectToolbar, onPaste, onDrop, runEditorCommand,
    applyParagraphFormat, applyFontSizeStyle, adjustSelectedFontSize, createLink, insertImage, insertVideoLink } =
    useNewsletterEditor(recovery.session, recovery.state?.bodyVersion, isLockedCampaign || isQueueing);

  async function handleSaveChanges() {
    setSaveSuccessMessage(""); setSaveErrorMessage(""); setIsSaving(true);
    try {
      await recovery.save();
      setSaveSuccessMessage("All changes saved");
    } catch (error) { setSaveErrorMessage(error instanceof Error ? error.message : "Save failed - retry"); }
    finally { setIsSaving(false); }
  }

  async function handleQueueCampaign() {
    const current = recovery.session?.getSnapshot();
    if (!canQueueCampaign || !current?.record.server || current.dirty || current.saving || current.conflict) {
      setQueueErrorMessage("Save the latest changes and refresh the matching recipient preview before queueing."); return;
    }
    const revision = current.record.revision;
    const expectedUpdatedDate = current.record.server.updated_date;
    const confirmed = window.confirm(
      `Send this approved newsletter to all ${previewReview?.total.toLocaleString()} eligible recipients${scheduledAt ? ` at ${new Date(scheduledAt).toLocaleString()}` : " now"}? Delivery continues automatically after you close this page.`,
    );

    if (!confirmed) {
      return;
    }

    setIsQueueing(true);
    setQueueSuccessMessage("");
    setQueueErrorMessage("");

    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;

    if (sessionError || !accessToken) {
      setQueueErrorMessage(sessionError?.message || "You need to sign in again before queueing this campaign.");
      setIsQueueing(false);
      return;
    }

    try {
      const assertUnchanged = () => {
        const latest = recovery.session?.getSnapshot();
        if (!latest || latest.dirty || latest.saving || latest.conflict || latest.record.revision !== revision || latest.record.server?.updated_date !== expectedUpdatedDate) throw new Error("The campaign changed. Save and review it before queueing.");
        if (!previewReview || Date.now() - previewReview.loadedAt >= previewMaxAge) throw new Error("Recipient preview expired. Refresh recipients before queueing.");
      };
      assertUnchanged();
      // The transaction rechecks this revision and complete audience digest under the draft lock.
      const headers = { Authorization: `Bearer ${accessToken}` };
      const draftResponse = await fetch(`/api/admin/newsletter/drafts?id=${encodeURIComponent(draftId)}`, { cache: "no-store", headers });
      const server = await draftResponse.json() as DraftDetailResponse;
      if (!draftResponse.ok || !server.success) throw new Error("Could not verify the saved campaign. Reload before queueing.");
      if (server.draft.status !== "draft" || server.draft.updated_date !== expectedUpdatedDate || server.draft.target_audience?.join(",") !== audience) {
        recovery.session?.receiveServer(server.draft);
        throw new Error("The saved campaign changed. Review the latest server copy before queueing.");
      }
      const previewResponse = await fetch(`/api/admin/newsletter/recipient-preview?draftId=${encodeURIComponent(draftId)}`, { cache: "no-store", headers });
      const preview = await previewResponse.json() as RecipientPreviewResponse;
      if (!previewResponse.ok || !preview.success) throw new Error("Could not verify recipients. Refresh recipients before queueing.");
      if (preview.targetAudience !== audience || (recipientKey(preview.recipients) !== previewReview?.recipients || preview.audienceDigest !== previewReview?.audienceDigest)) {
        setPreviewReview(null);
        throw new Error("Recipients changed. Refresh recipients and review them before queueing.");
      }
      assertUnchanged();
      const response = await fetch("/api/admin/newsletter/queue", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          draftId, expectedUpdatedDate, audienceDigest: preview.audienceDigest,
          requestKey: sendRequestKey.current ||= crypto.randomUUID(),
          scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        }),
      });
      const payload = (await response.json()) as QueueCampaignResponse;

      if (!response.ok || !payload.success) {
        if (!payload.success) {
          setQueueErrorMessage(payload.error);
        } else {
          setQueueErrorMessage("Could not queue campaign.");
        }
        return;
      }

      setStatus("queued");
      setQueueSuccessMessage(`Campaign approved for ${payload.queuedCount.toLocaleString()} recipients. Delivery continues automatically; you can close this page.`);
    } catch (error) {
      setQueueErrorMessage(error instanceof Error ? error.message : "Could not queue campaign.");
    } finally {
      setIsQueueing(false);
    }
  }

  async function handleSendTest() {
    setIsSendingTest(true);
    setTestSuccessMessage("");
    setTestErrorMessage("");

    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;

    if (sessionError || !accessToken) {
      setTestErrorMessage(sessionError?.message || "You need to sign in again before sending a test.");
      setIsSendingTest(false);
      return;
    }

    try {
      let saved = isLockedCampaign ? recovery.state?.record.server : await recovery.save();
      if (isLockedCampaign) {
        const response = await fetch(`/api/admin/newsletter/drafts?id=${encodeURIComponent(draftId)}`, {
          cache: "no-store", headers: { Authorization: `Bearer ${accessToken}` },
        });
        const result = await response.json() as DraftDetailResponse;
        if (!response.ok || !result.success) throw new Error("Could not verify the locked campaign. Retry loading it before testing.");
        saved = result.draft;
      }
      if (!saved) throw new Error("Save this campaign before sending a test.");
      const response = await fetch("/api/admin/newsletter/test-send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          draftId: saved.id,
          expectedUpdatedDate: saved.updated_date,
          testEmail, requestKey: testRequestKey.current ||= crypto.randomUUID(),
        }),
      });
      const payload = (await response.json()) as { success: boolean; message?: string; error?: string };

      if (!response.ok || !payload.success) {
        setTestErrorMessage(payload.error || "Could not send test email.");
        return;
      }

      testRequestKey.current = "";
      setTestSuccessMessage(payload.message || "Test email queued separately.");
    } catch (error) {
      setTestErrorMessage(error instanceof Error ? `Test not sent: ${error.message} Your content is preserved. Retry saving, then send the test again.` : "Could not send test email.");
    } finally {
      setIsSendingTest(false);
    }
  }


  return (
    <main className="min-h-screen bg-[#F5F7FB] px-5 py-12 text-[#111827]">
      <section className="mx-auto w-full max-w-7xl">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-col gap-3">
            <p className="text-sm font-bold uppercase tracking-[0.22em] text-[#1157D8]">
              Elite Pocket PT
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-[#0B1220] sm:text-4xl">
              Edit Draft
            </h1>
            <p className="max-w-2xl text-base font-medium text-[#4B5563]">
              Review and update this saved newsletter campaign before delivery tools are enabled.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <Link
              href="/admin/newsletter/drafts"
              className="inline-flex h-11 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-5 text-sm font-bold text-[#374151] shadow-sm transition hover:border-[#1157D8]/40 hover:text-[#1157D8]"
            >
              Back to drafts
            </Link>
            <Link
              href="/admin/newsletter"
              className="inline-flex h-11 items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-5 text-sm font-bold text-[#374151] shadow-sm transition hover:border-[#1157D8]/40 hover:text-[#1157D8]"
            >
              Back to newsletter
            </Link>
          </div>
        </div>

        {errorMessage && (
          <p className="mt-6 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
            {errorMessage}
          </p>
        )}

        {saveSuccessMessage && !recovery.state?.dirty && !recovery.state?.saving && !recovery.state?.conflict && (
          <p className="mt-6 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
            {saveSuccessMessage}
          </p>
        )}

        {saveErrorMessage && (
          <p className="mt-6 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
            {saveErrorMessage}
          </p>
        )}

        {testSuccessMessage && (
          <p className="mt-6 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
            {testSuccessMessage}
          </p>
        )}

        {testErrorMessage && (
          <p className="mt-6 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
            {testErrorMessage}
          </p>
        )}

        {queueSuccessMessage && (
          <p className="mt-6 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
            {queueSuccessMessage}
          </p>
        )}

        {queueErrorMessage && (
          <p className="mt-6 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
            {queueErrorMessage}
          </p>
        )}





        {hasLegacyAudience && (
          <p className="mt-6 rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-700">
            This draft used an old audience value. Save changes before queueing.
          </p>
        )}

        {statusBanner && (
          <p className={`mt-6 rounded-2xl border px-4 py-3 text-sm font-semibold ${statusBanner.className}`}>
            {statusBanner.message}
          </p>
        )}

        <NewsletterRecovery session={recovery.session} state={recovery.state} onRetry={recovery.save} />

        {isLoading ? (
          <p className="mt-8 rounded-2xl border border-[#E5E7EB] bg-white px-5 py-6 text-sm font-semibold text-[#4B5563] shadow-sm">
            Loading newsletter draft...
          </p>
        ) : (!errorMessage || recovery.state?.record.known) ? (
          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="rounded-[1.5rem] border border-[#E5E7EB] bg-white p-5 shadow-[0_18px_44px_rgba(15,23,42,0.08)]">
              <div className="grid min-w-0 grid-cols-1 gap-5">
                <label className="grid gap-2">
                  <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">
                    Campaign subject
                  </span>
                  <input
                    disabled={isLockedCampaign}
                    value={subject}
                    onChange={(event) => setSubject(event.target.value)}
                    placeholder="Elite Pocket PT early access opens soon"
                    className="h-12 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 text-sm font-semibold text-[#0B1220] outline-none transition placeholder:text-[#9CA3AF] focus:border-[#1157D8] focus:bg-white"
                  />
                </label>

                <label className="grid gap-2">
                  <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">
                    Preview text
                  </span>
                  <input
                    disabled={isLockedCampaign}
                    value={previewText}
                    onChange={(event) => setPreviewText(event.target.value)}
                    placeholder="A quick launch update from Coach Mike."
                    className="h-12 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 text-sm font-semibold text-[#0B1220] outline-none transition placeholder:text-[#9CA3AF] focus:border-[#1157D8] focus:bg-white"
                  />
                </label>

                <div className="grid gap-5 md:grid-cols-2">
                  <label className="grid gap-2">
                    <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">
                      Campaign type
                    </span>
                    <select
                      disabled={isLockedCampaign}
                      value={campaignType}
                      onChange={(event) => setCampaignType(event.target.value as CampaignType)}
                      className="h-12 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 text-sm font-semibold text-[#0B1220] outline-none transition focus:border-[#1157D8] focus:bg-white"
                    >
                      {campaignTypeOptions.map((option) => (
                        <option key={option} value={option}>
                          {titleCase(option)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="grid gap-2">
                    <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">
                      Audience
                    </span>
                    <select
                      disabled={isLockedCampaign}
                      value={audience}
                      onChange={(event) => setAudience(event.target.value as Audience)}
                      className="h-12 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 text-sm font-semibold text-[#0B1220] outline-none transition focus:border-[#1157D8] focus:bg-white"
                    >
                      {audience.startsWith("segment:") && <option value={audience}>Saved audience filters</option>}
                      {audienceOptions.map(([option, label]) => (
                        <option key={option} value={option}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <SavedAudienceDetails audience={audience} />
                <section className="grid gap-3">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">
                      Rich email body
                    </span>
                    <p className="mt-1 text-xs font-semibold leading-5 text-[#6B7280]">
                      Select text, then apply formatting. Images and video thumbnails are inserted as safe email HTML.
                    </p>
                  </div>

                  <div onMouseDown={protectToolbar} className="flex flex-wrap gap-2 rounded-2xl border border-[#E5E7EB] bg-white p-2">
                    <button
                      type="button"
                      onClick={() => runEditorCommand("bold")}
                      className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-sm font-bold text-[#374151] transition hover:border-[#1157D8]/40 hover:text-[#1157D8]"
                    >
                      Bold
                    </button>
                    <button
                      type="button"
                      onClick={() => applyParagraphFormat("h2")}
                      className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-sm font-bold text-[#374151] transition hover:border-[#1157D8]/40 hover:text-[#1157D8]"
                    >
                      Heading
                    </button>
                    <button
                      type="button"
                      onClick={() => applyParagraphFormat("p")}
                      className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-sm font-bold text-[#374151] transition hover:border-[#1157D8]/40 hover:text-[#1157D8]"
                    >
                      Paragraph
                    </button>
                    {fontSizeOptions.map(([label, style]) => (
                      <button
                        key={label}
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => applyFontSizeStyle(style)}
                        disabled={isLockedCampaign}
                        className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-sm font-bold text-[#374151] transition hover:border-[#1157D8]/40 hover:text-[#1157D8] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => adjustSelectedFontSize(2)}
                      disabled={isLockedCampaign}
                      className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-sm font-bold text-[#374151] transition hover:border-[#1157D8]/40 hover:text-[#1157D8] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      A↑ Increase size
                    </button>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => adjustSelectedFontSize(-2)}
                      disabled={isLockedCampaign}
                      className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-sm font-bold text-[#374151] transition hover:border-[#1157D8]/40 hover:text-[#1157D8] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      A↓ Decrease size
                    </button>
                    <button
                      type="button"
                      onClick={() => runEditorCommand("insertUnorderedList")}
                      className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-sm font-bold text-[#374151] transition hover:border-[#1157D8]/40 hover:text-[#1157D8]"
                    >
                      Bullet list
                    </button>
                    <button
                      type="button"
                      onClick={createLink}
                      className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-sm font-bold text-[#374151] transition hover:border-[#1157D8]/40 hover:text-[#1157D8]"
                    >
                      Link
                    </button>
                    <button
                      type="button"
                      onClick={insertImage}
                      className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-sm font-bold text-[#374151] transition hover:border-[#1157D8]/40 hover:text-[#1157D8]"
                    >
                      Insert image
                    </button>
                    <button
                      type="button"
                      onClick={insertVideoLink}
                      className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-sm font-bold text-[#374151] transition hover:border-[#1157D8]/40 hover:text-[#1157D8]"
                    >
                      Insert video link
                    </button>
                  </div>

                  {editorMessage && <p role="status" className="text-sm text-amber-800">{editorMessage}</p>}
                  <div
                    ref={editorRef}
                    onPaste={onPaste}
                    onDrop={onDrop}
                    contentEditable={!isLockedCampaign}
                    suppressContentEditableWarning
                    onInput={syncEditorBody}
                    onBlur={syncEditorBody}
                    className="newsletter-editor min-h-80 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-4 text-sm font-medium leading-7 text-[#0B1220] outline-none transition empty:before:text-[#9CA3AF] focus:border-[#1157D8] focus:bg-white"
                  />
                </section>

                <section className="rounded-[1.5rem] border border-[#E5E7EB] bg-white p-5">
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#1157D8]">
                    Email preview
                  </p>
                  <div
                    className="newsletter-preview mt-4 rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-5 text-sm leading-7 text-[#111827]"
                    dangerouslySetInnerHTML={{
                      __html: sanitizedPreviewBody || "<p>Your formatted newsletter preview will appear here.</p>",
                    }}
                  />
                </section>

                <section className="rounded-[1.5rem] border border-[#E5E7EB] bg-[#F8FAFC] p-5">
                  <div className="flex flex-col gap-4 border-b border-[#E5E7EB] pb-4 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#1157D8]">
                        Recipient preview
                      </p>
                      <h2 className="mt-2 text-xl font-bold tracking-tight text-[#0B1220]">
                        Review before queueing
                      </h2>
                      <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-[#4B5563]">
                        Queueing and sending should only happen after reviewing this recipient list.
                        The total covers the full audience; the list shows the first 500 recipients. Sending uses the complete approved audience.
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white px-4 py-3 shadow-sm">
                      <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">
                        Total recipients
                      </p>
                      <p className="mt-1 text-2xl font-bold text-[#0B1220]">
                        {isLoadingRecipientPreview ? "..." : formatCount(previewReview?.total)}
                      </p>
                    </div>
                  </div>

                  {recipientPreviewErrorMessage ? (
                    <p className="mt-4 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-semibold text-red-600">
                      {recipientPreviewErrorMessage}
                    </p>
                  ) : (
                    <>
                      <div className="mt-4 grid gap-3 sm:grid-cols-3">
                        {Object.entries(recipientSegmentBreakdown).map(([segment, count]) => (
                          <div key={segment} className="rounded-2xl bg-white px-4 py-3 shadow-sm">
                            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">
                              {titleCase(segment)}
                            </p>
                            <p className="mt-1 text-xl font-bold text-[#0B1220]">
                              {formatCount(count)}
                            </p>
                          </div>
                        ))}
                      </div>

                      <label className="mt-4 grid gap-2">
                        <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">
                          Search recipients
                        </span>
                        <input
                          value={recipientSearchTerm}
                          onChange={(event) => setRecipientSearchTerm(event.target.value)}
                          placeholder="Search by email, name, segment, or subscription"
                          className="h-11 rounded-xl border border-[#E5E7EB] bg-white px-4 text-sm font-semibold text-[#0B1220] outline-none transition placeholder:text-[#9CA3AF] focus:border-[#1157D8]"
                        />
                      </label>

                      <div className="mt-4 max-h-96 overflow-auto rounded-2xl border border-[#E5E7EB] bg-white">
                        {isLoadingRecipientPreview ? (
                          <p className="px-4 py-6 text-sm font-semibold text-[#4B5563]">
                            Loading recipient preview...
                          </p>
                        ) : filteredRecipientPreview.length === 0 ? (
                          <p className="px-4 py-6 text-sm font-semibold text-[#4B5563]">
                            No recipients found.
                          </p>
                        ) : (
                          <table className="w-full min-w-[980px] border-collapse text-left text-sm">
                            <thead className="sticky top-0 bg-white text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280] shadow-sm">
                              <tr>
                                <th className="px-4 py-3">Email</th>
                                <th className="px-4 py-3">Name</th>
                                <th className="px-4 py-3">Segment</th>
                                <th className="px-4 py-3">Sources</th>
                                <th className="px-4 py-3">App account</th>
                                <th className="px-4 py-3">Subscription</th>
                                <th className="px-4 py-3">Onboarded</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E5E7EB]">
                              {filteredRecipientPreview.map((recipient) => (
                                <tr key={recipient.email}>
                                  <td className="px-4 py-3 font-semibold text-[#0B1220]">
                                    {recipient.email}
                                  </td>
                                  <td className="px-4 py-3 text-[#4B5563]">
                                    {recipient.name || "Not set"}
                                  </td>
                                  <td className="px-4 py-3 text-[#4B5563]">
                                    {titleCase(recipient.audienceSegment || "unknown")}
                                  </td>
                                  <td className="px-4 py-3 text-[#4B5563]">
                                    {formatNewsletterSources(recipient.newsletterSources)}
                                  </td>
                                  <td className="px-4 py-3 text-[#4B5563]">
                                    {formatBoolean(recipient.hasAppAccount)}
                                  </td>
                                  <td className="px-4 py-3 text-[#4B5563]">
                                    {recipient.subscriptionStatus || "Not set"}
                                    {recipient.subscriptionTier ? ` / ${recipient.subscriptionTier}` : ""}
                                  </td>
                                  <td className="px-4 py-3 text-[#4B5563]">
                                    {formatBoolean(recipient.onboardingCompleted)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    </>
                  )}
                </section>

                <label className="grid gap-2">
                  <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">
                    Test email
                  </span>
                  <input
                    type="email"
                    value={testEmail}
                    onChange={(event) => setTestEmail(event.target.value)}
                    placeholder="coach@example.com"
                    className="h-12 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 text-sm font-semibold text-[#0B1220] outline-none transition placeholder:text-[#9CA3AF] focus:border-[#1157D8] focus:bg-white"
                  />
                </label>

                <div className="flex flex-col gap-3 border-t border-[#E5E7EB] pt-5 sm:flex-row sm:flex-wrap sm:justify-end">
                  <button
                    type="button"
                    onClick={handleSaveChanges}
                    disabled={isSaving || isLockedCampaign || recovery.state?.saving || recovery.state?.conflict}
                    className="h-11 rounded-xl bg-[#1157D8] px-5 text-sm font-bold text-white shadow-[0_14px_32px_rgba(17,87,216,0.22)] transition hover:bg-[#0A39A8] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSaving ? "Saving..." : isLockedCampaign ? "Changes locked" : "Save changes"}
                  </button>
                  <button
                    type="button"
                    onClick={handleSendTest}
                    disabled={isSendingTest || isQueueing}
                    className="h-11 rounded-xl border border-[#E5E7EB] bg-white px-5 text-sm font-bold text-[#374151] shadow-sm transition hover:border-[#1157D8]/40 hover:text-[#1157D8] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSendingTest ? "Sending..." : "Send test"}
                  </button>
                  <label className="grid gap-1 text-sm">Optional scheduled send (your local time)<input type="datetime-local" value={scheduledAt} onChange={e=>setScheduledAt(e.target.value)} disabled={isLockedCampaign} className="rounded border p-2" /></label>
                  <button type="button" onClick={() => setPreviewAttempt(v => v + 1)} disabled={isLoadingRecipientPreview || isQueueing} className="h-11 rounded-xl border border-[#E5E7EB] px-5 text-sm font-bold">Refresh recipients</button>
                  <button
                    type="button"
                    onClick={handleQueueCampaign}
                    disabled={!canQueueCampaign || isQueueing}
                    className="h-11 rounded-xl border border-[#E5E7EB] bg-white px-5 text-sm font-bold text-[#374151] shadow-sm transition hover:border-[#1157D8]/40 hover:text-[#1157D8] disabled:cursor-not-allowed disabled:text-[#9CA3AF] disabled:opacity-60"
                  >
                    {isQueueing
                      ? "Approving..."
                      : status === "draft"
                        ? "Send Campaign"
                        : status === "sent"
                          ? "Campaign sent"
                          : "Campaign approved"}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid h-fit gap-6">
              <aside className="rounded-[1.5rem] border border-[#E5E7EB] bg-white p-5 shadow-[0_18px_44px_rgba(15,23,42,0.08)]">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#1157D8]">
                  Campaign summary
                </p>
                <h2 className="mt-3 text-2xl font-bold tracking-tight text-[#0B1220]">
                  {subject.trim() || "Untitled campaign"}
                </h2>
                <p className="mt-3 text-sm font-medium leading-6 text-[#4B5563]">
                  {previewText.trim() || "Preview text will appear here before this campaign is queued."}
                </p>

                <div className="mt-6 grid gap-3">
                  <div className="rounded-2xl bg-[#F8FAFC] px-4 py-3">
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">Audience</p>
                    <p className="mt-1 text-sm font-bold text-[#0B1220]">{formatAudienceLabel(audience)}</p>
                  </div>
                  <div className="rounded-2xl bg-[#F8FAFC] px-4 py-3">
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">Type</p>
                    <p className="mt-1 text-sm font-bold text-[#0B1220]">{titleCase(campaignType)}</p>
                  </div>
                  <div className="rounded-2xl bg-[#F8FAFC] px-4 py-3">
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">
                      Estimated recipients
                    </p>
                    <p className="mt-1 text-sm font-bold text-[#0B1220]">
                      {isLoadingEstimate
                        ? "Loading..."
                        : estimateErrorMessage
                          ? "Unavailable"
                          : (estimatedRecipients ?? 0).toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-[#F8FAFC] px-4 py-3">
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">Status</p>
                    <p className="mt-1 text-sm font-bold text-[#0B1220]">{titleCase(status)}</p>
                  </div>
                  <div className="rounded-2xl bg-[#F8FAFC] px-4 py-3">
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">Created</p>
                    <p className="mt-1 text-sm font-bold text-[#0B1220]">{formatDateTime(createdDate)}</p>
                  </div>
                  <div className="rounded-2xl bg-[#F8FAFC] px-4 py-3">
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#6B7280]">Updated</p>
                    <p className="mt-1 text-sm font-bold text-[#0B1220]">{formatDateTime(updatedDate)}</p>
                  </div>
                </div>
              </aside>

              <DeliveryProgress draftId={draftId} />
            </div>


          </div>
        ) : null}
      </section>
    </main>
  );
}
