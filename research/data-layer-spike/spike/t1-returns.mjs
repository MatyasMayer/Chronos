// Which write methods hand back the number the trigger assigned? Compare with the stored row.
import pg from 'pg'; import { randomUUID as id } from 'node:crypto';
const which = process.argv[2]; const m = await import(which === '7' ? './orm7.mjs' : '../p8/orm8.mjs');
const url = `postgres://chronos:chronos@127.0.0.1:54866/${process.env.DB ?? "p"}${which}`;
const db = m.makeDb(url, { log: true }); const c = new pg.Client(url); await c.connect();
const stored = async (i) => (await c.query('select seq from task where id=$1', [i])).rows[0]?.seq;
const ctr = async () => Number((await c.query('select seq from sync_state')).rows[0].seq);
const show = async (label, fn) => { const b = await ctr(); db.queries?.splice(0); let r;
  try { r = await db.tx(async (t) => { await t.lock(); return fn(t); }); } catch (e) { console.log(label.padEnd(26), 'ERROR', e.code, String(e.message).split('\n').pop()); return; }
  const rows = [r].flat(); const ok = []; for (const x of rows) ok.push(String(x.seq) === await stored(x.id));
  console.log(label.padEnd(26), `returned=${rows.map((x) => `${typeof x.seq}:${x.seq}`).join(',')} matches=${ok.every(Boolean)} counter+${await ctr() - b}`);
  if (process.argv[3]) console.log('   ', db.queries?.join('\n    ')); };
console.log(m.name);
const a = id(), b = id(), s = id();
await show('create', (t) => t.createTask({ id: a, title: 'a' }));
await show('update', (t) => t.updateTask(a, { title: 'a2' }));
await show('update (same value)', (t) => t.updateTask(a, { title: 'a2' }));
await show('upsert (insert)', (t) => t.upsertTask(b, { title: 'b' }));
await show('upsert (update)', (t) => t.upsertTask(b, { title: 'b2' }));
await show('create 3 at once', (t) => t.createTasks([1, 2, 3].map((n) => ({ id: id(), title: 'm' + n }))));
await show('update 2 at once', (t) => t.updateTasks([a, b], { done: true }));
for (const [l, f] of [['create, no lock', () => db.createTask({ id: id(), title: 'x' })], ['tx, no lock', () => db.tx((t) => t.updateTask(a, { title: 'z' }))]])
  try { await f(); console.log(l, 'WRITTEN (guard failed)'); } catch (e) { console.log(l.padEnd(26), 'refused:', JSON.stringify({ name: e.name, code: e.code, sqlState: e.sqlState, meta: e.meta }).slice(0, 400), '|', e.message.split('\n').pop()); }
// guard must not leak to the next transaction on the same pooled connection
const one = m.makeDb(url, { max: 1 }); await one.tx(async (t) => { await t.lock(); await t.updateTask(a, { title: 'l' }); });
try { await one.tx((t) => t.updateTask(a, { title: 'leak' })); console.log('guard LEAKED'); } catch { console.log('guard does not leak on a reused connection'); }
// rollback gives the number back
const b0 = await ctr(); await db.tx(async (t) => { await t.lock(); await t.updateTask(a, { title: 'r' }); throw new Error('boom'); }).catch(() => {}); console.log('after rollback counter +', await ctr() - b0);
// duplicate mutation id does not poison the transaction
const mid = id(); console.log('mutation id twice:', await db.tx(async (t) => [await t.addMutation(mid), await t.addMutation(mid), (await t.getTask(a)).title]));
await one.end(); await db.end(); await c.end();
