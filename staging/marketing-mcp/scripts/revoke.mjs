import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { openDatabase, transaction, audit } from '../src/store.mjs';

const config = JSON.parse(readFileSync(new URL('../.local/config.json', import.meta.url), 'utf8'));
const pool = openDatabase(config.database);
try {
  const count = await transaction(pool, async db => {
    const result = await db.query('UPDATE mcp.grants SET revoked_at=now() WHERE revoked_at IS NULL');
    await db.query('DELETE FROM mcp.consent');
    await audit(db, randomUUID(), 'operator_revoke_all', 'revoked', { subject: 'staging-owner' });
    return result.rowCount;
  });
  console.log(`Revoked ${count} staging grants and pending consent requests.`);
} finally { await pool.end(); }
