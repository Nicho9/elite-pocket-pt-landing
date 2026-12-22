// Fail before reading any identity, invitation, payment or verification data.
export function POST() {
  return Response.json({ error: "VIP payment invitations are unavailable." },
    { status: 410, headers: { "Cache-Control": "no-store" } });
}
