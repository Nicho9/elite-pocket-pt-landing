// The original free webinar is closed. Existing learners still use the access
// and content routes with their original session.
export async function POST() {
  return Response.json(
    { success: false, error: "Registration for this webinar has closed." },
    { status: 410 },
  );
}
