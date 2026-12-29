// Bundles the desk. node tools/build.mjs [--release] [--apps=notes,files] [--out=dist]
import { build } from 'esbuild';
import { readdirSync, existsSync, rmSync, mkdirSync, writeFileSync, readFileSync, cpSync, renameSync } from 'node:fs';
import { join, resolve, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const release = process.argv.includes('--release');
const out = resolve(root, arg('out') || 'dist'); const tmp = `${out}.new`;
const only = arg('apps')?.split(',').filter(Boolean);
const appsDir = join(root, 'web/apps');
let ids = existsSync(appsDir) ? readdirSync(appsDir).filter((d) => existsSync(join(appsDir, d, 'manifest.ts')) && existsSync(join(appsDir, d, 'index.tsx'))).sort() : [];
if (only) ids = ids.filter((i) => only.includes(i));
const left = [];

const options = (list) => {
  const css = (id) => readdirSync(join(appsDir, id), { recursive: true }).filter((f) => String(f).endsWith('.css')).map((f) => join(appsDir, id, String(f)));
  return {
    absWorkingDir: root, entryPoints: { main: 'web/main.tsx' }, outdir: tmp, bundle: true, format: 'esm', splitting: true, metafile: true, minify: release, sourcemap: release ? false : 'inline',
    target: ['chrome111', 'firefox113', 'safari16.4'], jsx: 'automatic', entryNames: '[name]-[hash]', chunkNames: 'c/[name]-[hash]', assetNames: 'a/[name]-[hash]', logLevel: 'silent', publicPath: '/',
    define: { 'process.env.NODE_ENV': release ? '"production"' : '"development"' }, alias: { '@rt/sdk': join(root, 'web/sdk/index.ts'), '@rt/kit': join(root, 'web/kit/index.ts'), '@rt/shell': join(root, 'web/shell') },
    loader: { '.woff2': 'file', '.woff': 'file', '.svg': 'file', '.png': 'file', '.jpg': 'file', '.webp': 'file', '.wav': 'file', '.mp3': 'file', '.wasm': 'file', '.md': 'text', '.txt': 'text' },
    plugins: [{
      name: 'rolltop', setup(b) {
        b.onResolve({ filter: /^rt:apps$/ }, () => ({ path: 'apps', namespace: 'rt' }));
        b.onLoad({ filter: /^apps$/, namespace: 'rt' }, () => ({ resolveDir: root, loader: 'ts', contents: `${list.map((id, i) => `import m${i} from './web/apps/${id}/manifest.ts';`).join('\n')}\nimport 'rt:app-css';\nexport const apps = [${list.map((id, i) => `{ ...m${i}, load: () => import('./web/apps/${id}/index.tsx') }`).join(',\n')}];` }));
        // esbuild does not load css of lazy chunks by itself, so the css of all apps goes into the main sheet.
        b.onResolve({ filter: /^rt:app-css$/ }, () => ({ path: 'css', namespace: 'rt' }));
        b.onLoad({ filter: /^css$/, namespace: 'rt' }, () => ({ resolveDir: root, loader: 'css', contents: list.flatMap(css).map((f) => `@import ${JSON.stringify(f)};`).join('\n') }));
        b.onResolve({ filter: /\.css$/ }, (a) => (a.importer.startsWith(appsDir + sep) && a.kind === 'import-statement' && a.path.startsWith('.') ? { path: 'none', namespace: 'rt-none' } : undefined));
        b.onLoad({ filter: /.*/, namespace: 'rt-none' }, () => ({ contents: '', loader: 'js' }));
        // import url from 'worker:./engine.ts' gives the address of a bundled worker.
        b.onResolve({ filter: /^worker:/ }, (a) => ({ path: join(a.resolveDir, a.path.slice(7)), namespace: 'worker' }));
        b.onLoad({ filter: /.*/, namespace: 'worker' }, async (a) => { const r = await build({ entryPoints: [a.path], bundle: true, format: 'iife', minify: release, write: false, absWorkingDir: root, target: ['chrome111', 'safari16.4'], alias: { '@rt/sdk': join(root, 'web/sdk/index.ts') } }); return { contents: r.outputFiles[0].text, loader: 'file', watchFiles: [a.path] }; });
      },
    }],
  };
};
const show = (errors) => errors.slice(0, 12).forEach((e) => console.error(`${e.location ? `${e.location.file}:${e.location.line}:${e.location.column}: ` : ''}${e.text}`));
let result;
for (let list = ids; ;) {
  rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  try { result = await build(options(list)); ids = list; break; } catch (e) {
    const errors = e.errors || []; if (!errors.length) throw e;
    const bad = new Set(errors.map((x) => /web\/apps\/([^/]+)\//.exec((x.location?.file || '').split(sep).join('/'))?.[1]).filter(Boolean));
    show(errors);
    if (!bad.size || (only && only.length === 1 && bad.has(only[0]))) process.exit(1);
    left.push(...bad); console.error(`Left out for now because they do not compile: ${[...bad].join(', ')}`); list = list.filter((i) => !bad.has(i));
  }
}
const files = Object.entries(result.metafile.outputs); const main = files.find(([, o]) => o.entryPoint === 'web/main.tsx');
const url = (p) => `/${relative(tmp, join(root, p)).split(sep).join('/')}`;
let html = readFileSync(join(root, 'web/index.html'), 'utf8');
html = html.replace('<!--css-->', main[1].cssBundle ? `<link rel="stylesheet" href="${url(main[1].cssBundle)}">` : '').replace('<!--js-->', `<script type="module" src="${url(main[0])}"></script>`);
writeFileSync(join(tmp, 'index.html'), html);
if (existsSync(join(root, 'web/public'))) cpSync(join(root, 'web/public'), tmp, { recursive: true });
// Tables, fonts and decoders that pdf.js fetches when a PDF needs them.
if (ids.includes('reader')) for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) { const from = join(root, 'node_modules/pdfjs-dist', d); if (existsSync(from)) cpSync(from, join(tmp, 'pdfjs', d), { recursive: true }); }
rmSync(out, { recursive: true, force: true }); renameSync(tmp, out);
console.log(`Built ${ids.length} apps${left.length ? ` (left out: ${left.join(', ')})` : ''}`);
if (left.length && process.argv.includes('--strict')) process.exit(1);
