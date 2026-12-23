// Runs on the server and in the browser. A clock is rank + ISO time + counter + device: "1" owner, "0" Import.
export const FIELDS = { subject: ['name', 'deleted'], task: ['title', 'done', 'due', 'subjectId', 'deleted', 'cancelled'] };
export const makeClock = (rank, wall, ctr, dev) => `${rank}${new Date(wall).toISOString()}-${ctr.toString(16).padStart(4, '0')}-${dev}`;
export const parseClock = (c) => ({ rank: c[0], wall: Date.parse(c.slice(1, 25)), ctr: parseInt(c.slice(26, 30), 16), dev: c.slice(31) });
// Next clock after the last one handed out.
export const nextClock = (last, wall) => (wall > last.wall ? { wall, ctr: 0 } : { wall: last.wall, ctr: last.ctr + 1 });
// Larger clock wins per field. Returns the changed fields, or null when nothing is newer.
export const merge = (row, fields) => {
  const values = {}, clocks = { ...row.clocks }; let n = 0;
  for (const [k, f] of Object.entries(fields)) if (!clocks[k] || f.hlc > clocks[k]) { values[k] = f.value; clocks[k] = f.hlc; n++; }
  return n ? { ...values, clocks } : null;
};
export const asFields = (row, entity) => Object.fromEntries(FIELDS[entity].filter((k) => row.clocks[k]).map((k) => [k, { value: row[k], hlc: row.clocks[k] }]));
