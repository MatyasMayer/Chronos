# Does the data layer hold up in a browser and on PostgreSQL 18? (December 2026)

Research for [Does the data layer hold up in a browser and on PostgreSQL 18?](https://github.com/MatyasMayer/Chronos/issues/66). It runs the design from [Which client data layer fits the offline plan?](https://github.com/MatyasMayer/Chronos/issues/54) ([finding](https://github.com/MatyasMayer/Chronos/blob/research/client-data-layer/research/client-data-layer.md)), so [How much works offline, and how does sync work?](https://github.com/MatyasMayer/Chronos/issues/16) can rest on tests. Terms follow `GLOSSARY.md`.

## Answer

**Yes, the core holds: Dexie, one outbox, and one locked counter row work in Chrome, in a WebKit build and on PostgreSQL 18.7, through Prisma 7 and Prisma 8. But the design as written loses, hides or blocks something in seven situations.** Each has a small fix, and every fix below was run too.

| # | What broke | Fix |
|---|---|---|
| 1 | **Reading each table in its own query loses rows**, even with the counter: 409 to 540 of 1,800 per run under heavy load | Read all tables from one snapshot: one `UNION ALL` statement, or one `REPEATABLE READ` transaction |
| 2 | **A long Import freezes reads too.** Waiting writers take every database connection, so a plain read waited about 3 s | Queue write transactions inside the server process, and set time limits in PostgreSQL |
| 3 | **A tab killed while sending leaves changes marked `sending` forever**, if only `pending` ones are sent | Whoever gets the lock first turns `sending` back into `pending`. Give every request a timeout |
| 4 | **A device whose clock jumped ahead keeps showing its own old value**, because the server corrected the clock and the device did not | Let the server's row replace the local one, ordered by `seq`, then put waiting edits on top |
| 5 | **A restored backup throws away what the devices still know**, and strands queued changes | On a new `epoch`, compare instead of dropping, and send back whatever the backup lacks |
| 6 | **An edit can be hidden by an Import.** If the Import removed the item before the owner's offline edit arrived, the item stays deleted, against ADR-0004 | When an owner edit reaches an item that an Import deleted, bring it back and mark it Cancelled |
| 7 | **An old tab keeps writing after an upgrade.** Dexie closes the database but opens it again on the next write | Set `autoOpen: false`, stop the tab on `versionchange`, and refuse a database newer than the code |

With the fixes in place, 25 random "chaos" runs (offline periods, clock jumps, killed tabs, lost answers, Import runs) all ended with both devices and the server equal and nothing left in a queue. As designed, 16 of 25 did not.

**Prisma: use 8.** Both versions passed every test. See [Prisma 7 or 8](#prisma-7-or-8).

**Not covered:** no iPhone was used. WebKit here is Playwright's Windows build, which is not iPhone Safari.

## How far to trust each claim

- **Observed:** run on 2026-12-23. Run counts are given. The code is in [`data-layer-spike/`](data-layer-spike/) and the raw output in [`data-layer-spike/spike/logs/`](data-layer-spike/spike/logs/).
- **Doc:** stated by the vendor, with a link.
- **Judgement:** my reasoning.

**Setup.** One Windows 11 machine, Node 26.13.1. `select version()` returned `PostgreSQL 18.7 on x86_64-windows, compiled by msvc-19.44.35229, 64-bit` (npm `embedded-postgres` 18.7.0-beta.19, `fsync` on). `pg_dump` and `pg_restore` 18.7 came from the official binaries zip. Prisma 7.10.1 with `@prisma/adapter-pg`, Prisma 8.0.1, Dexie 4.4.7, `dexie-react-hooks` 4.4.0, React 19.3.1, Chrome 159.0.8154.110 and WebKit 27.2 (Playwright 1.66.1).

**How it was tested.** Two devices are two browsers with separate profile folders. Two tabs share one profile. "As designed" and "fixed" are two modes of the same code. Where the design was silent (numbers 1 and 3), "as designed" is the simplest reading of its text. Wrong clocks were simulated by replacing `Date.now()` in the page and shifting the server's time; the Windows clock was not changed. The server is plain Node HTTP, not NestJS.

**Interrupted runs.** The computer slept for about 50 minutes during the long run, which broke five tests. They were run again in full (`redo-*.log`). The WebKit chaos test also first failed on a mistake in the test script, and was run again after the correction.

## 1. PostgreSQL 18 with Prisma 7 and 8

### Does Prisma return the number the trigger assigned?

**Yes, always, in both versions (Observed).** Create, update, upsert, batch create and batch update all returned the stored `seq`, as a JavaScript `bigint`. No extra read is needed. Prisma 7's query log shows why: it sends `INSERT` and `UPDATE ... RETURNING` with every column.

Details worth knowing:

- An upsert that updates moves the counter by 2. Gaps are harmless.
- An update that changes nothing still takes a new number, so skip it in code.
- A rollback gives the number back.
- `bigint` must be converted before `JSON.stringify`.

### Lost rows

8 writers, 150 transactions each, holding 0 to 14 ms, 1,800 rows in two tables, while one reader polled in pages of 40. 5 runs per cell.

| Numbering and reading | Prisma 7: rows missed per run | Prisma 8: rows missed per run |
|---|---|---|
| Plain sequence, one statement | 531 to 698 | 696 to 744 |
| Counter, **one query per table** | **409 to 439** | **468 to 540** |
| Counter, one statement | 0 | 0 |
| Counter, one query per table in a `REPEATABLE READ` transaction | 0 | 0 |

**Why the second row fails.** Under PostgreSQL's default isolation each statement sees its own moment. The reader reads Subjects, a writer then saves a Subject (11) and a Task (12), and the reader reads Tasks and sees 12. It stores 12 as its checkpoint, and Subject 11 is never delivered. The load is far above real use, so expect this to be rare in Chronos, but a missed row stays missed. The earlier finding tested one table at a time and could not see it.

### Deadlocks

Two transactions updating two rows in opposite order, 20 rounds each: **20 of 20 deadlocked** with the trigger alone, about 1.1 s per round. **0 of 20** with the lock taken first, about 33 ms per round. The result was the same in both versions.

### The guard

The design suggested a guard but had not run it. It works in a stricter form: `lock_sync()` locks the row and stores the current transaction ID, and the trigger refuses any write whose transaction does not match (SQLSTATE `CH001`). It refused a write with no lock, a write after the lock was rolled back with a savepoint, and a flag set for the whole session by mistake. It did not leak to the next transaction on the same connection.

A delete trigger that refuses hard deletes also worked. Without it, a hard delete goes through and other devices never learn of it.

### Cost per write

Median of 5 runs of 1,000 one-row updates, on this machine. The absolute numbers will differ on the real host.

| | 1 writer: plain | 1 writer: counter | 8 writers: plain | 8 writers: counter |
|---|---|---|---|---|
| `pg` directly | 0.64 ms | 0.61 ms | 8,395/s | 1,612/s |
| Prisma 7 | 0.72 ms | 0.98 ms | 2,834/s | 1,039/s |
| Prisma 8 | 1.00 ms | 1.30 ms | 1,934/s | 898/s |

**The counter adds roughly 0.1 to 0.6 ms per write** (range over two full measurements; the direct `pg` difference is within noise in the second). Through Prisma, 8 writers together reached roughly 600 to 1,000 writes a second, far more than one person needs. The slowest 5% of those writes took 20 to 41 ms or more.

Creating 500 rows one by one held the lock for 158 to 453 ms. A batch create took 21 to 247 ms (single measurements). Batches of 500 rows are fine for an Import.

### Long and stuck transactions

| Situation | Prisma 7 | Prisma 8 |
|---|---|---|
| Import holds the lock 3 s, 12 writes waiting, pool of 10: a plain **read** | waited about 3 s | waited about 3 s |
| The 12 writes | 9 worked, **3 failed** after 2 s (`P2028`) | all worked |
| A transaction that hangs for 20 s, default options | cancelled after 5 s, next write worked | **held the lock for the whole 20 s** |
| `lock_timeout` 1.5 s and `idle_in_transaction_session_timeout` 2.5 s | both worked | both worked |
| Writers at `REPEATABLE READ` | 44 of 200 worked | 57 of 200 worked |

Two runs of each. With write transactions queued in the server process, the same read took 1 to 3 ms after the first warm-up run and no write failed (5 runs each).

**So (Judgement):** run one write transaction at a time inside the app, set both PostgreSQL limits, set a transaction timeout in Prisma 8 (it has none by default), and keep writes at the default `READ COMMITTED`.

### Migrations

- **Prisma 7 drops indexes it does not know.** An index on `seq` written only in the migration SQL was removed by the next `migrate dev`. Declare it as `@@index([seq])`. Triggers and functions were left alone.
- **Prisma 8** ran the same SQL through `rawSql` with a check before and after. `db verify` and a second plan reported no difference.
- **A new column does not reach devices.** Adding a column with a default leaves `seq` unchanged, so no device pulls the rows again. Either the client upgrade fills in the same default, or the migration touches the rows. A migration that updates rows must call `lock_sync()` first, or the guard stops it.

## 2. Dexie in a real browser

| Test | Chrome 159 | WebKit 27.2 (Windows) |
|---|---|---|
| Live query in a second tab, 100 writes | all seen, median 1 ms, max 3 | all seen, median 45 ms, max 61 |
| The same with 2,000 more rows | median 19 ms | median 46 ms |
| Tab killed during a burst of writes: change without its outbox entry, or the reverse | 0 of 20 crashes, 0 of 20 browser kills | 0 of 10 tab closes (only 13 rows written, so a weak test) |
| Finished writes lost in those kills | 0 | 0 |
| Tab killed while sending, only `pending` resent | **stuck in 40 of 40** | **stuck in 20 of 20** |
| The same, `sending` resent too | 0 stuck of 40, correct server state | 0 stuck of 20, correct server state |
| Two tabs sending 60 changes, with Web Locks | 60 sent, 0 duplicates (20 runs) | 60 sent, 0 duplicates (10 runs) |
| Without a lock | 20 sent twice per run, end state correct | no overlap happened, so it proves nothing |
| Tab with the lock is killed: next tab takes over | after about 60 ms | after about 1.6 s |
| Server never answers, no timeout | other tab blocked for all 15 s watched | the same |
| The same with a 2 s timeout | other tab sends after 2.2 s | after 2.7 s |
| 401 while sending | queue kept, sent after sign-in | the same |

"Killed" is a renderer crash in Chrome and a closed tab in WebKit. A power cut was not tested. The slower WebKit writes may come from this Windows build (Judgement).

**Duplicates are safe.** A change applied just before the tab died was sent again and answered `duplicate`: 200 of 200 in Chrome, 100 of 100 in WebKit, and the counter did not move. 20 copies of one request sent at once gave 1 `applied` and 19 `duplicate`.

### A schema upgrade while another tab is open

- **It is not blocked.** The new tab was ready in about 0.5 s. If the old tab was inside a 3 s transaction, the upgrade waited for it and nothing was lost.
- **A tab killed during the upgrade left the old version intact.** Old code still opened it, and the new code upgraded it on the next try (1 run per browser).
- **An answer that arrived in the old tab after the upgrade was still saved.**
- **The old tab kept writing.** The design expects Dexie to close the database there. It does, then opens it again on the next write, even with old code. In 5 of 5 runs per browser, old-format entries landed in the upgraded database, where the upgrade step will never see them. The same happens when an old cached app version opens an upgraded database.
- **The fix worked in 5 of 5 runs per browser:** create Dexie with `autoOpen: false` and open it explicitly; on `versionchange` call `close({ disableAutoOpen: true })` and show "Chronos was updated, reload"; in `on('ready')`, refuse when `db.idbdb.version > db.verno * 10`. Calling `close({ disableAutoOpen: true })` alone was not enough.

## 3. The whole loop

Runs: 10 with Prisma 7 and 10 with Prisma 8 in Chrome, and 5 with Prisma 7 in WebKit, for each mode. The three sets agreed, so the table adds them up.

| Test | As designed | Fixed |
|---|---|---|
| Random offline edits, one clock 5 h ahead and one 2 h behind: wrong final value | 0 of 364 fields | 0 of 374 fields |
| Clock jumps 3 h ahead while offline: device stuck on its own old value | **25 of 25 runs** | 0 of 25 |
| Clock changed while offline: wrong winner | 3 h ahead: 12 of 25. 3 h back: 25 of 25 | the same, or **0 of 50 with restamping** (below) |
| Import against an owner's offline edit: owner's field overwritten | 0 of 25 | 0 of 25 |
| Fields the owner did not touch keep following the Import | 25 of 25 | 25 of 25 |
| Item the owner deleted comes back through an Import | 0 of 25 | 0 of 25 |
| Edited item that left its source: ends up hidden | **25 of 25** | 0 of 25, marked Cancelled |
| Pull answers out of order: old value shown | 0 of 25 (checkpoint moved back, harmless) | 0 of 25 |
| Chaos: devices and server not equal, or changes left waiting | **16 of 25** | 0 of 25 |

**Per-field last-write-wins works.** A constant clock error of hours does no harm, because the device corrects it from the server's time.

**The rank prefix works.** `1` for the owner and `0` for an Import kept every owner edit, including one made before an Import run and received after it.

### Number 4: the stuck device

Device A's clock jumps 3 h ahead while offline. It stamps an edit 3 h in the future. The server lowers that stamp to its own time, but A keeps the future one. When device B edits the field later, B wins on the server, yet A compares B's stamp with its own and refuses it. A shows the wrong value until its clock catches up.

**Change:** do not merge pulled rows by clock. Instead:

1. Every answer to a change returns the whole row with `seq` and the server's clocks. Save it in the same transaction that removes the outbox entry.
2. A server row replaces the local row unless its `seq` is lower than the local one. An equal `seq` must pass.
3. Then merge waiting outbox entries for that item on top.
4. If the device's last clock is ahead of the server's time and nothing is waiting, forget it.

### Changed clocks: an optional repair

If a device clock changes while offline, the wrong edit can win, as the design admits. A small addition fixed it in 50 of 50 runs: when the next answer shows that the clock moved more than 5 minutes, restamp the waiting edits. Each entry has its raw creation time, so try the old and the new correction and keep the one that falls between the last contact and now. It assumes one clock change per offline period.

### Pruning the list of applied changes

The design prunes `applied_mutation` after 30 days and relies on clocks after that. For a normal clock this is safe. For a stamp the server had lowered it is **not**: a replay gets a fresh, later stamp and overwrote a newer value (1 run per mode and set, the same each time). **Do not prune in Cut 1 or 2.** The table is tiny.

### Restored backup

Steps: `pg_dump`, more edits, a real drop and `pg_restore`, then both devices reconnect. 25 runs per cell.

| | Epoch not changed | Epoch changed, as designed | Epoch changed, fixed |
|---|---|---|---|
| Device misses rows made after the restore | **25 of 25** | 0 | 0 |
| Edits and items made after the backup are gone | 25 of 25 | **25 of 25** | 0 |
| Queued change for an item the backup lacks | rejected | **rejected** | applied |

- **The `epoch` is essential, and the design's reset is too harsh.** It clears the local tables, although every device still holds what was saved after the backup. Queued changes for items that are now unknown fail as `not-found` or `missing-parent`.
- **Change:** on a new `epoch`, read everything, keep local fields whose clock is newer than the server's, and send them back with their original clocks, Subjects first. No extra data is needed, because every row already has its clocks. This helps in Cut 1 too.
- **The catch:** if the owner restores a backup to undo a mistake, the devices would bring the mistake back. This needs a product decision (below).
- **The restore can be noticed automatically.** Store `system_identifier` from `pg_control_system()`, the database OID and the OID of `sync_state` in `sync_state`, and compare them when the server starts. A changed value means a restore, so set a new `epoch`. It caught a restore into a new database and one with `--clean`, and it ignored a restart and `VACUUM FULL`. An ordinary role may read the identifier. It should miss a data-only restore into unchanged tables and a file-level copy (Judgement).
- `pg_restore --data-only` fails because of the guard, unless `--disable-triggers` is added.

## Prisma 7 or 8

**Recommendation (Judgement): start on Prisma 8, pinned to an exact version, with all database access in one module.**

| | Prisma 7.10.1 | Prisma 8.0.1 |
|---|---|---|
| Transactions, raw SQL, trigger, returned `seq` | all work | all work |
| Error for a deadlock or the guard | code nested in `meta.driverAdapterError.cause` | plain `sqlState` |
| Transaction limits | 5 s limit, 2 s to start | none by default, `timeout` can be set |
| Hand-written SQL | appended to the migration file | `rawSql` with checks before and after |
| Speed here, one writer with the counter | 0.98 ms | 1.30 ms |
| Support | fixes until 22 June 2028 ([policy](https://www.prisma.io/docs/versioning-and-support)) | current, fixes only in the newest release |

- **For 8:** Chronos has no code yet, and starting on 7 means a rewrite of every query later, because the clients differ ([Coming from Prisma ORM 7](https://www.prisma.io/docs/orm/coming-from-prisma-orm-7)).
- **Against 8:** it is one day old. It lacks filtering inside JSON and list filters such as `has` (same page). Neither is needed here.
- **Safety net:** both ran the same tests through a file of about 30 lines, so going back to 7 is cheap while access stays in one module. Run this spike again on the current 8.x when Cut 1 starts.
- **Not tested:** Prisma 8 inside NestJS. Prisma has a [NestJS guide](https://www.prisma.io/docs/guides/frameworks/nestjs). Its [setup notes](https://www.prisma.io/docs/cli/orm-init#in-a-commonjs-project) say CommonJS projects need extra steps, so make the server an ES module project from the start.

## Proposed conclusions

The owner decides. Items 1 to 3 amend the ADRs proposed in the earlier finding.

**ADR**

1. **Pull protocol:** as proposed, plus: `GET /sync` reads all tables and `epoch` from one snapshot; `lock_sync()` with the transaction-ID guard; hard deletes refused; writes at `READ COMMITTED`, one at a time in the app, with `lock_timeout` and `idle_in_transaction_session_timeout`.
2. **Outbox and merge:** as proposed, plus: server rows replace local rows by `seq` with waiting edits on top; `sending` returns to `pending` when a tab gets the lock; every request has a timeout; `applied_mutation` is not pruned; optional restamping after a clock change.
3. **Imports (extends ADR-0004):** an owner edit that reaches an item deleted by its Import restores it and marks it Cancelled. The rank prefix is confirmed.
4. **Prisma 8**, pinned, behind one module.

**Spec change**

5. **Restore:** the server detects a restore at start and sets a new `epoch`; devices compare and send back newer fields.
6. **App updates:** `autoOpen: false`, stop on `versionchange`, refuse a newer database, show "Chronos was updated, reload".
7. **Migrations:** declare the `seq` index in the schema; a migration that changes synced rows calls `lock_sync()`; a new column needs its default in the client upgrade too.
8. **Cut 1 needs** 1, 4, 5, 6, 7 and the "replace by `seq`" rule. The rest of 2 belongs to Cut 2, and so does the late-edit rule in 3, because Cut 1 has no offline edits.

**Glossary term:** none.

**Question for the owner:** after restoring a backup, should devices bring back what was saved after it? I suggest yes by default, with a "go back to exactly this backup" choice in the restore steps.

## What is unverified

- **iPhone Safari and the Home Screen app.** Nothing ran on a phone. The "Connection to Indexed Database server lost" bug, the guarded reload and storage eviction were not tested.
- **Real clock changes** and **power cuts.**
- **NestJS, Hocuspocus and the service worker.** The old-tab test used two versions of the page, not a cached app shell.
- **Real network conditions.** Everything ran on one computer, offline mode was simulated by the browser, and the costs are for this machine.
- **More than two devices**, repeating Events, and grouped fields such as an Event's start and end.
- **A file-level backup** and a restore onto unchanged tables, for the automatic detection.
- **Two edits lowered to the same millisecond.** The second could be lost in theory. It did not happen in 200 pairs per run. The fixed mode numbers them, so it cannot.

## Running it again

Copy `research/data-layer-spike/` out of the repo and run `sh setup.sh` there (Git Bash on Windows). It installs the packages, starts a throwaway PostgreSQL 18 on port 54866, and applies both sets of migrations. The Chrome path is in `spike/browser.mjs`. For the restore tests, unpack the PostgreSQL 18 binaries into `edb/`. Then, from `spike/`:

| Command | Tests |
|---|---|
| `node t1-returns.mjs 7` (or `8`) | Returned numbers, guard |
| `node t2-concurrency.mjs 7` | Lost rows, deadlocks |
| `node t3-cost.mjs`, `node t4-long.mjs 7`, `node t4b-queue.mjs` | Cost, long transactions |
| `node t5-dexie.mjs chrome 20` (or `webkit`) | Tabs, outbox, sending |
| `node t6-upgrade.mjs chrome`, `node t6b-guard.mjs chrome 5` | Schema upgrade |
| `node t7-loop.mjs chrome 8 fixed 10` (or `design`) | The whole loop |
| `node t8-restore.mjs` | Restore detection |
