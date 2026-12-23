// The device half: Dexie, the outbox, the drain and pull loops, and one live query in React.
import Dexie from 'dexie'; import { useLiveQuery } from 'dexie-react-hooks'; import { createRoot } from 'react-dom/client';
import { FIELDS, makeClock, parseClock, nextClock, merge, asFields } from './shared.mjs';
const P = new URLSearchParams(location.search); const V = P.get('v') ?? 'fixed'; const fixed = V === 'fixed'; const dev = P.get('dev') ?? 'dev'; const V2 = P.get('schema') === '2';
const db = new Dexie('chronos', { autoOpen: !P.get('guard') });
db.version(1).stores({ subject: 'id,seq', task: 'id,subjectId,seq,due', outbox: '++n,mutationId,state,entityId', meta: 'k' });
if (V2) db.version(2).stores({ task: 'id,subjectId,seq,due,priority' }).upgrade(async (tx) => { await tx.table('task').toCollection().modify({ priority: 0 }); await tx.table('outbox').toCollection().modify((o) => { o.schemaV = 2; }); if (P.get('slowUpgrade')) { const end = Date.now() + 1e4; while (Date.now() < end) await tx.table('meta').get('x'); } });
// Stop this tab for good once newer code has upgraded the database, or if it already had.
if (P.get('guard')) { const stop = () => { window.mustReload = true; db.close({ disableAutoOpen: true }); }; db.on('versionchange', stop); db.on('ready', () => { if (db.idbdb.version > db.verno * 10) { stop(); throw new Error('newer database'); } }); }
const E = { subject: db.subject, task: db.task }; const meta = async (k, d) => (await db.meta.get(k))?.v ?? d; const setMeta = (k, v) => db.meta.put({ k, v });
const log = []; db.on('versionchange', (e) => log.push('versionchange->' + e.newVersion)); db.on('close', () => log.push('close')); db.on('blocked', () => log.push('blocked'));
// Later than everything this device has stamped or seen on this row.
const tick = async (row) => { let seen = await meta('hlc', { wall: 0, ctr: 0 }); for (const c of Object.values(row?.clocks ?? {})) { const p = parseClock(c); if (p.wall > seen.wall || (p.wall === seen.wall && p.ctr > seen.ctr)) seen = { wall: p.wall, ctr: p.ctr }; } const last = nextClock(seen, Date.now() + (await meta('skew', 0))); await setMeta('hlc', last); return makeClock('1', last.wall, last.ctr, dev); };
let mem = { wall: 0, ctr: 0 }; const memTick = async () => { mem = nextClock(mem, Date.now() + (await meta('skew', 0))); return makeClock('1', mem.wall, mem.ctr, dev); };
const edit = (kind, entity, entityId, values, clock = tick) => db.transaction('rw', E[entity], db.outbox, db.meta, async () => {
  const old = await E[entity].get(entityId); const hlc = await clock(old); const fields = Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value, hlc }]));
  const row = old ?? { id: entityId, seq: 0, clocks: {} }; const d = merge(row, fields); if (d) await E[entity].put({ ...row, ...d });
  await db.outbox.add({ mutationId: crypto.randomUUID(), kind, entity, entityId, fields, schemaV: V2 ? 2 : 1, state: 'pending', createdAt: Date.now(), attempts: 0 }); return hlc; });
// Put a server row into the local store. Runs inside a transaction.
const settle = async ({ entity, ...row }) => { const local = await E[entity].get(row.id);
  if (!fixed) { if (!local) return E[entity].put(row); const d = merge(local, asFields(row, entity)); return E[entity].put({ ...local, ...d, seq: Math.max(row.seq, local.seq), externalId: row.externalId }); }
  if (local && row.seq < local.seq) return; // an older answer that arrived late. Equal must pass: the server may have refused a waiting edit
  let next = row; for (const o of await db.outbox.where('entityId').equals(row.id).sortBy('n')) if (o.state !== 'failed') { const d = merge(next, o.fields); if (d) next = { ...next, ...d }; }
  await E[entity].put(next); };
// The device clock was changed since the last contact: work out which offset each waiting change was stamped with.
const restamp = async (oldSkew, newSkew, serverTime) => { const from = await meta('contact', 0); let last = { wall: 0, ctr: 0 };
  for (const o of await db.outbox.orderBy('n').filter((x) => x.state !== 'failed').toArray()) { const fits = [o.createdAt + oldSkew, o.createdAt + newSkew].filter((w) => w >= from - 1000 && w <= serverTime + 1000); if (!fits.length) continue;
    last = nextClock(last, Math.round(fits[0])); const hlc = makeClock('1', last.wall, last.ctr, dev); const row = await E[o.entity].get(o.entityId);
    for (const [k, f] of Object.entries(o.fields)) { if (row && row.clocks[k] === f.hlc) row.clocks[k] = hlc; f.hlc = hlc; } await db.outbox.put(o); if (row) await E[o.entity].put(row); }
  await setMeta('hlc', last); };
const skewFrom = async (serverTime, sent) => { const was = await meta('skew'), is = serverTime - (sent + Date.now()) / 2; if (P.get('restamp') && was !== undefined && Math.abs(is - was) > 5 * 60e3) await restamp(was, is, serverTime); await setMeta('contact', serverTime); await setMeta('skew', is); if (fixed) { const h = await meta('hlc'); if (h && h.wall > serverTime + 5 * 60e3 && !(await db.outbox.where('state').anyOf('pending', 'sending').count())) await db.meta.delete('hlc'); } };
const TIMEOUT = +(P.get('timeout') ?? 10000);
const drainInner = async () => { let sentN = 0;
  if (fixed) await db.outbox.where('state').equals('sending').modify({ state: 'pending' }); // the lock is ours, so nobody else is sending these
  for (;;) { const batch = await db.transaction('rw', db.outbox, async () => { const b = (await db.outbox.orderBy('n').filter((o) => o.state === 'pending').limit(20).toArray()); await db.outbox.where('n').anyOf(b.map((o) => o.n)).modify((o) => { o.state = 'sending'; o.attempts++; }); return b; });
    if (!batch.length) return 'sent ' + sentN; const back = (r) => db.outbox.where('n').anyOf(batch.map((o) => o.n)).modify({ state: 'pending' }).then(() => r); let res; const sent = Date.now();
    try { res = await fetch('/mutations', { method: 'POST', body: JSON.stringify({ mutations: batch }), signal: fixed ? AbortSignal.timeout(TIMEOUT) : undefined }); if (res.status === 401) return back('sign in'); if (!res.ok) return back('retry ' + res.status); res = await res.json(); } catch (e) { return back('offline ' + e.name); }
    await db.transaction('rw', db.subject, db.task, db.outbox, db.meta, async () => { await skewFrom(res.serverTime, sent); for (const r of res.results) { const o = batch.find((b) => b.mutationId === r.mutationId); if (r.status === 'rejected') { await db.outbox.update(o.n, { state: 'failed', reason: r.reason }); continue; } await db.outbox.delete(o.n); if (r.row) await settle(r.row); } }); sentN += batch.length; } };
const drain = (lock = true) => (lock ? navigator.locks.request('chronos-outbox', { ifAvailable: true }, (l) => (l ? drainInner() : 'busy')) : drainInner());
const requeue = (entity, row, fields, kind = 'create') => db.outbox.add({ mutationId: crypto.randomUUID(), kind, entity, entityId: row.id, fields, schemaV: 1, state: 'pending', createdAt: Date.now(), attempts: 0 });
// After a restored backup: read everything again, then send back what this device knows better than the backup.
const recover = async (epoch) => { const rows = []; let after = 0, r; do { r = await (await fetch(`/sync?after=${after}`)).json(); rows.push(...r.rows); after = r.next; } while (r.more);
  await db.transaction('rw', db.subject, db.task, db.outbox, db.meta, async () => { const old = { subject: await db.subject.toArray(), task: await db.task.toArray() }; const server = new Map(rows.map((x) => [x.id, x])); let sent = 0; await db.outbox.where('state').anyOf('pending', 'sending').delete(); // rebuilt below from the rows
    for (const entity of ['subject', 'task']) { await E[entity].clear(); for (const row of rows.filter((x) => x.entity === entity)) { const { entity: _, ...x } = row; await E[entity].put(x); }
      for (const row of old[entity]) { const s = server.get(row.id); const newer = Object.fromEntries(Object.entries(asFields(row, entity)).filter(([k, f]) => !s?.clocks[k] || f.hlc > s.clocks[k])); if (!Object.keys(newer).length) continue; await requeue(entity, row, newer); await E[entity].put({ ...(s ?? { id: row.id, seq: 0, clocks: {} }), ...merge(s ?? { clocks: {} }, newer) }); sent++; } }
    await setMeta('epoch', epoch); await setMeta('checkpoint', after); await setMeta('resent', sent); }); };
const pull = async () => { for (;;) { const after = await meta('checkpoint', 0), sent = Date.now(); let r; try { r = await (await fetch(`/sync?after=${after}`)).json(); } catch { return 'offline'; }
  const known = await meta('epoch'); if (known && known !== r.epoch) { if (fixed && P.get('restore') !== 'backup') { await recover(r.epoch); return 'recovered'; }
    await db.transaction('rw', db.subject, db.task, db.meta, async () => { await db.subject.clear(); await db.task.clear(); await setMeta('checkpoint', 0); await setMeta('epoch', r.epoch); }); continue; }
  await db.transaction('rw', db.subject, db.task, db.outbox, db.meta, async () => { await skewFrom(r.serverTime, sent); for (const row of r.rows) await settle(row); await setMeta('epoch', r.epoch); await setMeta('checkpoint', fixed ? Math.max(r.next, await meta('checkpoint', 0)) : r.next); }); if (!r.more) return 'ok'; } };
let renders = 0; const App = () => { const rows = useLiveQuery(() => db.task.toArray().then((x) => x.filter((r) => !r.deleted).map((r) => r.title)), []); const waiting = useLiveQuery(() => db.outbox.count(), []); renders++; window.shown = rows; window.waiting = waiting; if (rows?.length) (window.seenAt ??= {}); for (const t of rows ?? []) window.seenAt[t] ??= Date.now(); return <p>{rows?.length} tasks, {waiting} waiting</p>; };
window.api = { db, edit, drain, pull, meta, log, memTick, renders: () => renders, idb: () => new Promise((r) => { const q = indexedDB.open('chronos'); q.onsuccess = () => { const v = q.result.version; q.result.close(); r(v); }; }),
  sync: async () => { const p = await pull(); const d = await drain(); return [p, d, await pull()]; },
  dump: async () => ({ subject: await db.subject.toArray(), task: await db.task.toArray(), outbox: await db.outbox.toArray(), checkpoint: await meta('checkpoint', 0), skew: await meta('skew', 0), resent: await meta('resent', 0) }) };
createRoot(document.getElementById('root')).render(<App />);
db.open().then(() => { window.ready = true; }, (e) => { window.ready = 'failed ' + e.name; });
