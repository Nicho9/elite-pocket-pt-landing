import pg from 'pg';

export function openDatabase(config) {
  if (config.host !== '127.0.0.1' || config.port !== 55432 ||
      config.database !== 'eppt_marketing_mcp_staging' || config.user !== 'eppt_mcp_runtime') {
    throw new Error('Only the isolated local MCP staging database is allowed');
  }
  return new pg.Pool({ ...config, max: 4, connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 10000, statement_timeout: 5000, application_name: 'eppt-mcp-staging' });
}

export async function transaction(pool, fn) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const result = await fn(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}

export async function audit(db, requestId, event, outcome, context = {}) {
  await db.query(`INSERT INTO mcp.audit(request_id,event,outcome,subject,grant_id,draft_id)
    VALUES($1,$2,$3,$4,$5,$6)`, [requestId, event, outcome,
    context.subject ?? null, context.grant_id ?? null, context.draft_id ?? null]);
}

export async function rateLimit(db, bucket, maximum, seconds) {
  const { rows } = await db.query(`INSERT INTO mcp.limits(bucket,window_id,count)
    VALUES($1,floor(extract(epoch FROM clock_timestamp())/$2)::bigint,1)
    ON CONFLICT(bucket,window_id) DO UPDATE SET count=mcp.limits.count+1 RETURNING count`, [bucket, seconds]);
  return rows[0].count <= maximum;
}
