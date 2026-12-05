import { buildNewsletterEmailHtml, formatNewsletterBodyHtmlForEmail } from '../newsletterHtml';
import { DELIVERY_TOKEN, UNSUBSCRIBE_TOKEN, NEWSLETTER_ORIGIN, digest, registerNewsletterLinks } from './tracking';
export const rendererVersion = 'newsletter-next-v1';
export type ApprovedDraft = { id: string; subject: string; body: string; preview_text: string | null; updated_date: string; status: string; target_audience: string[] };
export function approveNewsletterRendering(draft: ApprovedDraft, kind: 'production' | 'test') {
  const rendered = buildNewsletterEmailHtml({
    title: 'Elite Pocket PT Newsletter', previewText: draft.preview_text || '',
    bodyHtml: formatNewsletterBodyHtmlForEmail(draft.body),
    noticeHtml: kind === 'test' ? '<p style="padding:14px 16px;background:#eff6ff;color:#1d4ed8;font-weight:700;">TEST NEWSLETTER — delivery and engagement are excluded from campaign results.</p>' : '',
    footerHtml: `<div style="margin-top:28px;padding-top:18px;border-top:1px solid #e5e7eb;font-size:13px;line-height:1.6;color:#6b7280;">Elite Pocket PT<br>You receive this newsletter through your newsletter subscription. <a href="${NEWSLETTER_ORIGIN}/api/newsletter/unsubscribe/${UNSUBSCRIBE_TOKEN}">Unsubscribe</a></div>`,
    trackingPixelHtml: `<img src="${NEWSLETTER_ORIGIN}/api/newsletter/t/${DELIVERY_TOKEN}/o" width="1" height="1" alt="" style="display:none;height:1px;width:1px;border:0;" />`,
  });
  const compiled = registerNewsletterLinks(rendered);
  return { template_html: compiled.html, content_hash: digest(compiled.html), links: compiled.links, renderer_version: rendererVersion };
}
export function deliveryPayload(delivery: { id: string; email: string; tracking_token: string; unsubscribe_token: string }, campaign: { id: string; kind: string; subject: string; template_html: string }) {
  const html = campaign.template_html.replaceAll(DELIVERY_TOKEN, delivery.tracking_token).replaceAll(UNSUBSCRIBE_TOKEN, delivery.unsubscribe_token);
  return {
    from: 'Elite Pocket PT <hello@elitepocketpt.com>', to: delivery.email,
    subject: `${campaign.kind === 'test' ? '[TEST] ' : ''}${campaign.subject}`, html,
    headers: { 'List-Unsubscribe': `<${NEWSLETTER_ORIGIN}/api/newsletter/unsubscribe/${delivery.unsubscribe_token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    tags: [{ name: 'newsletter_delivery_id', value: delivery.id }, { name: 'newsletter_campaign_id', value: campaign.id }, { name: 'newsletter_environment', value: campaign.kind }],
  };
}
