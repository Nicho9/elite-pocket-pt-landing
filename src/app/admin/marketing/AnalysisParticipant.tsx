import { useEffect, useRef, useState } from "react";
import { dayLabel, displayValue, goals, nextDay, summary, type Diary, type Profile } from "@/lib/analysis/diary";
import AssessmentReport from "../../48-hour-analysis/diary/AssessmentReport";

export type Participant = {
  id: string;
  name: string;
  email: string;
  registered: string;
  started: boolean;
  complete: boolean[];
  submitted: string | null;
  delivery: "Failed" | "Delivered" | "Accepted" | "Pending" | "Not queued";
};
export type Assessment = Pick<Diary, "complete" | "entries" | "report" | "submitted"> & { profile: Profile };

export function ParticipantRow({ row, open }: { row: Participant; open: () => void }) {
  const days = row.complete.filter(Boolean).length;
  const colour = row.delivery === "Failed" ? "bg-red-50 text-red-800"
    : row.delivery === "Delivered" ? "bg-emerald-50 text-emerald-800"
    : row.delivery === "Not queued" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-900";
  return <tr className="grid grid-cols-2 gap-3 border-t border-slate-200 py-4 text-sm md:table-row [&>td]:md:px-3 [&>td]:md:py-4">
    <th scope="row" className="col-span-2 min-w-0 text-left md:w-[30%] md:px-3 md:py-4">
      <button type="button" onClick={open} className="cursor-pointer text-left font-semibold wrap-anywhere text-blue-700 hover:underline">{row.name}</button>
      <span className="block font-normal wrap-anywhere text-slate-600">{row.email}</span>
    </th>
    <td><span className="block text-xs text-slate-500 md:hidden">Registered</span>
      <time dateTime={row.registered}>{new Date(row.registered).toLocaleDateString("en-GB", {
        day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dubai",
      })}</time>
    </td>
    <td><span className="block text-xs text-slate-500 md:hidden">Diary progress</span>
      {days ? days + " of 2 complete" : row.started ? "In progress" : "Not started"}
      <span aria-hidden="true" className="mt-1.5 flex max-w-24 gap-1">
        {row.complete.map((done, i) => <span key={i} className={"h-1 w-1/2 rounded-full " + (done ? "bg-blue-600" : "bg-slate-200")} />)}
      </span>
    </td>
    <td><span className="block text-xs text-slate-500 md:hidden">Submission</span>{row.submitted ? "Submitted" : "Not submitted"}</td>
    <td><span className="mb-1 block text-xs text-slate-500 md:hidden">Report delivery</span>
      <span className={"inline-block rounded-full px-2.5 py-1 text-xs font-semibold " + colour}>{row.delivery}</span>
    </td>
    <td className="col-span-2 md:text-right">
      <button type="button" onClick={open} aria-label={"View assessment for " + row.name}
        className="min-h-10 cursor-pointer rounded-lg border border-blue-200 px-3 font-semibold whitespace-nowrap text-blue-700 hover:bg-blue-50">View →</button>
    </td>
  </tr>;
}

function ProfileDetails({ profile: p }: { profile: Profile }) {
  const fields = [
    ["Age", p.age], ["Sex", p.sex], ["Height", p.heightCm + " cm"], ["Weight", p.weightKg + " kg"],
    ["Primary goal", goals[p.goal]], ["Typical activity", p.dailyActivity.replaceAll("_", " ")],
    ["Training sessions per week", p.sessionsPerWeek], ["Time zone", p.zone],
  ];
  return <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
    {fields.map(([label, value]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-1 font-semibold capitalize">{value}</dd>
    </div>)}
  </dl>;
}

function DiaryDays({ data, food }: { data: Assessment; food: boolean }) {
  return <div className="grid gap-4">{[0, 1].map(day => {
    const totals = summary(data.entries, day);
    return <section key={day} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">Day {day + 1} · {dayLabel(nextDay(data.profile.start, day))}</h3>
        <span className="text-xs text-slate-500">{data.complete[day] ? "Day complete" : "Day incomplete"}</span>
      </div>
      {food ? totals.food.length ? <>
        <p className="mt-2 text-sm font-medium text-blue-800">{totals.kcal} kcal · {totals.protein} g protein · {totals.carbs} g carbs · {totals.fat} g fat{totals.fibre !== null && " · " + totals.fibre + " g fibre"}</p>
        {totals.food.map(meal => <div key={meal.id} className="mt-4 border-t border-slate-200 pt-3">
          <h4 className="font-semibold">{meal.time} · {meal.meal}{meal.mealName && " · " + meal.mealName}</h4>
          {meal.items.map((item, i) => <div key={i} className="mt-2 flex items-start justify-between gap-3 text-sm">
            <div>{item.food_name} · {item.portion}
              <div className="text-xs text-slate-500">{item.protein_g} g protein · {item.carbs_g} g carbs · {item.fats_g} g fat{item.fiber_g !== null && " · " + item.fiber_g + " g fibre"}</div>
            </div>
            <strong className="shrink-0">{displayValue(item.calories)} kcal</strong>
          </div>)}
        </div>)}
      </> : <p className="mt-2 text-sm text-slate-500">No food logged.</p>
      : totals.exercise.length ? totals.exercise.map(workout => <div key={workout.id} className="mt-4 border-t border-slate-200 pt-3">
        <h4 className="font-semibold">{workout.time} · {workout.title}</h4>
        <p className="mt-1 text-sm text-blue-800">{workout.minutes} min · Effort {workout.rpe}/10</p>
        {workout.details && <p className="mt-2 text-sm whitespace-pre-wrap">{workout.details}</p>}
      </div>) : <p className="mt-2 text-sm text-slate-500">No exercise logged.</p>}
    </section>;
  })}</div>;
}

const views = ["Profile", "Food diary", "Exercise diary", "Report"] as const;

export default function AnalysisParticipant({ participant, data, failed, close }: {
  participant: Participant; data: Assessment | null; failed: boolean; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<typeof views[number]>("Profile");
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} aria-labelledby="participant-name" onClose={close}
    className="fixed inset-0 m-auto max-h-[92dvh] w-[94vw] max-w-4xl overflow-y-auto overscroll-contain rounded-2xl bg-slate-50 text-slate-900 shadow-xl backdrop:bg-slate-950/60">
    <div className="sticky top-0 z-10 border-b border-slate-200 bg-white p-4 sm:px-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 wrap-anywhere">
          <h2 id="participant-name" className="text-xl font-bold">{participant.name}</h2>
          <p className="text-sm text-slate-600">{participant.email}</p>
        </div>
        <button type="button" className="min-h-10 cursor-pointer rounded-lg bg-slate-100 px-3 text-sm font-semibold" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      {data && <div className="mt-4 grid grid-cols-2 gap-1.5 sm:flex">
        {views.map(option => <button key={option} type="button" aria-pressed={view === option}
          onClick={() => { setView(option); dialog.current?.scrollTo(0, 0); }}
          className="min-h-10 cursor-pointer rounded-lg bg-slate-100 px-3 text-sm font-semibold aria-pressed:bg-blue-700 aria-pressed:text-white">{option}</button>)}
      </div>}
    </div>
    <div className="p-3 wrap-anywhere sm:p-6">
      {failed ? <p role="alert">This assessment is unavailable. Close and refresh to check access.</p>
        : !data ? <p role="status">Loading assessment…</p>
        : view === "Profile" ? <ProfileDetails profile={data.profile} />
        : view === "Report" ? data.report ? <AssessmentReport report={data.report} />
          : <p>{data.submitted ? "Report pending." : "The participant has not submitted both days yet."}</p>
        : <DiaryDays data={data} food={view === "Food diary"} />}
    </div>
  </dialog>;
}
