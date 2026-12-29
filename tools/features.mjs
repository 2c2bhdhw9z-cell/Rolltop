// Writes FEATURES.md from qa/features/*.json. Only lines a second agent approved get in.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const root = new URL('..', import.meta.url).pathname; const dir = join(root, 'qa/features'); const parts = new Map(); let n = 0; const count = {};
const order = JSON.parse(readFileSync(join(dir, '_order.json'), 'utf8'));
for (const f of readdirSync(dir).filter((x) => x.endsWith('.json') && !x.startsWith('_')).sort()) {
  let list; try { list = JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch (e) { console.error(`${f}: ${e.message}`); process.exitCode = 1; continue; }
  for (const x of list) { count[x.status] = (count[x.status] || 0) + 1; if (x.status !== 'approved') continue; if (!parts.has(x.part)) parts.set(x.part, []); parts.get(x.part).push(x); n++; }
}
const rank = (p) => { const i = order.indexOf(p); return i < 0 ? 999 : i; };
const text = [...parts].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0])).map(([p, l]) => `## ${p}\n\n${l.map((x) => `- ${x.feature}: ${x.how.replace(/\s*\n\s*/g, ' ')}`).join('\n')}\n`).join('\n');
writeFileSync(join(root, 'FEATURES.md'), `# What Rolltop can do\n\n${n} features in ${parts.size} parts. Every line was tried with real clicks by an agent who did not build it.\nSign in with a new account, or press "Try the demo desk".\n\n${text}`);
console.log(`${n} approved in ${parts.size} parts. All lines: ${JSON.stringify(count)}`);
