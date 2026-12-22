"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { coachingRequest } from "@/lib/vipCoaching/client";
import { useCoachingState, useCoachingScroll } from "@/lib/vipCoaching/useCoachingState";
import type { CoachingClient, CoachingPage, CoachingUser } from "@/lib/vipCoaching/types";
import ManagementIcon from "../_components/ManagementIcon";
import styles from "../_components/Management.module.css";
import local from "./VipClients.module.css";

type Result<T> = { key: string; data?: CoachingPage<T>; error?: string };
const message = (error: unknown) => error instanceof Error ? error.message : "Unable to load personal coaching.";

function Pagination({ page, hasMore, disabled, onPage }: { page: number; hasMore: boolean; disabled: boolean; onPage: (page: number) => void }) {
  return <div className={`${styles.pagination} ${local.pagination}`}>
    <button className={styles.button} disabled={disabled || page === 1} onClick={() => onPage(page - 1)}>Previous</button>
    <span>Page {page}</span>
    <button className={styles.button} disabled={disabled || !hasMore} onClick={() => onPage(page + 1)}>Next</button>
  </div>;
}

export default function VipClientDirectory({ client, owner }: { client: SupabaseClient; owner: string }) {
  const [page, setPage] = useCoachingState(owner, "directory:page", 1);
  const [revision, setRevision] = useCoachingState(owner, "directory:revision", 0);
  const [directory, setDirectory] = useCoachingState<Result<CoachingClient> | undefined>(owner, "directory:data", undefined);
  const [draft, setDraft] = useCoachingState(owner, "directory:input", "");
  const [search, setSearch] = useCoachingState(owner, "directory:search", { query: "", page: 1 });
  const [results, setResults] = useCoachingState<Result<CoachingUser> | undefined>(owner, "directory:results", undefined);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<CoachingClient | null>(null);
  const confirmation = useRef<HTMLElement>(null);
  const removeButton = useRef<HTMLButtonElement | null>(null);
  const directoryHeading = useRef<HTMLHeadingElement>(null);
  const directoryKey = `${page}:${revision}`;
  const searchKey = JSON.stringify([search.query, search.page, revision]);
  const currentDirectory = directory?.key === directoryKey ? directory : undefined;
  const currentResults = results?.key === searchKey ? results : undefined;
  useCoachingScroll(owner, "directory", !!currentDirectory?.data);

  useEffect(() => {
    if (removing) confirmation.current?.focus();
    else if (removeButton.current) {
      if (removeButton.current.isConnected) removeButton.current.focus();
      else directoryHeading.current?.focus();
    }
  }, [removing]);

  useEffect(() => {
    const controller = new AbortController();
    coachingRequest<CoachingPage<CoachingClient>>(client, `?page=${page}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setDirectory({ key: directoryKey, data }); })
      .catch((error) => { if (!controller.signal.aborted) setDirectory({ key: directoryKey, error: message(error) }); });
    return () => controller.abort();
  }, [client, page, directoryKey, setDirectory]);

  useEffect(() => {
    if (!search.query) return;
    const controller = new AbortController();
    coachingRequest<CoachingPage<CoachingUser>>(client, `/users?q=${encodeURIComponent(search.query)}&page=${search.page}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResults({ key: searchKey, data }); })
      .catch((error) => { if (!controller.signal.aborted) setResults({ key: searchKey, error: message(error) }); });
    return () => controller.abort();
  }, [client, search.query, search.page, searchKey, setResults]);

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    if (draft.trim().length < 2) { setError("Enter at least 2 characters to search."); return; }
    setError(""); setSearch({ query: draft.trim(), page: 1 }); setRevision((value) => value + 1);
  }

  async function designate(user: CoachingUser) {
    setBusy(true); setError(""); setNotice("");
    try {
      await coachingRequest(client, "", { method: "POST", body: JSON.stringify({ userId: user.user_id }) });
      setPage(1); setRevision((value) => value + 1);
      setNotice(`${user.full_name || user.email} is now a personal coaching client.`);
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!removing) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await coachingRequest(client, `/${removing.user_id}`, { method: "DELETE" });
      setNotice(`Personal coaching designation removed for ${removing.full_name || removing.email}.`);
      setRemoving(null); setPage(1); setRevision((value) => value + 1);
    } catch (error) { setError(message(error)); }
    finally { setBusy(false); }
  }

  return <main className={styles.workspace}><div className={styles.container}>
    <div className={styles.pageHeading}><div>
      <p className={styles.eyebrow}>Individual coaching</p><h1>VIP Clients</h1>
      <Link className={styles.button} href="/admin/vip-clients/applications">Applications and places</Link>
      <p className={styles.intro}>Manage personal coaching clients and open their programming pages.</p>
    </div></div>
    <p className={styles.notice}>Personal coaching is separate from VIP app access and subscriptions.</p>
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    {error && !removing && <p className={local.error} role="alert">{error}</p>}

    <section className={`${styles.panel} ${local.section}`} aria-labelledby="add-client-title">
      <div className={styles.panelHeading}><h2 id="add-client-title">Add VIP Client</h2></div>
      <div className={local.inset}>
        <form className={styles.toolbar} onSubmit={submitSearch}>
          <label className={styles.search}>Search existing users by name or email
            <input type="search" value={draft} maxLength={100} disabled={busy} onChange={(event) => setDraft(event.target.value)} placeholder="Name or email" />
          </label>
          <button className={styles.button} type="submit" disabled={busy || draft.trim().length < 2}>Search users</button>
        </form>
        {!search.query && <p className={styles.secondary}>Find an existing Elite Pocket PT user to designate for personal coaching.</p>}
        {search.query && !currentResults && <p role="status">Searching users…</p>}
        {currentResults?.error && <p className={local.error} role="alert">{currentResults.error} <button className={styles.button} onClick={() => setRevision((value) => value + 1)}>Retry search</button></p>}
        {currentResults?.data && <>
          {!currentResults.data.items.length && <p>No users found for “{search.query}”.</p>}
          <ul className={local.results} aria-label="User search results">{currentResults.data.items.map((user) => <li key={user.user_id}>
            <div><strong className={styles.clientName}>{user.full_name || "Unnamed user"}</strong><span className={styles.secondary}>{user.email}</span></div>
            {user.is_designated ? <span className={styles.status}>Already designated</span> : <button className={styles.button} disabled={busy} onClick={() => designate(user)} aria-label={`Add ${user.full_name || user.email} as VIP client`}>Add VIP Client</button>}
          </li>)}</ul>
          <Pagination page={search.page} hasMore={currentResults.data.hasMore} disabled={busy} onPage={(page) => setSearch((value) => ({ ...value, page }))} />
        </>}
      </div>
    </section>

    <section className={styles.panel} aria-labelledby="coaching-directory-title">
      <div className={styles.panelHeading}><h2 id="coaching-directory-title" ref={directoryHeading} tabIndex={-1}>Coaching client directory</h2>
        {currentDirectory?.data && <span>{currentDirectory.data.items.length} on this page</span>}
      </div>
      {!currentDirectory && <p className={styles.empty} role="status">Loading coaching clients…</p>}
      {currentDirectory?.error && <div className={styles.empty} role="alert"><p>{currentDirectory.error}</p><button className={styles.button} onClick={() => setRevision((value) => value + 1)}>Try again</button></div>}
      {currentDirectory?.data && <>
        {!currentDirectory.data.items.length ? <div className={styles.coachingEmpty}>
          <span className={styles.coachingEmptyIcon}><ManagementIcon area="vip" /></span>
          <h3>{page === 1 ? "No personal coaching clients yet" : "No clients on this page"}</h3>
          <p>Use the search above to add an existing user.</p>
        </div> : <div className={styles.tableScroll}><table className={styles.table}>
          <thead><tr><th scope="col">Client</th><th scope="col">Programming</th><th scope="col">Designation</th></tr></thead>
          <tbody>{currentDirectory.data.items.map((user) => <tr key={user.user_id}>
            <th scope="row"><span className={styles.clientName}>{user.full_name || "Unnamed user"}</span><span className={styles.secondary}>{user.email}</span></th>
            <td data-label="Programming"><Link className={styles.textLink} href={`/admin/vip-clients/${user.user_id}`}>Open programming<span className={styles.srOnly}> for {user.full_name || user.email}</span></Link></td>
            <td data-label="Designation"><button className={styles.button} disabled={busy} onClick={(event) => { removeButton.current = event.currentTarget; setError(""); setRemoving(user); }} aria-label={`Remove personal coaching for ${user.full_name || user.email}`}>Remove designation</button></td>
          </tr>)}</tbody>
        </table></div>}
        <Pagination page={page} hasMore={currentDirectory.data.hasMore} disabled={busy} onPage={setPage} />
      </>}
    </section>
    {removing && <section className={local.confirm} role="region" ref={confirmation} tabIndex={-1} aria-labelledby="remove-title">
      <h2 id="remove-title">Remove personal coaching for {removing.full_name || removing.email}?</h2>
      <p>Their account, programmes and historical records will remain available.</p>
      {error && <p className={local.error} role="alert">{error}</p>}
      <div className={local.actions}><button className={styles.button} disabled={busy} onClick={remove}>Confirm removal</button><button className={styles.button} disabled={busy} onClick={() => setRemoving(null)}>Cancel</button></div>
    </section>}
  </div></main>;
}
