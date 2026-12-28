"use client";
import { useState } from "react";
import AnalysisParticipant, {
  type Assessment,
  type Participant,
  ParticipantRow,
} from "./AnalysisParticipant";
import { reportFeedback, useReportSection } from "./useReportSection";
export const analysisUrl = "/api/admin/marketing/analysis";
function ParticipantDetails({ row, getToken, close }: {
  row: Participant;
  getToken: () => Promise<string>;
  close: () => void;
}) {
  const detail = useReportSection<Assessment>(analysisUrl + "?id=" + row.id, getToken, true);
  return <AnalysisParticipant participant={row} data={detail.data} failed={detail.failed} close={close} />;
}

function AnalysisParticipants({ getToken, revision }: { getToken: () => Promise<string>; revision: number }) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Participant | null>(null);
  const list = useReportSection<{ rows: Participant[]; more: boolean }>(
    analysisUrl + "?page=" + page,
    getToken,
    true,
    revision,
  );
  const data = list.selectionChanged || list.failed ? null : list.data;
  return (
    <div id="analysis-participants" className="mt-6 border-t border-slate-200 pt-5">
      <h3 className="text-lg font-semibold">Participants</h3>
      {list.failed
        ? (
          <p role="alert" className="mt-2 text-sm">
            Unable to load participants.{" "}
            <button onClick={list.refresh} className="font-semibold text-blue-700">Retry</button>
          </p>
        )
        : !data
        ? <p role="status" className="mt-2 text-sm">Loading participants…</p>
        : data.rows.length === 0
        ? <p className="mt-2 text-sm text-slate-500">No participants to show.</p>
        : (
          <table aria-label="48-hour analysis participants" className="mt-3 block w-full text-left md:table">
            <thead className="sr-only bg-slate-50 text-xs font-semibold text-slate-600 md:not-sr-only">
              <tr>
                {[
                  "Name and email",
                  "Registered (Dubai)",
                  "Diary progress",
                  "Submission",
                  "Report delivery",
                  "Details",
                ].map((label) => <th key={label} scope="col" className="px-3 py-3">{label}</th>)}
              </tr>
            </thead>
            <tbody className="block md:table-row-group">
              {data.rows.map((row) => (
                <ParticipantRow
                  key={row.id}
                  row={row}
                  open={() => setSelected(row)}
                />
              ))}
            </tbody>
          </table>
        )}
      {(page > 1 || data?.more) && (
        <div className="mt-3 flex items-center justify-end gap-3 text-sm">
          <button
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
            className="min-h-10 font-semibold text-blue-700 disabled:text-slate-400"
          >
            Previous
          </button>
          Page {page}
          <button
            disabled={!data?.more}
            onClick={() => setPage(page + 1)}
            className="min-h-10 font-semibold text-blue-700 disabled:text-slate-400"
          >
            Next
          </button>
        </div>
      )}
      {selected && (
        <ParticipantDetails
          key={selected.id}
          row={selected}
          getToken={getToken}
          close={() => setSelected(null)}
        />
      )}
    </div>
  );
}

export default function AnalysisPanel(
  { analysis, getBusinessToken, revision }: {
    analysis: ReturnType<typeof useReportSection<Record<string, number>>>;
    getBusinessToken: () => Promise<string>;
    revision: number;
  },
) {
  return (
    <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-xl font-bold">48-hour analysis</h2>
      <p className="mt-1 text-sm text-slate-600">
        Diaries opened in the last 30 days. Delivery requires a signed provider event.
      </p>
      {analysis.data && (
        <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {[
            ["registrations", "Registrations"],
            ["completed", "Submitted diaries"],
            ["accepted", "Reports accepted"],
            ["delivered", "Reports delivered"],
            ["failed", "Reports needing review"],
            ["converted", "Matched purchases"],
          ].map(([key, label]) => (
            <div className="rounded-lg bg-slate-50 p-3" key={key}>
              <dt className="text-sm text-slate-600">
                <a href="#analysis-participants" className="text-blue-700">{label}</a>
              </dt>
              <dd className="mt-2 text-2xl font-semibold">{analysis.data?.[key] ?? "—"}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="mt-3 text-xs text-slate-600">
        Purchases count consenting diaries with a matching first non-refunded purchase after submission in
        main-project commercial reporting. Independent guest orders are outside this match. A match does not
        establish causation.
      </p>
      {reportFeedback(analysis, "48-hour analysis")}
      {analysis.failed && <button onClick={analysis.refresh}>Retry</button>}
      <AnalysisParticipants getToken={getBusinessToken} revision={revision} />
    </section>
  );
}
