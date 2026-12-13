import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { resolve, dirname, relative } from 'node:path';
import { assertIsolatedEnvironment } from '../lib/config.mjs';
assertIsolatedEnvironment(process.env);
const root = realpathSync(new URL('..', import.meta.url));
const allowed = ['@modelcontextprotocol/sdk', 'zod'];
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json')));
if (Object.keys(pkg.dependencies).some(k => !allowed.includes(k))) throw new Error('Unexpected transport dependency');
for (const folder of ['api', 'lib', 'scripts']) for (const file of readdirSync(resolve(root, folder))) {
  if (!file.endsWith('.mjs')) continue;
  const path = resolve(root, folder, file), source = readFileSync(path, 'utf8');
  for (const [, target] of source.matchAll(/(?:from\s*|import\s*\()['"]([^'"]+)['"]/g)) {
    if (target.startsWith('.')) {
      if (relative(root, realpathSync(resolve(dirname(path), target))).startsWith('..')) throw new Error('Import escapes isolated deployment');
    } else if (!target.startsWith('node:') && !allowed.some(name => target === name || target.startsWith(name + '/'))) throw new Error('Unexpected import');
  }
}
console.log('Isolated MCP imports, dependency allowlist and environment guard passed.');
