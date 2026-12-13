import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { hash } from '../src/app.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const local = `${root}.local`;
const database = 'eppt_marketing_mcp_staging';
mkdirSync(local, { recursive: true, mode: 0o700 });
if (existsSync(`${local}/config.json`)) throw new Error('Local configuration already exists; refusing to overwrite credentials or data');
// Capture the Keychain result in memory only. Never print it or put it in argv.
const password = execFileSync('/usr/bin/security', ['find-generic-password', '-s',
  'elite-pocket-pt-organic-staging-db', '-a', 'nicho', '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const adminConfig = { host: '127.0.0.1', port: 55432, user: 'nicho', password, database: 'postgres' };
const admin = new pg.Client(adminConfig);
await admin.connect();
let target;
try {
  const directory = (await admin.query('SHOW data_directory')).rows[0].data_directory;
  if (directory !== `${process.env.HOME}/eppt-organic-staging/db`) throw new Error('Wrong PostgreSQL cluster');
  const exists = await admin.query('SELECT datname FROM pg_database WHERE datname=$1', [database]);
  const role = await admin.query("SELECT rolname FROM pg_roles WHERE rolname='eppt_mcp_runtime'");
  const dbPassword = randomBytes(32).toString('hex');
  // Values are generated hex, never caller-provided SQL fragments.
  if (exists.rowCount !== role.rowCount) throw new Error('Incomplete database/role pair; inspect manually');
  if (exists.rowCount) {
    target = new pg.Client({ ...adminConfig, database });
    await target.connect();
    const tables = await target.query("SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND c.relkind IN ('r','v','m','f','p')");
    if (tables.rowCount) throw new Error('Existing database has objects; refusing to overwrite');
    await admin.query(`ALTER ROLE eppt_mcp_runtime PASSWORD '${dbPassword}'`);
  } else {
    await admin.query(`CREATE ROLE eppt_mcp_runtime LOGIN PASSWORD '${dbPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION CONNECTION LIMIT 8`);
    await admin.query(`CREATE DATABASE ${database} TEMPLATE template0`);
    target = new pg.Client({ ...adminConfig, database });
    await target.connect();
  }
  await admin.query(`REVOKE ALL ON DATABASE ${database} FROM PUBLIC`);
  await admin.query(`GRANT CONNECT ON DATABASE ${database} TO eppt_mcp_runtime`);
  await target.query('REVOKE ALL ON SCHEMA public FROM PUBLIC');
  await target.query(readFileSync(`${root}schema.sql`, 'utf8'));
  const ownerSecret = randomBytes(32).toString('base64url'), clientSecret = randomBytes(32).toString('base64url');
  const config = { origin: 'https://localhost:8789', clientId: 'eppt-marketing-staging',
    redirectUris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
    ownerSecretHash: hash(ownerSecret), clientSecretHash: hash(clientSecret),
    database: { host: '127.0.0.1', port: 55432, database, user: 'eppt_mcp_runtime', password: dbPassword } };
  writeFileSync(`${local}/config.json`, JSON.stringify(config, null, 2), { mode: 0o600, flag: 'wx' });
  writeFileSync(`${local}/owner-credentials.json`, JSON.stringify({ clientId: config.clientId, clientSecret, ownerSecret }, null, 2), { mode: 0o600, flag: 'wx' });
  execFileSync('/usr/bin/openssl', ['req', '-x509', '-newkey', 'rsa:3072', '-sha256', '-nodes', '-days', '30',
    '-keyout', `${local}/server-key.pem`, '-out', `${local}/server-cert.pem`, '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-addext', 'extendedKeyUsage=serverAuth'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
  execFileSync('/bin/chmod', ['600', `${local}/server-key.pem`, `${local}/server-cert.pem`]);
  console.log('Created separate MCP staging database, restricted runtime role and private local credentials.');
  console.log('Prepared local HTTPS endpoint: https://localhost:8789/mcp');
} finally { await target?.end(); await admin.end(); }
