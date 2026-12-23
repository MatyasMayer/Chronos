// A write transaction that stays open: who waits, who fails, does the lock come back?
import pg from 'pg'; import { randomUUID as id } from 'node:crypto'; import { setMode, wipe, sleep } from './modes.mjs';
const which = process.argv[2]; const m = await import(which === '7' ? './orm7.mjs' : '../p8/orm8.mjs'); const url = `postgres://chronos:chronos@127.0.0.1:54866/${process.env.DB ?? "p"}${which}`;
const c = new pg.Client(url); await c.connect(); await setMode(c, 'counter'); await wipe(c); console.log('##', m.name);
const err = (e) => `${e.code ?? e.sqlState ?? e.name}: ${e.message.split('\n').pop().slice(0, 170)}`;
const T = () => { const s = performance.now(); return () => Math.round(performance.now() - s) + ' ms'; };
const a = id(); const seed = m.makeDb(url); await seed.tx(async (t) => { await t.lock(); await t.createTask({ id: a, title: 'a' }); }); await seed.end();
const write = (db, o) => db.tx(async (t) => { await t.lock(); return (await t.updateTask(a, { title: 'w' })).title; }, o);

{ // 1. an Import holds the lock for 3 s; 12 user writes arrive; then a read. Pool of 10.
  const db = m.makeDb(url); const imp = db.tx(async (t) => { await t.lock(); await t.createTask({ id: id(), title: 'import' }); await sleep(3000); }, { timeout: 10000 }); await sleep(100);
  const ws = Array.from({ length: 12 }, () => { const t = T(); return write(db).then(() => 'ok ' + t(), (e) => 'FAILED ' + t() + ' ' + err(e)); }); await sleep(100);
  const t = T(); const read = await db.getTask(a).then(() => 'ok after ' + t(), (e) => 'FAILED ' + t() + ' ' + err(e));
  console.log('1. import holds lock 3 s, pool 10, default options\n   read (needs no lock):', read); await imp; const g = {}; for (const x of await Promise.all(ws)) { const k = x.replace(/\d+ ms/, 'N ms'); (g[k] ??= []).push(x.match(/\d+ ms/)[0]); } console.log('   12 writes:', g); await db.end(); }
{ // 2. the holder never finishes
  const db = m.makeDb(url); let t = T(); const hang = db.tx(async (t) => { await t.lock(); await t.updateTask(a, { title: 'never' }); await sleep(20000); return 'committed'; }); hang.catch(() => {}); await sleep(100);
  const w = await Promise.race([write(db, which === '7' ? { timeout: 15000, maxWait: 15000 } : { timeout: 15000 }).then(() => 'ok after ' + t(), (e) => 'FAILED ' + t() + ' ' + err(e)), sleep(16000).then(() => 'still waiting after 16 s')]);
  console.log('2. holder stalls for 20 s, default options; second writer:', w); console.log('   holder:', await hang.then((x) => x + ' ' + t(), (e) => 'FAILED ' + t() + ' ' + err(e))); await db.end(); }
{ // 3. the same with server-side limits set on the connection
  const db = m.makeDb(url + '?options=' + encodeURIComponent('-c lock_timeout=1500 -c idle_in_transaction_session_timeout=2500')); db.pool?.on('error', () => {});
  const hang = db.tx(async (t) => { await t.lock(); await sleep(4000); await t.updateTask(a, { title: 'never' }); }, { timeout: 30000 }); hang.catch(() => {}); await sleep(100);
  let t = T(); console.log('3. lock_timeout 1.5 s, idle_in_transaction 2.5 s: writer:', await write(db).then(() => 'ok', (e) => 'FAILED ' + t() + ' ' + err(e)));
  await sleep(1500); t = T(); console.log('   next writer, after the idle limit:', await write(db).then(() => 'ok after ' + t(), (e) => 'FAILED ' + t() + ' ' + err(e))); console.log('   holder:', await hang.then(() => 'committed', err)); await db.end(); }
{ // 4. stricter isolation level
  const db = m.makeDb(url); const iso = which === '7' ? { isolationLevel: 'RepeatableRead' } : { isolationLevel: (await import('../p8/iso.mjs')).IsolationLevel.RepeatableRead };
  let ok = 0; const bad = {}; await Promise.all(Array.from({ length: 8 }, async () => { for (let i = 0; i < 25; i++) try { await write(db, iso); ok++; } catch (e) { const k = err(e); bad[k] = (bad[k] ?? 0) + 1; } })); console.log(`4. REPEATABLE READ writers: ${ok} of 200 ok;`, bad); await db.end(); }
{ // 5. savepoint: lock taken inside a part that is rolled back
  const r = await (async () => { await c.query('begin'); await c.query('savepoint s'); await c.query('select lock_sync()'); await c.query('rollback to s'); try { await c.query(`update task set title='x' where id=$1`, [a]); return 'WRITTEN'; } catch (e) { return 'refused ' + e.code; } finally { await c.query('rollback'); } })(); console.log('5. write after the lock was rolled back with its savepoint:', r); }
{ // 6. guard as a plain flag, session-wide by mistake
  await c.query(`select set_config('chronos.locked','1',false)`); try { await c.query(`update task set title='x' where id=$1`, [a]); console.log('6. flag set for the session: WRITTEN'); } catch (e) { console.log('6. session-wide flag "1" with the transaction-id guard: refused', e.code); } }
{ // 7. hard delete
  await c.query('begin'); console.log('7. hard delete:', await c.query('delete from task where id=$1', [a]).then(() => 'ALLOWED, leaves no row to pull', (e) => 'refused ' + e.code)); await c.query('rollback'); }
await c.end();
