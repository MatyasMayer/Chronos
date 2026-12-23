// Prisma 8 behind the same interface.
import postgres, { IsolationLevel } from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import contractJson from './src/prisma/contract.json' with { type: 'json' };
import pg from 'pg';
export const name = 'prisma 8.0.1';
export const makeDb = (url, { max = 10 } = {}) => {
  const pool = new pg.Pool({ connectionString: url, max });
  const db = postgres({ contract: contractFromJson(contractJson), pg: pool });
  const api = (t) => ({
    raw: t,
    lock: async () => (await t.query(t.raw.sql`select lock_sync() as seq`.returnsRow({ seq: 'pg/int8@1' }).build()))[0].seq,
    getTask: (id) => t.orm.public.Task.whereUnique({ id }).first(),
    getSubject: (id) => t.orm.public.Subject.whereUnique({ id }).first(),
    createTask: (d) => t.orm.public.Task.create(d),
    createSubject: (d) => t.orm.public.Subject.create(d),
    updateTask: (id, d) => t.orm.public.Task.where({ id }).updateFirst(d),
    updateSubject: (id, d) => t.orm.public.Subject.where({ id }).updateFirst(d),
    updateTasks: (ids, d) => t.orm.public.Task.where((x) => x.id.in(ids)).updateAll(d),
    upsertTask: (id, d) => t.orm.public.Task.upsert({ create: { id, ...d }, update: d }),
    createTasks: (ds) => t.orm.public.Task.createAll(ds),
    since: (e, after, take) => t.orm.public[e === 'task' ? 'Task' : 'Subject'].where((x) => x.seq.gt(after)).orderBy((x) => x.seq.asc()).limit(take).all(),
    syncState: () => t.orm.public.SyncState.whereUnique({ id: 1 }).first(),
    addMutation: async (mutationId) => (await t.orm.public.AppliedMutation.createAndCount([{ mutationId }], { onConflict: 'skip' })) === 1,
  });
  return { ...api(db), pool, snapshot: (fn) => db.transaction((t) => fn(api(t)), { isolationLevel: IsolationLevel.RepeatableRead }), tx: (fn, o) => db.transaction((t) => fn(api(t)), o), end: async () => { await db.close?.(); if (!pool.ended) await pool.end(); } };
};
