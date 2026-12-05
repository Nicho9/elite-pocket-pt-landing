"use client";
import SavedAudienceDetails from "@/app/admin/newsletter/_components/SavedAudienceDetails";
import { type NewsletterAudience } from "@/lib/newsletterAudience";

import Link from "next/link";
import NewCampaignLink from "./NewCampaignLink";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useRef } from "react";
import { useNewsletterDraft } from "../_components/useNewsletterDraft";
import { useNewsletterEditor } from "../_components/useNewsletterEditor";
import NewsletterRecovery from "../_components/NewsletterRecovery";
import { createBrowserSupabaseClient } from "../../../../lib/supabaseClient";
import {
  normalizeNewsletterBodyHtml,
} from "../../../../lib/newsletterHtml";

type CampaignType = "newsletter" | "launch" | "promotion" | "update";
type Audience = NewsletterAudience;

type RecipientCounts = {
  allNewsletterContactsCount: number;
  leadOnlyCount: number;
  activeMembersCount: number;
  unclearAppUsersCount: number;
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

export default function NewsletterComposer({ compositionId, initialAudience }: { compositionId: string; initialAudience?: NewsletterAudience }) {
  const router = useRouter();
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [isCheckingAccess, setIsCheckingAccess] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const recovery = useNewsletterDraft(`new:${compositionId}`);
  const {open: openRecovery} = recovery;
  const audienceInitialized = useRef(false);
  const savedDraftId = recovery.state?.record.server?.id;
  useEffect(() => {
    // Remember the confirmed database location without navigation or replacing
    // the live editor DOM, selection, scroll position or in-flight edit buffer.
    if (savedDraftId && window.location.pathname === "/admin/newsletter/new") {
      const url = new URL(window.location.href);
      url.searchParams.set("draft", savedDraftId);
      // Keep the pathname stable: the shared admin guard revalidates on path
      // changes. A reload follows this confirmed ID to its database editor.
      window.history.replaceState(null, "", url);
    }
  }, [savedDraftId]);
  const {subject, previewText, campaignType, audience, body, testEmail} = recovery.fields;
  const setSubject = (v: string) => recovery.setField("subject", v);
  const setPreviewText = (v: string) => recovery.setField("previewText", v);
  const setCampaignType = (v: CampaignType) => recovery.setField("campaignType", v);
  const setAudience = (v: Audience) => recovery.setField("audience", v);
  const setTestEmail = (v: string) => recovery.setField("testEmail", v);
  const isLockedCampaign = Boolean(recovery.state?.record.server && recovery.state.record.server.status !== "draft");
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState("");
  const [saveErrorMessage, setSaveErrorMessage] = useState("");
  const [isSendingTest, setIsSendingTest] = useState(false);
  const testRequestKey = useRef<string>("");
  const [testSuccessMessage, setTestSuccessMessage] = useState("");
  const [testErrorMessage, setTestErrorMessage] = useState("");
  const [recipientCounts, setRecipientCounts] = useState<RecipientCounts | null>(null);
  const [isLoadingEstimate, setIsLoadingEstimate] = useState(false);
  const [estimateErrorMessage, setEstimateErrorMessage] = useState("");


  useEffect(() => {
    let isMounted = true;

    async function verifyAdminAccess() {
      setIsCheckingAccess(true);
      setErrorMessage("");

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();

      if (sessionError) {
        if (isMounted) {
          setErrorMessage(sessionError.message);
          setIsCheckingAccess(false);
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
          setIsCheckingAccess(false);
        }
        return;
      }

      if (profile?.role !== "admin") {
        router.replace("/account");
        return;
      }

      if (!isMounted) return;
      const editor = openRecovery(session.user.id);
      if (!audienceInitialized.current && initialAudience) { editor.setField("audience", initialAudience); audienceInitialized.current = true; }

      if (isMounted) {
        setIsCheckingAccess(false);
        setIsLoadingEstimate(true);
        setEstimateErrorMessage("");
      }

      try {
        const response = await fetch("/api/admin/newsletter/summary", {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        });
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
      } catch (error) {
        if (isMounted) {
          setRecipientCounts(null);
          setEstimateErrorMessage(error instanceof Error ? error.message : "Could not load recipient estimate.");
        }
      } finally {
        if (isMounted) {
          setIsLoadingEstimate(false);
        }
      }
    }

    verifyAdminAccess();

    return () => {
      isMounted = false;
    };
  }, [router, supabase, openRecovery, initialAudience]);

  const estimatedRecipients = getRecipientEstimate(recipientCounts, audience);
  const sanitizedPreviewBody = useMemo(() => normalizeNewsletterBodyHtml(body), [body]);

  const { editorRef, editorMessage, syncEditorBody, protectToolbar, onPaste, onDrop, runEditorCommand,
    applyParagraphFormat, applyFontSizeStyle, adjustSelectedFontSize, createLink, insertImage, insertVideoLink } =
    useNewsletterEditor(recovery.session, recovery.state?.bodyVersion, isLockedCampaign);

  async function handleSaveDraft() {
    setSaveSuccessMessage(""); setSaveErrorMessage(""); setIsSavingDraft(true);
    try {
      await recovery.save();
      setSaveSuccessMessage("All changes saved");
    } catch (error) { setSaveErrorMessage(error instanceof Error ? error.message : "Save failed - retry"); }
    finally { setIsSavingDraft(false); }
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
      const saved = isLockedCampaign ? recovery.state?.record.server : await recovery.save();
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
    <main data-composition-id={compositionId} className="min-h-screen bg-[#F5F7FB] px-5 py-12 text-[#111827]">
      <section className="mx-auto w-full max-w-7xl">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-col gap-3">
            <p className="text-sm font-bold uppercase tracking-[0.22em] text-[#1157D8]">
              Elite Pocket PT
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-[#0B1220] sm:text-4xl">
              {recovery.state?.record.server ? "Edit Campaign" : "New Campaign"}
            </h1>
            <p className="max-w-2xl text-base font-medium text-[#4B5563]">
              Create and queue a newsletter campaign for Elite Pocket PT leads.
            </p>
          </div>

          <div className="flex flex-wrap gap-3 items-center">
          <NewCampaignLink className="font-bold text-[#1157D8]">New campaign</NewCampaignLink>
          <Link href="/admin/newsletter/drafts" className="font-bold text-[#1157D8]">Drafts</Link>
          <Link
            href="/admin/newsletter"
            className="inline-flex h-11 w-fit items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-5 text-sm font-bold text-[#374151] shadow-sm transition hover:border-[#1157D8]/40 hover:text-[#1157D8]"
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

        <NewsletterRecovery session={recovery.session} state={recovery.state} onRetry={recovery.save} />

        {isCheckingAccess || !recovery.session ? (
          <p className="mt-8 rounded-2xl border border-[#E5E7EB] bg-white px-5 py-6 text-sm font-semibold text-[#4B5563] shadow-sm">
            Checking admin access...
          </p>
        ) : (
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
                        className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-sm font-bold text-[#374151] transition hover:border-[#1157D8]/40 hover:text-[#1157D8]"
                      >
                        {label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => adjustSelectedFontSize(2)}
                      className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-sm font-bold text-[#374151] transition hover:border-[#1157D8]/40 hover:text-[#1157D8]"
                    >
                      A↑ Increase size
                    </button>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => adjustSelectedFontSize(-2)}
                      className="h-9 rounded-xl border border-[#E5E7EB] px-3 text-sm font-bold text-[#374151] transition hover:border-[#1157D8]/40 hover:text-[#1157D8]"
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
                    contentEditable={!recovery.state?.record.server || recovery.state.record.server.status === "draft"}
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
                    onClick={handleSaveDraft}
                    disabled={isLockedCampaign || isSavingDraft || recovery.state?.saving || recovery.state?.conflict}
                    className="h-11 rounded-xl bg-[#1157D8] px-5 text-sm font-bold text-white shadow-[0_14px_32px_rgba(17,87,216,0.22)] transition hover:bg-[#0A39A8] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSavingDraft ? "Saving..." : "Save draft"}
                  </button>
                  <button
                    type="button"
                    onClick={handleSendTest}
                    disabled={isSendingTest}
                    className="h-11 rounded-xl border border-[#E5E7EB] bg-white px-5 text-sm font-bold text-[#374151] shadow-sm transition hover:border-[#1157D8]/40 hover:text-[#1157D8] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSendingTest ? "Sending..." : "Send test"}
                  </button>
                  <button
                    type="button"
                    disabled={isLockedCampaign} onClick={async () => { try { const saved = await recovery.save(); router.push(`/admin/newsletter/drafts/${saved.id}`); } catch (e) { setSaveErrorMessage(e instanceof Error ? e.message : "Save before sending."); } }}
                    className="h-11 rounded-xl border border-[#E5E7EB] bg-white px-5 text-sm font-bold text-[#1157D8] shadow-sm disabled:opacity-50"
                  >
                    Review recipients and send
                  </button>
                </div>
              </div>
            </div>

            <aside className="h-fit rounded-[1.5rem] border border-[#E5E7EB] bg-white p-5 shadow-[0_18px_44px_rgba(15,23,42,0.08)]">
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
              </div>
            </aside>
          </div>
        )}
      </section>
    </main>
  );
}
