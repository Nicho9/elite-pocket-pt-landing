export function POST() {
  return Response.json({ error: "Enrolment is closed." },
    { status: 410, headers: { "Cache-Control": "no-store" } });
}
