import { newsletterRpc, workerAuthorized, json, serviceError } from '@/lib/newsletterDelivery/service';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  if (!workerAuthorized(request)) return json({ error: 'unauthorized' }, 401);
  try {
    const health = await newsletterRpc()('health');
    const overdue = health.enabled && (!health.last_finished_at || Date.now() - Date.parse(String(health.last_finished_at)) > 600000);
    const healthy = !overdue && !health.uncertain && Number(health.failures_last_hour || 0) < 5 && !health.expired_leases && !health.overdue && !health.last_error;
    return json({ ...health, healthy, worker_overdue: !!overdue }, healthy ? 200 : 503);
  } catch (e) { return serviceError(e); }
}
