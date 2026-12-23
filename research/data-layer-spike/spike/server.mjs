// The server half of the design: POST /mutations, GET /sync, an Import, and switches for injecting faults.
import http from 'node:http'; import { readFileSync } from 'node:fs'; import { randomUUID } from 'node:crypto';
import { FIELDS, merge, parseClock, makeClock, nextClock } from './shared.mjs';
export const startServer = async (orm, url, port) => {
  const m = await import(orm === '7' ? './orm7.mjs' : '../p8/orm8.mjs');
  const srv = { db: m.makeDb(url), url, name: m.name, variant: 'fixed', offset: 0, received: 0, results: {}, fault: null, syncFault: null, auth: true, last: { wall: 0, ctr: 0 }, log: [] };
  const now = () => Date.now() + srv.offset; srv.now = now;
  const get = (t, e, id) => (e === 'task' ? t.getTask(id) : t.getSubject(id));
  const create = (t, e, d) => (e === 'task' ? t.createTask(d) : t.createSubject(d));
  const update = (t, e, id, d) => (e === 'task' ? t.updateTask(id, d) : t.updateSubject(id, d));
  const wire = (e, r) => ({ ...r, entity: e, seq: Number(r.seq) });
  const DRIFT = 5 * 60e3;
  const clamp = (hlc) => { const c = parseClock(hlc), t = now(); if (c.wall <= t + DRIFT) return hlc;
    if (srv.variant === 'design') return makeClock(c.rank, t, 0, c.dev); // "clamp to the server time"
    srv.last = nextClock(srv.last, t); return makeClock(c.rank, srv.last.wall, srv.last.ctr, c.dev); }; // clamped clocks stay in order
  const apply = (mu) => srv.db.tx(async (t) => {
    await t.lock();
    if (!(await t.addMutation(mu.mutationId))) { const row = await get(t, mu.entity, mu.entityId); return { status: 'duplicate', row: row && wire(mu.entity, row) }; }
    const fields = {}, unknown = []; for (const [k, f] of Object.entries(mu.fields)) FIELDS[mu.entity].includes(k) ? (fields[k] = { value: f.value, hlc: clamp(f.hlc) }) : unknown.push(k);
    let row = await get(t, mu.entity, mu.entityId);
    if (!row && mu.kind !== 'create') throw Object.assign(new Error('not-found'), { reject: 'not-found' });
    const d = merge(row ?? { clocks: {} }, fields);
    if (d && row && srv.variant === 'fixed' && row.deleted && row.clocks.deleted?.[0] === '0' && !fields.deleted && Object.values(fields).some((f) => f.hlc[0] === '1')) {
      // ADR-0004: an item the owner edited is kept and marked Cancelled, also when the edit arrives late
      const hlc = makeClock('0', Math.max(now(), parseClock(row.clocks.deleted).wall + 1), 0, 'server'); Object.assign(d, { deleted: false, cancelled: true }); d.clocks.deleted = hlc; d.clocks.cancelled = hlc; }
    if (d) row = row ? await update(t, mu.entity, mu.entityId, d) : await create(t, mu.entity, { id: mu.entityId, ...d });
    return { status: 'applied', wrote: !!d, unknown, row: wire(mu.entity, row) };
  }).catch((e) => { if (e.reject || /foreign key|P2003|23503/i.test(`${e.code}${e.sqlState}${e.message}`)) return { status: 'rejected', reason: e.reject ?? 'missing-parent' }; throw e; });
  srv.applyMutation = apply;
  srv.sync = (after, limit) => srv.db.snapshot(async (t) => { const s = await t.syncState(); const rows = [];
    for (const e of ['subject', 'task']) rows.push(...(await t.since(e, BigInt(after), limit)).map((r) => wire(e, r)));
    rows.sort((a, b) => a.seq - b.seq); const page = rows.slice(0, limit);
    return { epoch: s.epoch, rows: page, next: page.at(-1)?.seq ?? after, more: rows.length > limit || page.length === limit, serverTime: now() }; });
  // One Import run: every item it sees, then what is missing. Rank 0 clocks.
  srv.runImport = (items, horizon) => srv.db.tx(async (t) => { await t.lock(); const stamp = makeClock('0', now(), 0, 'import'); let wrote = 0;
    const known = (await t.since('task', -1n, 1e6)).filter((r) => r.externalId); const seen = new Set(items.map((i) => i.externalId));
    for (const { externalId, ...v } of items) { const row = known.find((r) => r.externalId === externalId);
      const vals = row ? Object.fromEntries(Object.entries({ ...v, deleted: false, cancelled: false }).filter(([k, x]) => row[k] !== x)) : v;
      const d = merge(row ?? { clocks: {} }, Object.fromEntries(Object.entries(vals).map(([k, value]) => [k, { value, hlc: stamp }]))); if (!d) continue; wrote++;
      row ? await t.updateTask(row.id, d) : await t.createTask({ id: randomUUID(), externalId, ...d }); }
    for (const row of known) if (!seen.has(row.externalId) && !row.deleted && !row.cancelled) { const owned = Object.values(row.clocks).some((c) => c[0] === '1'); const k = owned ? 'cancelled' : 'deleted';
      await t.updateTask(row.id, merge(row, { [k]: { value: true, hlc: stamp } })); wrote++; }
    return wrote; });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const gates = new Set(); srv.release = () => { for (const g of gates) g(); gates.clear(); };
  const hold = () => new Promise((r) => gates.add(r));
  const server = http.createServer(async (q, s) => { try {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/') return s.setHeader('content-type', 'text/html').end('<!doctype html><meta charset=utf8><title>spike</title><div id=root></div><script type=module src="/client.js"></script>');
    if (u.pathname.endsWith('.js')) return s.setHeader('content-type', 'text/javascript').end(readFileSync('dist' + u.pathname));
    const json = (o, c = 200) => { s.statusCode = c; s.setHeader('content-type', 'application/json').end(JSON.stringify(o)); };
    if (u.pathname === '/sync') { const f = srv.syncFault; srv.syncFault = null; const r = await srv.sync(+u.searchParams.get('after'), +(u.searchParams.get('limit') ?? 200)); if (f === 'delay') await hold(); return json(r); }
    if (u.pathname === '/mutations') { let b = ''; for await (const c of q) b += c; const { mutations } = JSON.parse(b); srv.received += mutations.length; const f = srv.fault; if (f?.once) srv.fault = null;
      if (!srv.auth) return json({}, 401); if (f?.kind === '503') return json({}, 503); if (f?.kind === 'hang') return void srv.onRequest?.(); if (f?.kind === 'before') { srv.onRequest?.(); await hold(); }
      const results = []; for (const mu of mutations) { const r = await apply(mu); srv.results[r.status] = (srv.results[r.status] ?? 0) + 1; results.push({ mutationId: mu.mutationId, ...r }); if (f?.kind === 'slow') { srv.onRequest?.(); await sleep(f.ms); } }
      if (f?.kind === 'after') { srv.onRequest?.(); await hold(); } if (f?.kind === 'drop') return s.destroy(); return json({ results, serverTime: now() }); }
    json({}, 404);
  } catch (e) { srv.log.push(e.message); s.statusCode = 500; s.end(e.message); } });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  srv.stop = async () => { srv.release(); server.closeAllConnections(); server.close(); await srv.db.end(); }; srv.reconnect = () => { srv.db = m.makeDb(url); };
  return srv;
};
