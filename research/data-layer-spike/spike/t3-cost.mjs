// Cost per write: plain transaction against the counter, one writer and eight.
import pg from 'pg'; import { randomUUID as id } from 'node:crypto'; import { setMode, wipe, pct } from './modes.mjs';
const N = 1000, RUNS = 5;
const pgDb = (url) => { const pool = new pg.Pool({ connectionString: url, max: 10 }); return { tx: async (fn) => { const k = await pool.connect(); try { await k.query('begin'); const r = await fn({ lock: () => k.query('select lock_sync()'), updateTask: (i, d) => k.query('update task set title=$2 where id=$1 returning *', [i, d.title]) }); await k.query('commit'); return r; } catch (e) { await k.query('rollback'); throw e; } finally { k.release(); } }, end: () => pool.end() }; };
for (const which of ['pg', '7', '8']) {
  const url = `postgres://chronos:chronos@127.0.0.1:54866/${process.env.DB ?? "p"}${which === "pg" ? 7 : which}`; const c = new pg.Client(url); await c.connect(); await setMode(c, 'counter'); await wipe(c);
  const db = which === 'pg' ? pgDb(url) : (await import(which === '7' ? './orm7.mjs' : '../p8/orm8.mjs')).makeDb(url);
  const ids = Array.from({ length: 200 }, id); await c.query('begin'); await c.query('select lock_sync()'); await c.query(`insert into task (id,title) select unnest($1::uuid[]), 't'`, [ids]); await c.query('commit');
  for (const writers of [1, 8]) for (const mode of ['no numbering', 'counter']) { const rates = [], p50 = [], p95 = [];
    for (let run = 0; run < RUNS + 1; run++) {
      if (mode === 'counter') await c.query('alter table task enable trigger task_stamp'); else await c.query('alter table task disable trigger task_stamp');
      const ms = []; let n = 0; const s = performance.now();
      await Promise.all(Array.from({ length: writers }, async () => { while (n < N) { const k = n++; const a = performance.now(); await db.tx(async (t) => { if (mode === 'counter') await t.lock(); await t.updateTask(ids[k % 200], { title: 't' + k }); }); ms.push(performance.now() - a); } }));
      if (run) { rates.push(N / ((performance.now() - s) / 1000)); p50.push(pct(ms, .5)); p95.push(pct(ms, .95)); } }
    const med = (a) => pct(a, .5);
    console.log(`${which.padEnd(3)} ${writers} writer(s) ${mode.padEnd(13)} median of ${RUNS} runs: p50 ${med(p50).toFixed(2)} ms, p95 ${med(p95).toFixed(2)} ms, ${med(rates).toFixed(0)} tx/s`); }
  await c.query('alter table task enable trigger task_stamp');
  // dead rows left on the one hot row
  await c.query('vacuum sync_state'); const sz = (await c.query(`select pg_relation_size('sync_state') b`)).rows[0].b; console.log(`   sync_state size after the runs: ${sz} bytes`);
  // an Import: 500 rows in one transaction
  const t0 = performance.now(); await c.query('begin'); await c.query('select lock_sync()'); await c.query(`insert into task (id,title) select gen_random_uuid(),'i'||g from generate_series(1,500) g`); await c.query('commit'); console.log(`   500 rows in one statement: ${(performance.now() - t0).toFixed(0)} ms`);
  if (which !== 'pg') { const t1 = performance.now(); await db.tx(async (t) => { await t.lock(); for (let i = 0; i < 500; i++) await t.createTask({ id: id(), title: 'l' + i }); }, { timeout: 60000 }); console.log(`   500 single creates in one ORM transaction: ${(performance.now() - t1).toFixed(0)} ms (the lock is held that long)`);
    const t2 = performance.now(); await db.tx(async (t) => { await t.lock(); await t.createTasks(Array.from({ length: 500 }, (_, i) => ({ id: id(), title: 'b' + i }))); }, { timeout: 60000 }); console.log(`   500 rows with the batch create: ${(performance.now() - t2).toFixed(0)} ms`); }
  await db.end(); await c.end();
}
