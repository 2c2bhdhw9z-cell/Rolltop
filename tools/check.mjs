// node tools/check.mjs [app ...]: forbidden browser storage, native dialogs, and types.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
const root = new URL('..', import.meta.url).pathname; const want = process.argv.slice(2); let bad = 0;
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const rules = [[/\b(localStorage|sessionStorage|indexedDB)\b/, 'browser storage is not allowed: use files, store() or useSetting()'], [/\bcaches\.(open|match)/, 'the cache API is not allowed'], [/document\.cookie/, 'cookies are not allowed'], [/(?<![\w.$])(alert|confirm|prompt)\(/, 'use os.toast / os.confirm / os.prompt'], [/window\.(alert|confirm|prompt)\(/, 'use os.toast / os.confirm / os.prompt']];
const mine = (p) => !want.length || want.some((a) => p.includes(`web/apps/${a}/`));
for (const p of walk(join(root, 'web'))) {
  const rel = relative(root, p); if (!/\.(tsx?|css)$/.test(p) || !mine(rel)) continue;
  readFileSync(p, 'utf8').split('\n').forEach((line, i) => { if (/check-ignore/.test(line)) return; for (const [re, why] of rules) if ((!why.startsWith('use os.') || rel.includes('web/apps/')) && re.test(line.replace(/\/\/.*$/, '').replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g, '""'))) { bad++; console.log(`${rel}:${i + 1}: ${why}`); } });
  if (/\.css$/.test(p) && rel.includes('web/apps/')) { const id = rel.split('/')[2]; const css = readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); if (!css.includes(`.app-${id}`)) { bad++; console.log(`${rel}: selectors must start with .app-${id}`); } }
}
const t = spawnSync(join(root, 'node_modules/.bin/tsc'), ['-p', root, '--pretty', 'false'], { encoding: 'utf8' });
const lines = t.stdout.split('\n').filter((l) => /error TS/.test(l) && mine(l)); lines.slice(0, 60).forEach((l) => console.log(l)); bad += lines.length;
console.log(bad ? `${bad} problems` : 'Clean'); process.exit(bad ? 1 : 0);
