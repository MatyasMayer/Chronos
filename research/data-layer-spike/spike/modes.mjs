// Swap the body of stamp_seq() so the same ORM code runs against each design.
import { readFileSync } from 'node:fs';
const guarded = readFileSync(new URL('./sql/sync.sql', import.meta.url), 'utf8').match(/create function stamp_seq[\s\S]*?\$\$;/)[0].replace('create function', 'create or replace function');
export const setMode = async (c, mode) => {
  if (mode === 'counter') return c.query(guarded);
  if (mode === 'sequence') await c.query('create sequence if not exists naive_seq');
  const body = mode === 'sequence' ? `new.seq := nextval('naive_seq');` : `update sync_state set seq = seq + 1 where id = 1 returning seq into new.seq;`;
  await c.query(`create or replace function stamp_seq() returns trigger language plpgsql as $$ begin ${body} return new; end $$`);
};
export const wipe = (c) => c.query('truncate task, subject, applied_mutation; update sync_state set seq = 0');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
