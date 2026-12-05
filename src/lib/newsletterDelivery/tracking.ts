import { createHash } from 'node:crypto';
import { parse, serialize, type DefaultTreeAdapterMap } from 'parse5';

export const NEWSLETTER_ORIGIN = 'https://www.elitepocketpt.com';
export const DELIVERY_TOKEN = '__NL_DELIVERY_TOKEN__';
export const UNSUBSCRIBE_TOKEN = '__NL_UNSUBSCRIBE_TOKEN__';
export type RegisteredLink = { id: string; destination: string; category: string };
type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');

/** Categories are reporting labels, never a tracking eligibility allowlist. */
export function destinationCategory(url: URL) {
  const host = url.hostname.toLowerCase();
  if (host === 'apps.apple.com' || host === 'itunes.apple.com') return 'apple_app_store';
  if (host === 'play.google.com') return 'google_play';
  if (/(^|\.)instagram\.com$/.test(host)) return 'instagram';
  if (/(^|\.)(facebook\.com|fb\.com)$/.test(host)) return 'facebook';
  if (/(^|\.)youtube\.com$/.test(host) || host === 'youtu.be') return 'youtube';
  if (/(^|\.)calendly\.com$/.test(host)) return 'booking';
  if (/(^|\.)elitepocketpt\.com$/.test(host)) return /webinar/i.test(url.pathname) ? 'webinar' : 'eppt_website';
  return 'external';
}
export function eligibleDestination(raw: string): URL | null {
  // Exclude controls, credentials, non-public addresses and capability-bearing links.
  if (raw !== raw.trim() || /[\u0000-\u0020\u007f]/.test(raw) || raw.length > 8192) return null;
  let url: URL; try { url = new URL(raw); } catch { return null; }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!host.includes('.') || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || host.startsWith('[') || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return null;
  let path: string; try { path = decodeURIComponent(url.pathname).toLowerCase(); } catch { return null; }
  if (/(^|\/)(auth|login|logout|sign-in|signin|signout|reset[^/]*|password[^/]*|verify|verification|unsubscribe|optout|opt-out|account|private|invite[^/]*|invitation[^/]*|reports?|report-access)(\/|$)/.test(path)) return null;
  if (/\/api\/newsletter\/(click|open|t|unsubscribe)(\/|$)/.test(path)) return null; // no double wrapping
  if (/\/consultations?\/(invite|register|report|access|session)/.test(path) || /supabase\.(co|in)$/.test(host)) return null;
  // Link capabilities may occur in query strings or fragments. Offers' public code values are allowed.
  const sensitive = /^(access_token|refresh_token|token|jwt|signature|sig|secret|key|api_key|password|email|recipient|invitation|invite|session|session_id|report_token|code_verifier|auth_code)$/i;
  for (const key of url.searchParams.keys()) if (sensitive.test(key)) return null;
  if (/(access_token|refresh_token|token|jwt|signature|secret|password|session)=/i.test(url.hash)) return null;
  return url;
}

/** Parse the entire authoritative rendered document, changing hrefs only. Image src is untouched. */
export function registerNewsletterLinks(html: string) {
  const document = parse(html);
  const links = new Map<string, RegisteredLink>();
  function walk(node: Node) {
    if ('tagName' in node && node.tagName === 'a') {
      const element = node as Element;
      const href = element.attrs.find(a => a.name === 'href');
      if (href && !element.attrs.some(a => a.name === 'data-no-track')) {
        const url = eligibleDestination(href.value);
        if (url) {
          // Preserve the decoded original spelling, query order, regional path and fragment.
          const destination = href.value, id = digest(destination);
          links.set(id, { id, destination, category: destinationCategory(url) });
          href.value = `${NEWSLETTER_ORIGIN}/api/newsletter/t/${DELIVERY_TOKEN}/c/${id}`;
        }
      }
    }
    if ('childNodes' in node) for (const child of node.childNodes) walk(child);
  }
  walk(document);
  return { html: serialize(document), links: [...links.values()] };
}
