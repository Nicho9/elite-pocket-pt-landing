"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabaseClient";

type Template = {
  template_key: string;
  template_name: string;
  enabled: boolean;
  delay_seconds: number;
  version: number;
  subject: string;
  preview_text: string;
  html_body: string;
};

export default function TemplateManager() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [draft, setDraft] = useState<Template | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);

  async function request(body?: Record<string, unknown>) {
    const supabase = createBrowserSupabaseClient();
    const { data } = await supabase.auth.getSession();

    if (!data.session) throw new Error("Please sign in again.");

    const response = await fetch(
      "/api/admin/newsletter/communications",
      {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${data.session.access_token}`,
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
      }
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || "Request failed.");
    }

    return result;
  }

  async function load() {
    try {
      const result = await request();
      setTemplates(result.communications.templates);
      setEnabled(result.communications.enabled);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load templates.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const result = await request({
        action: "save",
        template_key: draft.template_key,
        expected_version: draft.version,
        subject: draft.subject,
        preview_text: draft.preview_text,
        html_body: draft.html_body,
      });

      const updated = {
        ...draft,
        version: result.result.version,
      };

      setTemplates(previous =>
        previous.map(t =>
          t.template_key === updated.template_key ? updated : t
        )
      );

      setDraft(updated);
      setMessage("Template saved successfully.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }

  const original = templates.find(
    t => t.template_key === draft?.template_key
  );

  const dirty = !!draft && !!original && (
    draft.subject !== original.subject ||
    draft.preview_text !== original.preview_text ||
    draft.html_body !== original.html_body
  );

  function select(template: Template) {
    if (dirty && !window.confirm("Discard unsaved changes?")) return;
    setDraft({ ...template });
    setPreview(false);
    setMessage("");
    setError("");
  }

  return (
    <section className="mt-10">
      <h2 className="text-2xl font-bold">Customer email automations</h2>

      <p className="mt-2 text-sm text-gray-600">
        Delivery service: {loading ? "Loading" : enabled ? "Enabled" : "Disabled"}
      </p>

      {loading && <p className="mt-5">Loading templates...</p>}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {templates.map(template => (
          <button
            type="button"
            key={template.template_key}
            onClick={() => select(template)}
            className={`rounded-2xl border bg-white p-6 text-left shadow-sm ${
              draft?.template_key === template.template_key
                ? "border-blue-600"
                : "border-gray-200"
            }`}
          >
            <h3 className="text-lg font-bold">
              {template.template_name}
            </h3>

            <p className="mt-3 text-sm text-gray-600">
              {template.delay_seconds === 0
                ? "Immediately"
                : `${template.delay_seconds / 3600} hours after eligibility`}
            </p>

            <p className="mt-2 text-sm">
              {template.enabled ? "Enabled" : "Disabled"}
              {" · "}Version {template.version}
            </p>

            <p className="mt-4 font-bold text-blue-700">
              Edit template
            </p>
          </button>
        ))}
      </div>

      {draft && (
        <div className="mt-6 space-y-5 rounded-2xl border bg-white p-6">
          <h3 className="text-xl font-bold">{draft.template_name}</h3>

          <label className="block">
            <span className="font-bold">Subject</span>
            <input
              value={draft.subject}
              maxLength={200}
              onChange={e => setDraft({
                ...draft,
                subject: e.target.value,
              })}
              className="mt-2 w-full rounded-xl border p-3"
            />
          </label>

          <label className="block">
            <span className="font-bold">Preview text</span>
            <input
              value={draft.preview_text}
              maxLength={300}
              onChange={e => setDraft({
                ...draft,
                preview_text: e.target.value,
              })}
              className="mt-2 w-full rounded-xl border p-3"
            />
          </label>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setPreview(false)}
              className="rounded-xl border px-4 py-2 font-bold"
            >
              Edit HTML
            </button>

            <button
              type="button"
              onClick={() => setPreview(true)}
              className="rounded-xl border px-4 py-2 font-bold"
            >
              Preview email
            </button>
          </div>

          {preview ? (
            <iframe
              title="Email preview"
              sandbox=""
              referrerPolicy="no-referrer"
              srcDoc={
                '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src https://www.elitepocketpt.com; style-src \'unsafe-inline\';">' +
                draft.html_body
                  .replaceAll("{{first_name}}", "Mike")
                  .replaceAll("{{survey_url}}", "#")
              }
              className="h-[850px] w-full rounded-xl border bg-white"
            />
          ) : (
            <label className="block">
              <span className="font-bold">Email content (HTML)</span>
              <textarea
                value={draft.html_body}
                onChange={e => setDraft({
                  ...draft,
                  html_body: e.target.value,
                })}
                rows={22}
                className="mt-2 w-full rounded-xl border p-4 font-mono text-sm"
              />
            </label>
          )}

          <button
            type="button"
            disabled={busy || !dirty || draft.enabled}
            onClick={save}
            className="rounded-xl bg-[#1157D8] px-6 py-3 font-bold text-white disabled:opacity-50"
          >
            {busy ? "Saving..." : "Save template"}
          </button>

          <p className="text-sm text-gray-500">
            {dirty ? "Unsaved changes" : "No unsaved changes"}
          </p>
        </div>
      )}

      {message && (
        <p role="status" className="mt-4 font-semibold text-green-700">
          {message}
        </p>
      )}

      {error && (
        <p role="alert" className="mt-4 font-semibold text-red-600">
          {error}
        </p>
      )}
    </section>
  );
}
