"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lessons } from "@/app/vip-webinars/_components/blueprintCourse";

type Lesson = {
  lesson: number; views: number; attempts: number; submissions: number;
  passes: number; video: number | null; last_activity: string;
};
type Observation = {
  lesson: number; kind: string; slot: number | null;
  correct: number | null; total: number | null; occurred_at: string;
};
type Activity = { lessons: Lesson[]; history: Observation[]; count: number };
const labels: Record<string, string> = {
  opened: "Lesson opened", quizOpen: "Quiz opened", submitted: "Quiz submitted",
  completed: "Lesson completed", manual: "Play", autoplay: "Autoplay", quarter: "25% watched",
  half: "50% watched", threeQuarters: "75% watched", complete: "100% watched", error: "Playback error",
};
function describe(event: Observation) {
  if (event.kind === "submitted" && event.total !== null) {
    return "Quiz submitted · " + event.correct + "/" + event.total +
      (event.correct === event.total ? " · Passed" : " · Retry needed");
  }
  return (event.slot ? "Video " + event.slot + " · " : "") + labels[event.kind];
}
const when = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dubai", dateStyle: "medium", timeStyle: "medium",
});

export default function ParticipantActivity({ client, participant, source, sections }: {
  client: SupabaseClient; participant: string; source: string; sections: number;
}) {
  const [offset, setOffset] = useState<number | null>(null);
  const [data, setData] = useState<Activity | null>(null);
  const [failed, setFailed] = useState(false);
  function show(page: number | null) {
    setData(null);
    setFailed(false);
    setOffset(page);
  }
  useEffect(() => {
    if (offset === null) return;
    const controller = new AbortController();
    async function load() {
      const { data } = await client.auth.getSession();
      if (!data.session) throw Error();
      const response = await fetch("/api/admin/webinars/registrations", {
        method: "POST", cache: "no-store", signal: controller.signal,
        headers: { Authorization: "Bearer " + data.session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ search: "", offset: 0, participant, source, historyOffset: offset }),
      });
      if (!response.ok) throw Error();
      const result = await response.json();
      if (!result.activity || result.directory.rows[0]?.id !== participant) throw Error();
      if (!controller.signal.aborted) setData(result.activity);
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [client, offset, participant, source]);

  const link = "py-2 font-semibold text-blue-800 underline disabled:text-slate-400";
  return <>
    <button type="button" aria-expanded={offset !== null} className={link}
      onClick={() => show(offset === null ? 0 : null)}>
      {offset === null ? "View lesson activity" : "Close lesson activity"}
    </button>
    {offset !== null && <div className="rounded-lg bg-slate-50 p-3">
      <p>Saved progress covers the whole course. Optional activity covers the last 30 days with consent.
        A dash means no observation. Video percentages show the highest milestone in one viewing.</p>
      {failed ? <p role="alert">Activity unavailable. Close and reopen to retry.</p>
        : !data ? <p role="status">Loading lesson activity…</p> : <>
        <ol className="my-3 divide-y divide-slate-200">
          {lessons.map((lesson, index) => {
            const row = data.lessons.find(item => item.lesson === index + 1);
            return <li key={lesson.id} className="py-2">
              <strong>{index + 1}. {lesson.label}</strong> · {index < sections ? "Completed" : "Incomplete"}
              <p>Views {row?.views ?? "—"} · Lesson video {row?.video == null ? "—" : row.video ? row.video + "%" : "Started"}
                {" · "}Quiz opens {row?.attempts ?? "—"} · Submissions {row?.submissions ?? "—"} · Passes {row?.passes ?? "—"}</p>
            </li>;
          })}
        </ol>
        <h4 className="font-bold">Activity history · {data.count}</h4>
        {!data.count && <p>No consented events recorded for this period.</p>}
        <ol className="max-h-80 overflow-y-auto">
          {data.history.map((item, i) => <li key={i} className="border-b border-slate-200 py-2">
            <time dateTime={item.occurred_at}>{when.format(new Date(item.occurred_at))}</time>
            {" · Lesson "}{item.lesson} · {describe(item)}
          </li>)}
        </ol>
        {data.count > 50 && <div className="flex gap-4">
          <button type="button" className={link} disabled={!offset} onClick={() => show(offset - 50)}>Newer activity</button>
          <button type="button" className={link} disabled={offset + 50 >= data.count} onClick={() => show(offset + 50)}>Older activity</button>
        </div>}
      </>}
    </div>}
  </>;
}
