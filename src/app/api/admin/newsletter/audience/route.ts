import { requireNewsletterAdmin } from '../auth';
import { serviceClient, json, readObject } from '@/lib/newsletterDelivery/service';
import { validateAudienceFilters, validateAudienceSort, isNewsletterAudience } from '@/lib/newsletterAudience';
async function handle(request: Request, save: boolean) {
  const admin = await requireNewsletterAdmin(request, { routeName: 'newsletter-audience' });
  if ('error' in admin) return admin.error;
  let filters, audience: string | null = null, offset = 0, sort;
  try {
    if (save) filters = validateAudienceFilters((await readObject(request,4096)).filters);
    else {
      const url = new URL(request.url);
      audience = url.searchParams.get('audience');
      if (audience !== null && !isNewsletterAudience(audience)) throw new Error('audience');
      if (audience !== null && url.searchParams.has('filters')) throw new Error('ambiguous selection');
      filters = validateAudienceFilters(JSON.parse(url.searchParams.get('filters') || '{}'));
      offset = Number(url.searchParams.get('offset') || 0);
      if (url.searchParams.has('sort')) sort = validateAudienceSort(url.searchParams.get('sort'));
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > 2147483647) throw new Error('page');
    }
  } catch { return json({ success:false, error:'Invalid audience filters or page.' },400); }
  try {
  const { data, error } = await serviceClient().rpc(save ? 'newsletter_save_audience_v1' : 'newsletter_directory_v1', save ? { p_filters:filters } : { p:{ ...(audience ? {audience,offset} : { filters,offset }), ...(sort ? {sort} : {}) } });
  if (error || data === null) return json({ success:false, error:'Audience information is unavailable. Your selection has not been broadened.' },503);
  // An older database silently ignores unknown top-level sort parameters. Never
  // label its email-ordered page as a successfully sorted audience.
  if (!save && sort && (data.sort !== sort || data.registrationDateFilters !== true)) return json({ success:false, error:'Audience sorting and date filters require the database update.' },503);
  return json(save ? {success:true, audience:data} : {success:true, directory:data});
  } catch { return json({success:false,error:'Audience information is unavailable. Your selection has not been broadened.'},503); }
}
export const GET = (request: Request) => handle(request,false);
export const POST = (request: Request) => handle(request,true);
