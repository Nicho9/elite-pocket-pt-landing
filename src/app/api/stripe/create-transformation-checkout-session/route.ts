// Archived cohort. Do not parse registration data or forward stale clients.
export function POST() {
  return Response.json({success:false, error:"This programme has ended."},
    {status:410, headers:{"Cache-Control":"no-store"}});
}
