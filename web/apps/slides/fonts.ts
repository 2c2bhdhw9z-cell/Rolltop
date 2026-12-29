// Fonts for slides. The rules are added once, the files are only fetched when a slide uses them.
import bigLatin from '@fontsource-variable/big-shoulders-display/files/big-shoulders-display-latin-wght-normal.woff2';
import bigExt from '@fontsource-variable/big-shoulders-display/files/big-shoulders-display-latin-ext-wght-normal.woff2';
import newsLatin from '@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2';
import newsExt from '@fontsource-variable/newsreader/files/newsreader-latin-ext-opsz-normal.woff2';
import newsItalic from '@fontsource-variable/newsreader/files/newsreader-latin-opsz-italic.woff2';
import newsItalicExt from '@fontsource-variable/newsreader/files/newsreader-latin-ext-opsz-italic.woff2';
import bricoLatin from '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-standard-normal.woff2';
import bricoExt from '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-ext-standard-normal.woff2';
import slab400 from '@fontsource/zilla-slab/files/zilla-slab-latin-400-normal.woff2';
import slab400i from '@fontsource/zilla-slab/files/zilla-slab-latin-400-italic.woff2';
import slab700 from '@fontsource/zilla-slab/files/zilla-slab-latin-700-normal.woff2';
import slab700i from '@fontsource/zilla-slab/files/zilla-slab-latin-700-italic.woff2';
import slab400x from '@fontsource/zilla-slab/files/zilla-slab-latin-ext-400-normal.woff2';
import slab700x from '@fontsource/zilla-slab/files/zilla-slab-latin-ext-700-normal.woff2';
import nextLatin from '@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2';
import nextItalic from '@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-italic.woff2';
import nextExt from '@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-ext-wght-normal.woff2';
import monoLatin from '@fontsource-variable/atkinson-hyperlegible-mono/files/atkinson-hyperlegible-mono-latin-wght-normal.woff2';
import monoExt from '@fontsource-variable/atkinson-hyperlegible-mono/files/atkinson-hyperlegible-mono-latin-ext-wght-normal.woff2';

const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0300-0304,U+0308-0309,U+0323,U+1E9E,U+2000-200B,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2032-2033,U+2039-203A,U+2044,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215';
const EXT = 'U+0100-0130,U+0132-0151,U+0154-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9D,U+1E9F-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
export type FontId = 'slab' | 'next' | 'mono' | 'big' | 'news' | 'brico';
interface Face { url: string; weight: string; italic?: boolean; ext?: boolean; stretch?: string }
interface Family { name: string; label: string; stack: string; faces: Face[]; /** The nearest font on most computers, for PowerPoint. */ office: string }
export const FONTS: Record<FontId, Family> = {
  slab: { name: 'RT Slab', label: 'Zilla Slab', stack: "'RT Slab','Zilla Slab',Rockwell,Georgia,serif", office: 'Rockwell', faces: [{ url: slab400, weight: '100 550' }, { url: slab400i, weight: '100 550', italic: true }, { url: slab700, weight: '551 900' }, { url: slab700i, weight: '551 900', italic: true }, { url: slab400x, weight: '100 550', ext: true }, { url: slab700x, weight: '551 900', ext: true }] },
  next: { name: 'RT Next', label: 'Atkinson Hyperlegible', stack: "'RT Next','Atkinson Hyperlegible Next Variable',system-ui,sans-serif", office: 'Calibri', faces: [{ url: nextLatin, weight: '200 800' }, { url: nextItalic, weight: '200 800', italic: true }, { url: nextExt, weight: '200 800', ext: true }] },
  mono: { name: 'RT Mono', label: 'Atkinson Mono', stack: "'RT Mono','Atkinson Hyperlegible Mono Variable',ui-monospace,Consolas,monospace", office: 'Consolas', faces: [{ url: monoLatin, weight: '200 800' }, { url: monoExt, weight: '200 800', ext: true }] },
  big: { name: 'RT Big', label: 'Big Shoulders', stack: "'RT Big',Impact,'Arial Narrow',sans-serif", office: 'Impact', faces: [{ url: bigLatin, weight: '100 900' }, { url: bigExt, weight: '100 900', ext: true }] },
  news: { name: 'RT News', label: 'Newsreader', stack: "'RT News',Georgia,'Times New Roman',serif", office: 'Georgia', faces: [{ url: newsLatin, weight: '200 800' }, { url: newsItalic, weight: '200 800', italic: true }, { url: newsExt, weight: '200 800', ext: true }, { url: newsItalicExt, weight: '200 800', italic: true, ext: true }] },
  brico: { name: 'RT Brico', label: 'Bricolage Grotesque', stack: "'RT Brico','Arial Narrow',system-ui,sans-serif", office: 'Arial', faces: [{ url: bricoLatin, weight: '200 800', stretch: '75% 100%' }, { url: bricoExt, weight: '200 800', ext: true, stretch: '75% 100%' }] },
};
export const fontIds = Object.keys(FONTS) as FontId[];
const rule = (f: Family, a: Face, src: string) => `@font-face{font-family:'${f.name}';src:url(${src}) format('woff2');font-weight:${a.weight};font-style:${a.italic ? 'italic' : 'normal'};${a.stretch ? `font-stretch:${a.stretch};` : ''}font-display:block;unicode-range:${a.ext ? EXT : LATIN}}`;
/** Rules that point at this desk. For the app, the audience window and printing. */
export const fontRules = () => fontIds.flatMap((id) => FONTS[id].faces.map((a) => rule(FONTS[id], a, new URL(a.url, location.href).href))).join('\n');

const cache = new Map<string, Promise<string>>();
export const toDataUrl = (blob: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
const dataUrl = (url: string) => { let p = cache.get(url); if (!p) cache.set(url, (p = fetch(url).then((r) => { if (!r.ok) throw new Error('A font could not be read.'); return r.blob(); }).then(toDataUrl).then((s) => s.replace(/^data:[^;,]*/, 'data:font/woff2')))); return p; };
/** Rules with the font files inside, only for the families and letters that `html` uses. */
export async function embeddedFontRules(html: string): Promise<string> {
  const ext = /[\u0100-\u0130\u0132-\u0151\u0154-\u02BA\u1E00-\u1EFF\u20A0-\u20AB\u20AD-\u20C0]/.test(html); const italic = /italic|<em/.test(html); const out: string[] = [];
  for (const id of fontIds) { const f = FONTS[id]; if (!html.includes(f.name)) continue; for (const a of f.faces) { if ((a.ext && !ext) || (a.italic && !italic)) continue; out.push(rule(f, a, await dataUrl(a.url))); } }
  return out.join('\n');
}
