const dates = [
  ["Onboarding", "2026-12-31", "31 December 2026"],
  ["Training starts", "2027-01-01", "1 January 2027"],
  ["Challenge finishes", "2027-02-11", "11 February 2027"],
] as const;

export default function ChallengeDates() {
  return (
    <dl className="grid gap-2 rounded-2xl border border-[#c7dcff] bg-linear-to-br from-[#f7faff] to-[#e8f1ff] p-4 text-sm text-[#0b1930] shadow-[inset_0_1px_white,0_6px_16px_-12px_#1157d877]">
      {dates.map(([label, iso, day]) => (
        <div key={iso} className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <dt className="font-semibold text-[#104cae]">{label}</dt>
          <dd className="font-bold"><time dateTime={iso}>{day}</time></dd>
        </div>
      ))}
    </dl>
  );
}
