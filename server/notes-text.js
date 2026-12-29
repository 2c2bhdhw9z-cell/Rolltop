// What a note's Markdown says about other notes: links, tags, headings, tasks. Used by the server (renaming
// rewrites links) and by the Notes app (backlinks, map, search). Plain JavaScript without any imports.

/** Same length as the text, but code and front matter are blanked out so that nothing in them counts. */
export function mask(text) {
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  let out = ''; let fence = null; let first = true;
  const lines = text.split('\n'); let front = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; let r = l;
    if (first && i === 0 && l.trim() === '---' && lines.slice(1, 60).some((x) => x.trim() === '---')) { front = true; r = blank(l); }
    else if (front) { r = blank(l); if (l.trim() === '---') front = false; }
    else if (fence) { r = blank(l); const m = /^\s{0,3}(`{3,}|~{3,})\s*$/.exec(l); if (m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = null; }
    else { const m = /^\s*(?:[-*+>]\s+)*(`{3,}|~{3,})/.exec(l); if (m) { fence = m[1]; r = blank(l); } else if (l.includes('`')) r = l.replace(/(`+)(?!`)(.*?[^`])\1(?!`)/g, blank); }
    out += (i ? '\n' : '') + r;
  }
  return out;
}
const WIKI = /(!?)\[\[([^[\]|#\n]*)(?:#([^[\]|\n]*))?(?:\|([^[\]\n]*))?\]\]/g;
const TAG = /(^|[\s(,;:>])#([\p{L}\p{N}_][\p{L}\p{N}_/-]*)/gmu;
const MDLINK = /(!?)\[([^\]\n]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
export const isTag = (t) => /[^\d/_-]/.test(t); // #123 is a number, not a tag

/** links: [{ from, to, target, heading, alias, embed }], from and to are the place of `target` only. */
export function linksIn(text, masked = mask(text)) {
  const out = []; let m; WIKI.lastIndex = 0;
  while ((m = WIKI.exec(masked))) { if (!m[2].trim() && !m[3]) continue; const from = m.index + m[1].length + 2; out.push({ at: m.index, end: m.index + m[0].length, from, to: from + m[2].length, target: m[2].trim(), heading: m[3]?.trim() || '', alias: m[4]?.trim() || '', embed: !!m[1], wiki: true }); }
  if (masked.includes('.md')) { MDLINK.lastIndex = 0; while ((m = MDLINK.exec(masked))) { if (m[1] || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(m[3]) || !/\.md(#.*)?$/i.test(m[3])) continue; const from = m.index + m[0].indexOf(m[3], m[2].length + 3); let t = m[3].replace(/#.*$/, ''); const to = from + t.length; try { t = decodeURIComponent(t); } catch { /* keep it as it is */ } out.push({ at: m.index, end: m.index + m[0].length, from, to, target: t, heading: '', alias: m[2], embed: false, wiki: false }); } }
  return out;
}
export function tagsIn(text, masked = mask(text)) {
  const out = []; let m; TAG.lastIndex = 0;
  while ((m = TAG.exec(masked))) { const tag = m[2].replace(/[/-]+$/, ''); if (tag && isTag(tag)) { const from = m.index + m[1].length; out.push({ from, to: from + 1 + tag.length, tag }); } }
  const f = /^---\n([\s\S]*?)\n---/.exec(text);
  if (f) { const l = /^tags:[ \t]*(.*(?:\n[ \t]*-.*)*)/m.exec(f[1]); if (l) for (const t of l[1].replace(/[[\]"'#]/g, ' ').split(/[\n,\s]+-?\s*/)) if (t && isTag(t)) out.push({ from: 0, to: 0, tag: t }); }
  return out;
}

/** Finds the note a link means. notes: [{ id, path }] with path like "Folder/Name" (inside /Notes, no ".md"). */
export function resolver(notes) {
  const byPath = new Map(); const byName = new Map(); const key = (s) => s.normalize('NFC').toLowerCase();
  for (const n of notes) { const p = key(n.path); byPath.set(p, n); const s = p.slice(p.lastIndexOf('/') + 1); const l = byName.get(s); if (l) l.push(n); else byName.set(s, [n]); }
  const folder = (p) => key(p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
  for (const l of byName.values()) if (l.length > 1) l.sort((a, b) => a.path.split('/').length - b.path.split('/').length || (a.path < b.path ? -1 : 1));
  return (target, fromPath = '') => {
    let t = key(target.trim()).replace(/\.md$/, '').replace(/^\.\//, ''); if (!t) return null; const here = folder(fromPath);
    if (t.startsWith('../')) { let base = here.split('/').filter(Boolean); while (t.startsWith('../')) { base = base.slice(0, -1); t = t.slice(3); } t = [...base, t].join('/'); if (byPath.has(t)) return byPath.get(t); }
    if (t.startsWith('/')) t = t.replace(/^\/(notes\/)?/, '');
    if (t.includes('/')) { const hit = byPath.get(t) || byPath.get(here + t); if (hit) return hit; t = t.slice(t.lastIndexOf('/') + 1); }
    const l = byName.get(t); if (!l) return null; return l.length === 1 ? l[0] : l.find((n) => folder(n.path) === here) || l[0];
  };
}
/** The shortest way to write a link to `note` so that it means that note and no other. */
export const shortest = (note, resolve, fromPath) => { const s = note.path.slice(note.path.lastIndexOf('/') + 1); return resolve(s, fromPath)?.id === note.id ? s : note.path; };

/** Links in `text` that meant `id` before and mean something else now are written again. null when nothing changes. */
export function relink(text, { id, before, after, now, pathBefore, pathAfter }) {
  let out = text; const all = linksIn(text).filter((l) => l.target).sort((a, b) => b.from - a.from); let n = 0;
  for (const l of all) {
    if (before(l.target, pathBefore)?.id !== id || after(l.target, pathAfter)?.id === id) continue;
    const name = shortest(now, after, pathAfter); const say = l.wiki ? name : encodeURI(`${name === now.path && name.includes('/') ? `/Notes/${name}` : name}.md`).replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'));
    out = out.slice(0, l.from) + say + out.slice(l.to); n++;
  }
  return n ? { text: out, count: n } : null;
}
