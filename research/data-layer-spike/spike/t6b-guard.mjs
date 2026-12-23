import { startServer } from './server.mjs'; import { device, PORT } from './browser.mjs'; import { sleep } from './modes.mjs';
const [kind, runs] = process.argv.slice(2); const srv = await startServer('8', 'postgres://chronos:chronos@127.0.0.1:54866/p8', PORT);
const one = (t) => Promise.race([api.edit('create', 'task', crypto.randomUUID(), { title: t }).then(() => 'written', (e) => 'refused ' + e.name), new Promise((r) => setTimeout(() => r('hangs'), 3000))]);
for (const guard of ['', '1']) { const seen = {}; const note = (k, v) => { const s = k + ' ' + v; seen[s] = (seen[s] ?? 0) + 1; };
  for (let i = 0; i < +runs; i++) { const q = { dev: 'a', ...(guard && { guard }) }; const d = await device(kind); const a = await d.tab(q); await a.evaluate(one, 'before'); const b = await d.tab({ ...q, schema: '2' }); note('old tab after the upgrade:', await a.evaluate(one, 'late')); note('old tab told to reload:', await a.evaluate(() => !!window.mustReload));
    const g = await d.tab(q); note('old code opening the new database:', await g.evaluate(() => window.ready)); note('old code write:', await g.evaluate(one, 'x')); note('new tab still works:', await b.evaluate(one, 'new')); note('v1 entries after the upgrade:', await b.evaluate(async () => (await api.dump()).outbox.filter((o) => o.schemaV === 1).length)); await d.wipe(); }
  console.log(`[${kind}] ${guard ? 'with the guard' : 'Dexie default'}, ${runs} runs`, seen); }
await srv.stop(); process.exit();
