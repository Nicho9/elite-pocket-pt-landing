// Retired consultation-only account endpoint. Stale clients cannot create Auth users.
export async function POST(){
  return Response.json({error:'Consultations no longer require an account. Reopen your original invitation to complete registration.'},{status:410,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
}
