import { randomUUID } from 'node:crypto';
import { readInput, submitInput } from './validation.mjs';
import { createReportingAdapter } from './reporting.mjs';
import { READ, SUBMIT, hash, bearer, equalSecret, canonicalHash, json, errorResponse, readBody } from './gateway-security.mjs';

export function createGateway(config, store, { traffic = async () => { throw new Error('traffic_unavailable'); } } = {}) {
  return async request => {
    const requestId = randomUUID();
    const reject = async (error, status) => {
      const audit = await store.audit({ p_request_id: requestId, p_event: 'gateway', p_outcome: 'denied' });
      return audit.error ? errorResponse(audit.error) : json({ error }, status);
    };
    try {
      const url = new URL(request.url);
      if (url.origin !== config.origin || url.pathname !== '/api/internal/marketing-director' || url.search ||
        (request.headers.get('host') && request.headers.get('host') !== new URL(config.origin).host) || request.headers.has('origin')) return await reject('invalid_origin', 403);
      if (request.method !== 'POST') return await reject('method_not_allowed', 405);
      if (!equalSecret(request.headers.get('x-eppt-mcp-gateway-key'), config.gatewayKeyHash)) return await reject('invalid_gateway', 401);
      const token = bearer(request);
      if (!token) return await reject('invalid_token', 401);
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return await reject('invalid_request', 415);
      let body;
      try { body = JSON.parse(await readBody(request)); } catch (e) { if (e.message === 'body_too_large') throw e; return await reject('invalid_request', 400); }
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => !['operation', 'input'].includes(k)) ||
        !['authenticate', 'get_marketing_report', 'submit_marketing_recommendation'].includes(body.operation)) return await reject('invalid_request', 400);
      const authArgs = { p_hash: hash(token), p_client: config.clientId, p_resource: config.resource, p_request_id: requestId };
      const scope = body.operation === 'get_marketing_report' ? READ : body.operation === 'submit_marketing_recommendation' ? SUBMIT : null;
      const auth = await store.authenticate({ ...authArgs, p_scope: scope });
      if (auth.error) return errorResponse(auth.error);
      if (body.operation === 'authenticate') {
        if (body.input !== undefined) return await reject('invalid_request', 400);
        return json({ scopes: auth.scopes }); // No token hashes, owner identity or grant records leave the backend.
      }
      const parsed = (scope === READ ? readInput : submitInput).safeParse(body.input);
      if (!parsed.success) return await reject('invalid_request', 400);
      if (scope === READ) {
        const report = await createReportingAdapter({ environment: config.environment ?? 'production', traffic,
          paid: args => store.paid(args),
          queryContract: async (section, { from = null, to = null, account = null } = {}) => {
            const r = await store.source({ ...authArgs, p_section: section, p_from: from, p_to: to, p_account: account });
            if (r.error) throw new Error('source_unavailable');
            return r.data;
          },
        })(parsed.data);
        // Rechecks live authorization after provider reads, then snapshot + audit commit together.
        const saved = await store.commitReport({ ...authArgs, p_report: report });
        return saved.error ? errorResponse(saved.error) : json(report);
      }
      const { idempotency_key, ...payload } = parsed.data;
      const result = await store.submit({ ...authArgs, p_key: idempotency_key, p_payload: payload, p_payload_hash: canonicalHash(payload) });
      return result.error ? errorResponse(result.error) : json({ ...result, environment: config.environment ?? 'production' });
    } catch (error) {
      if (error.message === 'body_too_large') {
        try { return await reject('body_too_large', 413); } catch { /* Fail closed if audit fails. */ }
      }
      // No raw exception, URL, credential or recommendation body in logs/responses.
      return json({ error: 'service_unavailable' }, 503);
    }
  };
}
