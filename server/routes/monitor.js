// The engine room: true numbers about this server, measured here every five seconds, and the person's own connections.
import { cpus, freemem, loadavg, totalmem } from 'node:os';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR, q } from '../db.js';
import { live } from '../live.js';

const EVERY = 5000; const KEEP = 121; const samples = []; let requests = 0;
const delay = monitorEventLoopDelay({ resolution: 20 }); delay.enable(); let cpu = process.cpuUsage(); let at = process.hrtime.bigint();
function measure() {
  const t = process.hrtime.bigint(); const ms = Number(t - at) / 1e6; const used = process.cpuUsage(cpu); cpu = process.cpuUsage(); at = t; const d = delay.percentile(95) / 1e6; delay.reset();
  samples.push({ at: Date.now(), cpu: Math.round(((used.user + used.system) / 1000 / ms) * 1000) / 10, memory: process.memoryUsage().rss, requests: Math.round((requests / ms) * 60000), wait: Math.max(0, Math.round((d - 20) * 10) / 10) || 0 });
  requests = 0; if (samples.length > KEEP) samples.shift();
}
setInterval(measure, EVERY).unref();
const size = (f) => { const p = join(DATA_DIR, f); return existsSync(p) ? statSync(p).size : 0; };
export default function monitor(app) {
  const match = app.match.bind(app); app.match = (method, path) => { requests++; return match(method, path); };
  app.get('/api/monitor', (ctx) => {
    if (!samples.length) measure(); const id = ctx.user.id; const mine = q("SELECT COUNT(*) files, COALESCE(SUM(size),0) bytes FROM nodes WHERE user_id = ? AND kind = 'file'").get(id);
    return {
      now: Date.now(), every: EVERY, samples,
      server: { uptime: Math.round(process.uptime()), node: process.versions.node, cores: cpus().length, load: loadavg()[0], memory: process.memoryUsage().rss, machineMemory: totalmem(), machineFree: freemem(), database: size('rolltop.db') + size('rolltop.db-wal'), pages: live.count(), people: live.onlineIds().size },
      mine: { files: mine.files, bytes: mine.bytes, pages: live.pagesOf(id).map((p) => ({ ...p, current: p.sessionId === ctx.session.id && p.client === ctx.client })) },
    };
  });
}
