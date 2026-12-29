// A very small router. Handlers get a ctx and return JSON, or write to ctx.res themselves.
export class HttpError extends Error {
  constructor(status, code, message, extra) { super(message || code); this.status = status; this.code = code; this.extra = extra; }
}
export const fail = (status, code, message, extra) => { throw new HttpError(status, code, message, extra); };
export const notFound = (what = 'That') => fail(404, 'not_found', `${what} was not found.`);

export class Router {
  routes = [];
  add(method, path, handler, opts = {}) {
    const keys = [];
    const source = path.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; });
    this.routes.push({ method, re: new RegExp(`^${source}$`), keys, handler, opts });
  }
  get(p, h, o) { this.add('GET', p, h, o); }
  post(p, h, o) { this.add('POST', p, h, o); }
  put(p, h, o) { this.add('PUT', p, h, o); }
  patch(p, h, o) { this.add('PATCH', p, h, o); }
  del(p, h, o) { this.add('DELETE', p, h, o); }
  match(method, path) {
    let other = false;
    for (const r of this.routes) {
      const m = r.re.exec(path);
      if (!m) continue;
      if (r.method !== method && !(method === 'HEAD' && r.method === 'GET')) { other = true; continue; }
      const params = {};
      try { r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); }); } catch { fail(400, 'bad_request', 'The address is not valid.'); }
      return { ...r, params };
    }
    return other ? { wrongMethod: true } : null;
  }
}

export async function readBody(req, limit) {
  if (Number(req.headers['content-length']) > limit) fail(413, 'too_large', 'That is too large.');
  const chunks = []; let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) fail(413, 'too_large', 'That is too large.');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}
export async function readJson(req, limit = 6 * 1024 * 1024) {
  const buf = await readBody(req, limit);
  if (!buf.length) return {};
  let v; try { v = JSON.parse(buf.toString('utf8')); } catch { fail(400, 'bad_json', 'The request was not valid JSON.'); }
  if (!v || typeof v !== 'object') fail(400, 'bad_json', 'The request must be a JSON object.');
  return v;
}
export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}
export const str = (v, name, { min = 0, max = 500 } = {}) => {
  if (typeof v !== 'string') fail(400, 'invalid', `${name} is missing.`);
  if (v.trim().length < min) fail(400, 'invalid', `${name} is too short.`);
  if (v.length > max) fail(400, 'invalid', `${name} is too long.`);
  return v;
};
