import pg from 'pg'; import { randomUUID as id } from 'node:crypto'; import { setMode, wipe, sleep } from './modes.mjs';
const which = process.argv[2]; const RUNS = +(process.argv[3] ?? 5); const m = await import(which === '7' ? './orm7.mjs' : '../p8/orm8.mjs');
const url = `postgres://chronos:chronos@127.0.0.1:54866/${process.env.DB ?? "p"}${which}`; const db = m.makeDb(url); const c = new pg.Client(url); await c.connect(); const r = new pg.Client(url); await r.connect();
console.log('##', m.name);
const LIMIT = 40;
const readers = {
  // each table in its own statement, as the design's prose allows
  'two statements': async (after) => { const a = (await r.query('select id, seq from subject where seq > $1 order by seq limit $2', [after, LIMIT])).rows; const b = (await r.query('select id, seq from task where seq > $1 order by seq limit $2', [after, LIMIT])).rows;
    return [...a, ...b].sort((x, y) => x.seq - y.seq).slice(0, LIMIT); },
  'one statement': async (after) => (await r.query(`(select id, seq from subject where seq > $1 order by seq limit $2) union all (select id, seq from task where seq > $1 order by seq limit $2) order by seq limit $2`, [after, LIMIT])).rows,
  // ORM reads, one per table, inside a repeatable read transaction
  'ORM, repeatable read tx': (after) => db.snapshot(async (t) => { const a = await t.since('subject', BigInt(after), LIMIT), b = await t.since('task', BigInt(after), LIMIT); return [...a, ...b].sort((x, y) => Number(x.seq - y.seq)).slice(0, LIMIT); }),
};
async function lost(mode, reader) {
  await setMode(c, mode); await wipe(c); await c.query('drop sequence if exists naive_seq'); if (mode === 'sequence') await c.query('create sequence naive_seq');
  const seen = new Set(); let after = 0, stop = false, errors = 0;
  const poll = async () => { const rows = await readers[reader](after); for (const x of rows) seen.add(x.id); if (rows.length) after = Number(rows.at(-1).seq); return rows.length; };
  const reading = (async () => { while (!stop) { await poll(); await sleep(Math.random() * 4); } while (await poll()); })();
  await Promise.all(Array.from({ length: 8 }, async () => { for (let i = 0; i < 150; i++) try { await db.tx(async (t) => {
    if (mode === 'counter') await t.lock();
    const s = i % 2 ? id() : null; if (s) await t.createSubject({ id: s, name: 's' });
    await t.createTask({ id: id(), title: 't', subjectId: s }); await sleep(Math.random() * 14); }, which === '7' ? { timeout: 60000, maxWait: 60000 } : { timeout: 60000 }); } catch (e) { errors++; if (errors < 3) console.log(e.message); } }));
  stop = true; await reading;
  const total = (await c.query('select (select count(*) from task)+(select count(*) from subject) n')).rows[0].n; const ctr = (await c.query('select seq from sync_state')).rows[0].seq;
  return { missed: total - seen.size, total: +total, errors, ctr: +ctr };
}
const ONLY = process.argv[4];
for (const [mode, reader] of [['sequence', 'one statement'], ['counter', 'two statements'], ['counter', 'one statement'], ['counter', 'ORM, repeatable read tx']].filter((x) => !ONLY || x.join().includes(ONLY))) {
  const out = []; for (let i = 0; i < RUNS; i++) out.push(await lost(mode, reader));
  console.log(`lost rows  ${mode}, ${reader}: missed ${out.map((o) => o.missed).join(' ')} of ${out[0].total} each; errors ${out.map((o) => o.errors).join(' ')}; counter ${out.map((o) => o.ctr).join(' ')}`);
}
// opposite-order writers
for (const mode of ['trigger only', 'counter']) { await setMode(c, mode); await wipe(c); const [a, b] = [id(), id()];
  await db.tx(async (t) => { await t.lock(); await t.createTask({ id: a, title: 'a' }); await t.createTask({ id: b, title: 'b' }); });
  let dead = 0, other = 0; const ms = []; let shape;
  for (let i = 0; i < 20; i++) { const s = performance.now();
    const res = await Promise.allSettled([[a, b], [b, a]].map((o) => db.tx(async (t) => { if (mode === 'counter') await t.lock(); await t.raw; await t.getTask(o[0]); await t.updateTask(o[0], { title: 'x' }); await sleep(5); await t.updateTask(o[1], { title: 'y' }); })));
    ms.push(performance.now() - s); for (const x of res) if (x.status === 'rejected') { const j = JSON.stringify({ c: x.reason.code, s: x.reason.sqlState, m: x.reason.meta }); if (/40P01/.test(j) || /deadlock/i.test(x.reason.message)) { dead++; shape ??= j.slice(0, 160); } else { other++; shape ??= j + x.reason.message; } } }
  console.log(`opposite order, ${mode}: deadlocks ${dead}/20 rounds, other errors ${other}, mean ${(ms.reduce((x, y) => x + y) / 20).toFixed(0)} ms per round`, shape ?? ''); }
// trigger only, row locks taken before the counter: explicit FOR UPDATE first
await setMode(c, 'counter'); await db.end(); await c.end(); await r.end();
