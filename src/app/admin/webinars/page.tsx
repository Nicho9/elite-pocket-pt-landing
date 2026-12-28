"use client";

import BlueprintRegistrations from "./_components/BlueprintRegistrations";
import Link from "next/link";
import { useEffect, useState } from "react";
import { loadManagementWebinars, managementDate, managementText, type ManagementWebinar } from "../../../lib/managementData";
import { useAdminAccess } from "../_components/useAdminAccess";
import ManagementIcon from "../_components/ManagementIcon";
import ManagementState from "../_components/ManagementState";
import styles from "../_components/Management.module.css";
import studio from "./_components/WebinarEditor.module.css";
import { listDrafts, type DraftRecord } from "../../../lib/webinarDraftStore";

export default function WebinarsManagementPage() {
  const access = useAdminAccess();
  const [webinars, setWebinars] = useState<ManagementWebinar[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(0);
  const [accessFilter, setAccessFilter] = useState("all");
  const [stateFilter, setStateFilter] = useState("all");
  const [drafts, setDrafts] = useState<DraftRecord[]>([]);
  const [draftError, setDraftError] = useState("");

  useEffect(() => {
    if (access.status !== "authorized" || !access.client) return;
    let active = true;
    access.client.auth.getSession().then(({ data, error }) => {
      if (!active || error || !data.session) return;
      try {
        const records = listDrafts(localStorage, data.session.user.id);
        setDrafts(records.filter((record, index) => records.findIndex((other) => other.documentId === record.documentId) === index));
        setDraftError("");
      } catch { setDraftError("Browser drafts could not be read on this device."); }
    });
    return () => { active = false; };
  }, [access.status, access.client]);

  useEffect(() => {
    if (access.status !== "authorized" || !access.client) return;
    const controller = new AbortController();
    // Clear the previous catalogue whenever an authorised read is restarted.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError("");
    setWebinars([]);
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    loadManagementWebinars(access.client, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setWebinars(rows);
    }).catch(() => {
      if (!controller.signal.aborted) setError("We couldn’t load the webinar catalogue. Please try again.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => { controller.abort(); clearInterval(timer); };
  }, [access.status, access.client, attempt]);

  if (access.status !== "authorized") return <ManagementState error={access.error} onRetry={access.retry} />;

  const matches = (title: string, tier: string, state: string) => title.toLowerCase().includes(search.trim().toLowerCase()) && (accessFilter === "all" || accessFilter === tier) && (stateFilter === "all" || stateFilter === state);
  const filtered = webinars.filter((webinar) => matches(managementText(webinar, ["title", "name"]), managementText(webinar, ["access_tier"]), new Date(managementText(webinar, ["scheduled_release_at", "release_at"])).getTime() > now ? "scheduled" : "published"));
  const sorted = [...filtered].sort((a, b) => managementText(a, ["title", "name"]).localeCompare(managementText(b, ["title", "name"])));
  const localDrafts = drafts.filter((r) => matches(r.document.title || "Untitled webinar", r.document.access, r.document.publication));

  return (
    <main className={studio.editor + " " + styles.catalogue}>
      <div className={studio.editorInner}>
        <div className={styles.pageHeading}><div><p className={styles.eyebrow}>Education & expertise</p><h1>Webinars</h1><p className={styles.intro}>Create a learning experience worth coming back to.</p></div><Link className={studio.primary} href="/admin/webinars/new" prefetch={false}>Create Webinar</Link></div>
        {access.client && <BlueprintRegistrations client={access.client} />}
        <p className={studio.notice}><strong>Local editor available.</strong> Build and preview browser drafts. Server saves, uploads and publication await backend integration. Existing catalogue reads remain unchanged.</p>
        <div className={studio.catalogueFilters}><label>Search webinars<input type="search" placeholder="Search by title" value={search} onChange={(event) => setSearch(event.target.value)} /></label><label>Access filter<select value={accessFilter} onChange={(event) => setAccessFilter(event.target.value)}><option value="all">All access</option><option value="free">Free</option><option value="vip">VIP</option></select></label><label>State filter<select value={stateFilter} onChange={(event) => setStateFilter(event.target.value)}><option value="all">All states</option><option value="draft">Draft</option><option value="coming-soon">Coming soon</option><option value="scheduled">Scheduled</option><option value="published">Published</option></select></label></div>
        {draftError && <p className={studio.warning} role="alert">{draftError}</p>}
        {localDrafts.length > 0 && <section className={studio.catalogueSection} aria-label="Browser webinar drafts"><h2>Continue on this browser</h2><div className={styles.webinarGrid}>{localDrafts.map((r) => <article className={styles.webinarCard} key={r.documentId}><div className={styles.webinarTop}><span className={styles.cardIcon}><ManagementIcon area="webinars" /></span><span className={styles.status}>Browser draft</span></div><h2>{r.document.title || "Untitled webinar"}</h2><p>{r.document.shortDescription || "Your local working copy. No live webinar has been changed."}</p><p className={studio.help}>Planned: {r.document.publication.replace("-", " ")} · {r.document.access === "vip" ? "VIP" : "Free"}</p><Link className={studio.secondary} href={`/admin/webinars/${encodeURIComponent(r.documentId)}`} prefetch={false}>Continue editing</Link></article>)}</div></section>}
        <section className={studio.catalogueSection} aria-label="Published webinar catalogue" aria-busy={loading}>
          <h2>Published catalogue</h2>
          {loading ? <p className={styles.empty} role="status">Loading webinars…</p> : error ? <ManagementState error={error} onRetry={() => setAttempt((value) => value + 1)} /> : sorted.length ? (
            <div className={styles.webinarGrid}>
              {sorted.map((webinar, index) => {
                const slug = managementText(webinar, ["slug"]);
                const title = managementText(webinar, ["title", "name"]) || "Untitled webinar";
                const release = managementText(webinar, ["scheduled_release_at", "release_at"]);
                const scheduled = Boolean(release && new Date(release).getTime() > now);
                const tier = managementText(webinar, ["access_tier"]);
                return <article className={styles.webinarCard} key={managementText(webinar, ["id", "slug"]) || index}>
                  <div className={styles.webinarTop}><span className={styles.cardIcon}><ManagementIcon area="webinars" /></span><span className={styles.status}>{scheduled ? "Scheduled release" : "Published"}</span></div>
                  <h2>{title}</h2>
                  <p>{managementText(webinar, ["short_description", "description", "summary"]) || "Open the learner view to explore this webinar."}</p>
                  <dl className={styles.webinarDetails}><div><dt>Access</dt><dd>{tier.toLowerCase() === "vip" ? "VIP" : tier.toLowerCase() === "free" ? "Free" : tier || "Not specified"}</dd></div><div><dt>Release</dt><dd>{release ? managementDate(release) : "Not specified"}</dd></div></dl>
                  <div className={studio.catalogueActions}>{managementText(webinar, ["id"]) && <Link href={`/admin/webinars/${encodeURIComponent(managementText(webinar, ["id"]))}`} prefetch={false} className={studio.primary} aria-label={`Open editor: ${title}`}>{slug === "post-workout-nutrition" ? "Review protected webinar" : "Open editor"}</Link>}
                  {slug && !scheduled ? <Link href={`/vip-webinars/${encodeURIComponent(slug)}`} prefetch={false} className={studio.secondary} aria-label={`Open learner view: ${title}`}>Learner view</Link> : <p className={styles.secondary}>{scheduled ? "Learner link is scheduled." : "Learner link unavailable."}</p>}</div>
                </article>;
              })}
            </div>
          ) : <div className={`${styles.panel} ${styles.empty}`}><h2>{webinars.length ? "No matching webinars" : "No published webinars"}</h2><p>{webinars.length ? "Try a different title or filter. Draft and coming-soon states currently apply to browser copies only." : "Published catalogue entries will appear here when available."}</p></div>}
        </section>
      </div>
    </main>
  );
}
