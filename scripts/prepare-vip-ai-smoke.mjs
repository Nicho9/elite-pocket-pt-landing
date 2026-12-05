// Local source preparation only: no network, environment loading or deployment.
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.argv.includes('--help')) {
  console.log('node scripts/prepare-vip-ai-smoke.mjs\nCreates a clean local application copy; prints its path. A SHA-256 manifest is saved beside it. Does not deploy or read dotenv/secret values.');
  process.exit(0);
}
if (process.argv.length > 2) throw new Error('No arguments are required.');
const source = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const projectFile = join(source, '.vercel/project.json');
const project = JSON.parse(readFileSync(projectFile, 'utf8'));
if (project.projectName !== 'elite-pocket-pt-landing' || project.projectId !== 'prj_Y9UdFtSmJKFiN6VuMYdbqQjZdQiA') throw new Error('Unexpected linked Vercel project; stop and review the project metadata.');
const files = ['package.json', 'package-lock.json', 'next.config.ts', 'next-env.d.ts', 'tsconfig.json', 'postcss.config.mjs', 'eslint.config.mjs'];
for (const file of [...files, 'src', 'public']) if (!existsSync(join(source, file))) throw new Error(`Missing application input: ${file}`);
const destination = mkdtempSync(join(tmpdir(), 'vip-ai-smoke-'));
const manifest = [];
const excluded = name => name.startsWith('.env') || ['.git', '.vercel', 'node_modules', '.next', '.DS_Store'].includes(name);
function copyTree(path) {
  const rel = relative(source, path);
  if (excluded(basename(path))) return;
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) throw new Error(`Review symbolic link before preparing deployment: ${rel}`);
  if (stat.isDirectory()) {
    mkdirSync(join(destination, rel), { recursive: true });
    for (const child of readdirSync(path).sort()) copyTree(join(path, child));
    return;
  }
  if (!stat.isFile()) throw new Error(`Unsupported source input: ${rel}`);
  const data = readFileSync(path);
  manifest.push({ path: rel, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') });
  writeFileSync(join(destination, rel), data, { mode: stat.mode & 0o777 });
}
for (const file of [...files, 'src', 'public']) copyTree(join(source, file));
mkdirSync(join(destination, '.vercel'));
writeFileSync(join(destination, '.vercel/project.json'), JSON.stringify({ projectId: project.projectId, orgId: project.orgId, projectName: project.projectName }) + '\n', { mode: 0o600 });
writeFileSync(`${destination}.manifest.json`, JSON.stringify({ source, destination, project: project.projectName, createdAt: new Date().toISOString(), files: manifest }, null, 2) + '\n', { mode: 0o600 });
// Only the path goes to stdout so it can safely be assigned by the shell.
console.log(destination);
