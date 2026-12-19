import { z } from 'zod';
import { sections } from './contracts.mjs';

const text = (min, max) => z.string().trim().min(min).max(max).refine(v => !/[\x00-\x08\x0b-\x1f\x7f]/.test(v));
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => {
  const d = new Date(`${v}T00:00:00Z`); return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
});
const paidRange = (from, to) => !from && !to || !!from && !!to && from <= to &&
  !from.startsWith('0000') && Date.parse(to) - Date.parse(from) <= 365 * 86400000;
export const readInput = z.object({
  sections: z.array(z.enum(sections)).min(1).max(sections.length).refine(v => new Set(v).size === v.length).default(sections),
  traffic_period_days: z.union([z.literal(7), z.literal(14), z.literal(30)]).default(30),
  paid_platform: z.enum(['all', 'meta', 'apple', 'google']).optional(),
  paid_from: date.optional(), paid_to: date.optional(),
  paid_compare_from: date.optional(), paid_compare_to: date.optional(),
  paid_campaign: z.string().regex(/^campaign_[a-f0-9]{20}$/).optional(),
  paid_adset: z.string().regex(/^adset_[a-f0-9]{20}$/).optional(),
  paid_page: z.number().int().min(1).max(4000).optional(),
  acquisition_from: date.optional(), acquisition_to: date.optional(),
}).strict().refine(v => !!v.acquisition_from === !!v.acquisition_to && (!v.acquisition_from || v.acquisition_from <= v.acquisition_to), 'Supply both acquisition dates in order')
  .refine(v => v.sections.includes('paid_advertising') || !Object.keys(v).some(k => k.startsWith('paid_')), 'Select paid_advertising')
  .refine(v => paidRange(v.paid_from, v.paid_to) && paidRange(v.paid_compare_from, v.paid_compare_to),
    'Supply each paid date pair in order, up to 366 inclusive days')
  .refine(v => (!v.paid_adset || v.paid_campaign) && (!v.paid_campaign || !['apple', 'google'].includes(v.paid_platform)),
    'Use the returned Meta campaign and ad set references in order');
export const submitInput = z.object({
  idempotency_key: z.uuid(), title: text(5, 120), recommendation: text(10, 2000),
  supporting_evidence: z.array(z.object({ report_id: z.uuid(), section: z.enum(sections),
    metric_path: z.string().min(2).max(240).regex(/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/),
  }).strict().refine(r => r.section !== 'paid_advertising' ||
    /^\/sources\/(0|[1-9]\d?)\/data\/metrics\/(0|[1-9]\d?)\/value$/.test(r.metric_path),
    'Cite a paid measurement value')).min(1).max(12),
  commercial_rationale: text(10, 2000), proposed_action: text(10, 2000),
  priority: z.enum(['Low', 'Medium', 'High']), success_measurement: text(10, 1000),
}).strict();
export const reviewInput = z.object({ id: z.uuid(), expected_version: z.number().int().positive(),
  status: z.enum(['New', 'Reviewed', 'Accepted', 'Dismissed']), request_id: z.uuid(),
}).strict();
