// Comma separated values, as other programs write them.
/** Finds what separates the columns: the sign that gives the most even rows. */
export function findDelimiter(text: string): string {
  let best = ',', top = -1; const head = text.slice(0, 20000);
  for (const d of [',', ';', '\t', '|']) { const rows = parseCsv(head, d).slice(0, 20); if (!rows.length) continue; const n = rows[0].length; const even = rows.filter((r) => r.length === n).length / rows.length; const score = n > 1 ? even * 10 + Math.min(n, 9) / 10 : 0; if (score > top) { top = score; best = d; } }
  return best;
}
export function parseCsv(text: string, delimiter = findDelimiter(text)): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false, was = false;
  const end = () => { row.push(cell); cell = ''; was = false; }; const line = () => { end(); if (row.length > 1 || row[0] !== '') rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && cell.trim() === '' && !was) { quoted = true; was = true; cell = ''; } else if (c === delimiter) end(); else if (c === '\n') line(); else if (c === '\r') { if (text[i + 1] !== '\n') line(); } else cell += c;
  }
  if (cell !== '' || row.length) line(); return rows;
}
export function toCsv(rows: (string | number)[][], delimiter = ','): string { return rows.map((r) => r.map((c) => { const s = String(c ?? ''); return /["\n\r]/.test(s) || s.includes(delimiter) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(delimiter)).join('\r\n') + '\r\n'; }
/** Is the first row a heading? Yes when it is full, has no doubles and does not look like the rows under it. */
export function hasHeading(rows: string[][]): boolean { if (rows.length < 2) return false; const h = rows[0].map((x) => x.trim()); if (h.some((x) => !x) || new Set(h.map((x) => x.toLowerCase())).size !== h.length) return false; return !h.some((x) => /^[-+]?[\d.,]+$/.test(x) || /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/.test(x) || /^https?:/.test(x)); }
