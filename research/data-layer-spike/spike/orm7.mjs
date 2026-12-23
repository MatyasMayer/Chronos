// Prisma 7 behind the small interface every test uses.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './p7/gen/client.ts';
export const name = 'prisma 7.10.1';
export const makeDb = (url, { max = 10, log = false } = {}) => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max }), log: log ? [{ emit: 'event', level: 'query' }] : [] });
  const queries = [];
  if (log) db.$on('query', (e) => queries.push(e.query));
  const lockSync = (t) => t.$queryRaw`select lock_sync() as seq`;
  const api = (t) => ({
    raw: t,
    lock: async () => (await lockSync(t))[0].seq,
    getTask: (id) => t.task.findUnique({ where: { id } }),
    getSubject: (id) => t.subject.findUnique({ where: { id } }),
    createTask: (d) => t.task.create({ data: d }),
    createSubject: (d) => t.subject.create({ data: d }),
    updateTask: (id, d) => t.task.update({ where: { id }, data: d }),
    updateSubject: (id, d) => t.subject.update({ where: { id }, data: d }),
    updateTasks: (ids, d) => t.task.updateManyAndReturn({ where: { id: { in: ids } }, data: d }),
    upsertTask: (id, d) => t.task.upsert({ where: { id }, create: { id, ...d }, update: d }),
    createTasks: (ds) => t.task.createManyAndReturn({ data: ds }),
    addMutation: async (mutationId) => (await t.appliedMutation.createMany({ data: [{ mutationId }], skipDuplicates: true })).count === 1,
    since: (e, after, take) => t[e].findMany({ where: { seq: { gt: after } }, orderBy: { seq: 'asc' }, take }),
    syncState: () => t.syncState.findUnique({ where: { id: 1 } }),
    sql: (s, ...p) => t.$queryRawUnsafe(s, ...p),
    exec: (s, ...p) => t.$executeRawUnsafe(s, ...p),
  });
  return { ...api(db), queries, snapshot: (fn) => db.$transaction((t) => fn(api(t)), { isolationLevel: 'RepeatableRead' }), tx: (fn, o) => db.$transaction((t) => fn(api(t)), o), end: () => db.$disconnect() };
};
