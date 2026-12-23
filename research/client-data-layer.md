# Which client data layer fits the offline plan? (December 2026)

Research for [Which client data layer fits the offline plan?](https://github.com/MatyasMayer/Chronos/issues/54). It builds on [What's in v1 and in what order?](https://github.com/MatyasMayer/Chronos/issues/10) (Cut 1 saves online but reads offline and is built ready for sync; Cut 2 adds the sync engine and full offline editing), [How much works offline, and how does sync work?](https://github.com/MatyasMayer/Chronos/issues/16), [Which tech stack?](https://github.com/MatyasMayer/Chronos/issues/17), [What can be kept offline, and how are file Conflicts resolved?](https://github.com/MatyasMayer/Chronos/issues/27), and on the earlier findings `research/local-first-sync`, `research/large-offline-copies`, `research/pwa-login-sessions` and `research/block-editor`. Terms follow `GLOSSARY.md`. "Conflict" is kept for file Resources, as the glossary defines it, so two devices editing the same Task field is called a "concurrent edit" here.

Today is 2026-12-23. Versions are the npm `latest` tags read on that day.

## How far to trust each claim

- **Doc:** stated by the vendor, spec or maintainers. The link gives the source.
- **Source:** read in package source or a bug thread.
- **Observed:** run by me on this Windows machine on 2026-12-23 with Node 26.13.1, `pg` 8 and **PostgreSQL 19.0, a beta build from the `embedded-postgres` npm package, not PostgreSQL 18**. The SQL is plain and the behaviours tested are old, but the version differs from the chosen one. Each test ran once or a few times. The scripts were throwaway and are not in the repo; the SQL is reproduced in the appendix.
- **Judgement:** my reasoning from the above. No source says it directly.
- **Unverified:** no primary source and no test. Collected at the end.

**Nothing was tested in a browser or on an iPhone.** Everything about Dexie, TanStack, IndexedDB and Safari is from docs, changelogs, bug threads and package metadata.

## Answer in one page

- **Local store: Dexie 4 (Apache-2.0, 4.4.7 of 2026-10-19) with `dexie-react-hooks`, used from Cut 1 as the only store the UI reads, behind a small repository interface.** It gives React live queries, cross-tab wake-ups and versioned migrations out of the box, and the same tables and `rw` transactions carry the Cut 2 outbox. TanStack Query with a persister can only be a read cache; it does not grow into Cut 2 without rewriting every read. `idb` would grow, but you would write live queries, tab wake-ups and migrations yourself. TanStack DB is the candidate to watch, not to build on yet: 1.0 is still a release candidate (first `1.0.0-rc.1` on 2026-10-29).
- **Changes since a checkpoint: one counter row, bumped by a trigger inside every write transaction and locked first in the transaction.** The checkpoint is one integer. Rows become visible in exactly the order of their numbers, with no gaps from rollbacks. **Observed:** a plain sequence missed 224 of 1,200 rows under 8 concurrent writers; the counter and the `xid8` horizon design (section 3) missed 0.
- **Sequence values and `xmin` are not commit order.** A transaction that takes a number early and finishes late shows up after higher numbers were already read, so a reader that remembers "the highest number I saw" skips it for good.
- **Soft deletes travel as ordinary rows** with `deleted = true`, a field clock and a new `seq`. They are never purged in Cut 1 or 2 (one user's data is tiny). A server `epoch` id covers the one real danger, a restored backup that makes the counter go backwards.
- **Per-field last-write-wins:** store, per editable field, the value and a hybrid logical clock (HLC) string. **Cut 1 stamps clocks on the server; Cut 2 stamps them on the device**, corrected by the server time learned at the last contact and clamped by the server. Owner edits beat Import writes whatever the clocks say (this extends ADR-0004).
- **Outbox:** a Dexie table written in the same transaction as the local change; first in, first out; each mutation is a device-made UUIDv7 plus idempotent field writes; the server answers 200 with a result per mutation so one bad mutation never blocks the queue; a 401 pauses the queue and never clears it.
- **One origin, four stores:** Dexie for data and queues; one `y-indexeddb` database per open Note (it has no cross-tab logic and creates one database per document name); OPFS for Offline copies; Cache Storage for the app shell only. They share one quota and are evicted together, so call `persist()` and treat the outbox as the one place that can hold the only copy of the owner's work.
- **Safari risk to design for, not around:** WebKit's "Connection to Indexed Database server lost" bug cluster (2024 to 2026) cannot be fixed from the page, and Dexie's author says reopening the database does not help. Apple's fixes landed in March 2026 and are only partly named in the Safari 27.0 notes. Plan a health check and one guarded reload.
- **Prisma:** Prisma ORM 8.0.1, "the first stable release of Prisma 8", appeared on npm `latest` today and has a different client. The design below needs only an interactive transaction, raw SQL and a hand-written migration, which both major lines have, but [Which tech stack?](https://github.com/MatyasMayer/Chronos/issues/17) was decided against Prisma 7 and the choice should be rechecked.

## 1. Libraries

### The candidates side by side

| | Dexie 4 + `dexie-react-hooks` | `idb` | TanStack Query + persister | TanStack DB |
|---|---|---|---|---|
| Version and licence (npm, 2026-12-23) | 4.4.7 (2026-10-19), Apache-2.0; hooks 4.4.0 | 8.0.4 (2026-10-06), ISC | 5.108.9 (2026-12-18), MIT | `1.0.0-rc.1.10` (2026-12-16), MIT; first 1.0 RC 2026-10-29 |
| What it is | IndexedDB wrapper with schema, indexes, transactions and live queries | Promise wrapper around the raw API | Server-state cache, written to storage as one blob | In-memory reactive collections with optimistic mutations; adapters for IndexedDB, SQLite (OPFS), Query, Electric, RxDB, PowerSync |
| React live queries | Yes: `useLiveQuery` re-runs the query when a write touches the ranges it read (Doc) | No | Yes, but over cached responses, not entities | Yes: `useLiveQuery` over in-memory collections (Doc) |
| Multi-tab | Writes are broadcast "across browsing contexts" to wake live queries in other tabs and workers (Doc). `BroadcastChannel` is in Safari 15.4+ (BCD); older Safari used a `localStorage` fallback (Doc) | None: you write it | Not documented for persisted caches | IndexedDB collection uses `BroadcastChannel`; without it "active tabs do not receive change notifications" (Doc) |
| Schema migrations | `db.version(n).stores({...}).upgrade(tx => ...)`; a failed upgrade rolls back; only versions with an upgrader must be kept; a tab holding the old version gets `versionchange` and by default Dexie closes the database so the upgrade can proceed (Doc) | `upgrade(db, oldVersion, newVersion, tx)` callback, all by hand | A cache `buster` string discards the whole cache; `maxAge` defaults to 24 h (Doc) | No migration API: raise `version`; store creation is "additive"; on `versionchange` collections enter `crashed` and must be recreated (Doc) |
| Safari | Same engine bugs as everyone (see below). Dexie's page: "For the most stable Safari support, use Dexie 4" (Doc) | Same bugs, no workarounds in the wrapper | Same bugs | No Safari notes in the docs |
| Maturity | Years old, monthly releases in 2026, a small team around one maintainer (Judgement from the release page) | Tiny and stable; five 8.x releases since 2023-12 | Very mature | Release candidate; "IndexedDB Collections load their entire object store into memory" (Doc) |
| Start as the Cut 1 read cache and grow into Cut 2? | **Yes.** Same tables, same hooks. Cut 2 adds an `outbox` table and a send loop | Yes, but you rebuild live queries, tab wake-ups and migrations | **No** for entities (below) | Probably, but only after 1.0 and with a memory check |

Sources: [Dexie liveQuery](https://dexie.org/docs/liveQuery()), [Dexie versioning](https://dexie.org/docs/Tutorial/Design#database-versioning), [versionchange](https://dexie.org/docs/Dexie/Dexie.on.versionchange), [Dexie on Safari](https://dexie.org/docs/IndexedDB-on-Safari), [TanStack DB IndexedDB collection](https://tanstack.com/db/latest/docs/collections/indexed-db-collection.md), [MDN browser-compat-data 8.1.14](https://github.com/mdn/browser-compat-data).

### Why TanStack Query with a persister cannot be the entity store

- **Doc:** the persister writes the cache as one value, throttled to "at most every 1 second", and drops it after 24 hours by default (`maxAge`), which must not exceed `gcTime` ([persistQueryClient](https://tanstack.com/query/latest/docs/framework/react/plugins/persistQueryClient)).
- **Doc:** persisted mutations only keep their state, because "functions cannot be serialized". After a reload they fail with `No mutationFn found` unless a default `mutationFn` is registered with `setMutationDefaults` ([mutations guide](https://tanstack.com/query/latest/docs/framework/react/guides/mutations)). The page says nothing about a persisted mutation outliving a code upgrade.
- **Judgement:** a response cache is keyed by request, not by entity. Ticking a Task offline must change the Today list, the Subject page, the calendar and the Task itself, so you patch every cached query that might contain it or you add an entity store anyway. There is also no transaction that covers "change the row and queue the mutation". It is quick for Cut 1 and gets replaced in Cut 2.
- **Use it for** transient server state outside the synced entities (search results, Import status, the Web Push subscription), in memory only.

### TanStack DB: promising, not yet

- **Doc:** the overview says "1.0 RC", and every 1.0 package on the [releases page](https://github.com/TanStack/db/releases) is a release candidate.
- **Doc:** its optional `@tanstack/offline-transactions` (1.2.1, 2026-11-11, MIT) is close to what Cut 2 needs. The outbox lives in IndexedDB with a `localStorage` fallback, leader election uses Web Locks and then `BroadcastChannel`, queued work runs in creation order, each attempt carries a stable `idempotencyKey`, and `NonRetriableError` marks permanent failures. The guide says "Keep mutation function names stable across releases, or define a migration for stored entries" ([guide](https://tanstack.com/db/latest/docs/guides/offline-transactions.md)). It has no Safari notes and no default retry numbers.
- **Doc:** the browser SQLite persistence "requires OPFS" and `@journeyapps/wa-sqlite`, and "An on-demand cache is not yet a certified offline snapshot" ([guide](https://tanstack.com/db/latest/docs/guides/sqlite-persistence.md)).
- **Doc:** a Query Collection treats the `queryFn` result as the complete state, so an empty array removes every row ([page](https://tanstack.com/db/latest/docs/collections/query-collection)). That is the wrong shape for incremental changes.
- **Judgement:** a good bet for Cut 2 if it reaches 1.0 with a stable IndexedDB collection, because its outbox matches section 2. It is not safe to build Cut 1 on a release candidate that loads whole stores into memory when Dexie already does the job. **Keep the repository interface narrow** so the swap stays possible, and recheck at the start of Cut 2.

### Other candidates (status only)

- **Zero** 1.13.0: its [offline page](https://zero.rocicorp.dev/docs/offline) still says Zero "does not support offline writes" and that it is "not a priority right now". The page is undated. Out.
- **RxDB** 17.7.2 (Apache-2.0 core): the [IndexedDB RxStorage](https://rxdb.info/rx-storage-indexeddb.html) "is part of the RxDB Premium plugin that must be purchased". Out.
- **PowerSync** `@powersync/web` 2.7.2 (Apache-2.0): SQLite in the browser, an upload queue and a separate service. Heavier than needed, as `research/local-first-sync` found. GitHub shows Apache-2.0 for the service repo, while that finding called the Open Edition "source-available"; I did not resolve the difference and it does not change the verdict.
- **LiveStore** 0.5.1, **Evolu** 8.30.0 (MIT), **PGlite** 0.6.4: pre-1.0 or bring their own server and storage model. Not examined beyond npm metadata. None fits "Postgres is the source of truth behind a NestJS API".
- **Replicache** is in maintenance mode (from `research/local-first-sync`). Its [Global Version strategy](https://doc.replicache.dev/strategies/global-version) is still the documented pattern for the problem in section 3.

### Known Safari problems, and what they change

- **Connection lost after backgrounding.** WebKit bugs from 2019 ([197050](https://bugs.webkit.org/show_bug.cgi?id=197050)) to 2026 describe `UnknownError: Connection to Indexed Database server lost`. [273827](https://bugs.webkit.org/show_bug.cgi?id=273827) was opened 2024-05-07 as a regression from iOS 17.4 and closed "configuration changed"; its last comment (2025-10-10) says it still happens. [277615](https://bugs.webkit.org/show_bug.cgi?id=277615) covers iOS 17.6 to 18.4 and was closed as a duplicate on 2026-03-27. Apple's diagnosis (comment 31, 2026-03-26) is that the network process was killed, probably by memory pressure while backgrounded; it recommends reopening the connection and retrying, and saving data when the app goes to the background.
- **Dexie cannot recover from it by itself.** In 277615 the Dexie maintainer reports that reopening the database does not recover the connection, so Dexie cannot work around it, and that only `window.location.reload()` helped one customer, which he calls "quite harsh" without user confirmation. A reporter in 273827 says Dexie 4 already retries `close()` then `open()` up to three times and still fails. [Dexie issue 2008](https://github.com/dexie/Dexie.js/issues/2008) is still open; one report counted over 1,900 affected users and about 21,000 occurrences (2024-07-26). The thread is about a Capacitor app. **Nothing in these bugs says it happens in a Home Screen PWA**, although Dexie retitled the issue "Unknown error occurs on iOS PWA".
- **A fix exists but its reach is unclear.** [Bug 309386](https://bugs.webkit.org/show_bug.cgi?id=309386) ("Recover IndexedDB connections after network process crash without page reload") landed on `main` on 2026-03-10 and on the Safari 26 branch on 2026-03-17. The [Safari 27.0 notes](https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes.md) list "Fixed IndexedDB connections in workers to recover after a network process crash" and "Fixed an issue where IndexedDB transactions could be blocked for an extended period before starting when another page's transaction was suspended in the background". The page-side half is not named in the 26.4 or 27.0 notes I read (my read of the 27.0 page stopped 17 KB before its end). The owner's iPhone runs iOS 27, so the fix is probably in; that is an inference.
- **A frozen transaction after a push subscription.** [Bug 315804](https://bugs.webkit.org/show_bug.cgi?id=315804) (installed PWA, iOS 26, fixed 2026-06-22): after subscribing to Web Push and navigating, the first `readwrite` transaction on a store never completed for about 30 minutes, and reopening did not help. The reporter's workaround is a short timeout around IndexedDB calls and a circuit breaker. Chronos uses Web Push from Cut 1, so this is the same shape of risk, and the 27.0 note above is probably its fix.
- **Missing newer APIs.** Dexie's [Safari page](https://dexie.org/docs/IndexedDB-on-Safari) says modern Safari lacks `getAllRecords()` and reverse `getAllKeys()` and that Dexie works around it. BCD 8.1.14 puts `getAllRecords()` in Safari 27.3 (Chrome 141).
- **What this changes in the design (Judgement):**
  1. Open Dexie behind one `openDb()` that catches `UnknownError` and `DatabaseClosedError`.
  2. On `visibilitychange` to visible, run a cheap health read with a short timeout (bug 315804's workaround). If it fails, show "Chronos needs to reload" and reload once. Never loop: the bug threads' workarounds allow one reload and then surface the error.
  3. The local change and the outbox entry are one transaction, so a reload loses nothing that was written.
  4. Keep transactions short and never `await` a network call inside one.
  5. Test all of this on the real iPhone before Cut 2 relies on it (see "What is unverified").

## 2. Outbox

### Shape (Judgement, built on the Docs cited)

An `outbox` table in the same Dexie database, written in the same `rw` transaction as the local change (so a crash, reload or Safari connection loss leaves both or neither):

| Field | Meaning |
|---|---|
| `n` | Local auto-increment, defines the order |
| `mutationId` | UUIDv7 made on the device; the idempotency key |
| `kind`, `entity`, `entityId`, `fields` | `create`, `set` or `delete`; each field is `{ value, hlc }` |
| `schemaV` | Version of the mutation format (see "when the schema changes") |
| `state` | `pending`, `sending` or `failed` (with `reason`, kept for the owner to see) |
| `createdAt`, `attempts` | For backoff and for the "N changes waiting" indicator |

- **The mutation vocabulary is deliberately tiny: create, set fields, delete (a field write of `deleted = true`).** No increments, no appends, no list edits. Every mutation is therefore an idempotent set of field values with clocks. Replaying one is harmless: the server compares each field's clock, and an equal clock is not newer. Many-to-many links (Tags on Subjects, from Cut 4) are rows with their own `deleted` field, so they fit the same vocabulary.
- **Ordering.** Send in `n` order, one batch in flight at a time, applied in array order inside one server transaction per mutation. This is enough for the only real ordering need, a parent before its children. Soft deletes help here: a Task whose Subject was deleted on another device still has a valid Subject row (the tombstone), so there are no foreign-key failures to retry around. Replicache solves the same problem with a per-client counter and tells servers to ignore mutation ids at or below the stored one and ids more than one ahead ([server push](https://doc.replicache.dev/reference/server-push)); with one batch in flight and deletion on acknowledgement, a plain UUID is enough.
- **Idempotency.** Two layers. (1) Field clocks make a replay a no-op. (2) The server records `mutationId` in an `applied_mutation` table in the same transaction, so a replay returns `duplicate` without touching rows. **Observed:** the second send of the same mutation returned `duplicate` and changed nothing (appendix). Without layer 2 a replay would still rewrite the row and take a new `seq`, waking every other device for nothing, so also skip the write when no field changed. Prune the table by age (30 days is a guess, Judgement); after pruning, layer 1 still protects.
- **Retries.** On network errors, 408, 429 and 5xx: exponential backoff with jitter, reset on success; drain again on app start, on the `online` event, on `visibilitychange` to visible, and shortly after each local write. **There is no background drain on iPhone** ([ADR-0001](../docs/adr/0001-pwa-only-no-native-wrapper.md)), and Background Sync was denied in Brave (`research/large-offline-copies`), so do not design around either.
- **A bad mutation must not block the queue.** The server returns **200 with a result per mutation** (`applied`, `duplicate`, or `rejected` with a reason). Rejected ones move to `failed` and show in a list the owner can read, retry or discard. This copies PowerSync's rule that a 4xx "will block the PowerSync client's upload queue" ([writing client changes](https://docs.powersync.com/usage/installation/app-backend-setup/writing-client-changes), via `research/local-first-sync`) and Replicache's "the server must still mark the mutation as processed" for permanent errors. TanStack's offline guide treats 404, 405, 409, 410 and 422 as permanent and 408 and 429 as recoverable, which fits.
- **Several tabs.** Only one tab should drain. Use `navigator.locks.request('chronos-outbox', { ifAvailable: true }, ...)`; Web Locks is Baseline "widely available" and Safari 15.4+ (MDN, BCD). If it is missing, idempotency makes a double drain harmless. TanStack's executor uses the same order of preference (Web Locks, then `BroadcastChannel`).
- **Coalescing (optional, Cut 2).** Before sending, merge `pending` entries that set the same field on the same entity, keeping the last. Never touch `sending` entries, and never merge across a `create` or `delete`.
- **Eviction.** The outbox is the one place holding the only copy of the owner's work. Show a warning when `navigator.storage.persisted()` is false and the outbox is not empty, as `research/large-offline-copies` advises for the upload queue. File changes keep their own queue and base revision as decided in [What can be kept offline, and how are file Conflicts resolved?](https://github.com/MatyasMayer/Chronos/issues/27); it is a second table, not a second mechanism, and it never holds file bytes (those sit in OPFS).

### When the schema changes (Judgement)

- **Local database upgrades** are Dexie `version(n).upgrade()` steps that also rewrite `outbox` rows. A version with an upgrader is never edited afterwards ([Dexie](https://dexie.org/docs/Tutorial/Design#database-versioning)).
- **Mutations carry `schemaV`.** The server accepts the current and the previous format and upgrades the old one on arrival, for one major version. A device that stays offline for months with queued edits is plausible (the owner's train and travel use), so the window must be generous, and the format must change rarely. TanStack's guide gives the same advice: stable names, or a migration for stored entries.
- **A server that no longer understands a field** answers `rejected` with `reason: "unknown-field"` for that field only and applies the rest. Unknown fields are stripped, not fatal.
- **Another tab on the old schema** gets `versionchange`; Dexie closes the database by default. Show "Chronos was updated, reload" and keep the queue. Nothing is lost, because the outbox lives in the database that is being upgraded.

### When the session changes (Judgement, consistent with `research/pwa-login-sessions`)

- **Expiry or a 401:** pause draining; do not count it as a failed attempt; keep every entry. Show "Sign in to send N changes". After a sign-in as the same owner, resume. The login finding already rules that expiry "must never touch local data".
- **Which owner, which server:** store `ownerId`, the server origin and the server `epoch` (section 3) in a `meta` row. If a later sign-in does not match, do not send: offer to export the queued changes as a file or discard them. For one owner this happens only after moving the instance to another domain or restoring a backup.
- **Explicit sign-out with entries waiting:** warn and offer "send first" (when online) or "keep on this device". Never clear the outbox silently.
- **WebSocket sessions** for Notes (Hocuspocus) have their own token, so a Note keeps saving locally in `y-indexeddb` and catches up on reconnect with no outbox entries.

## 3. Pull protocol: changes since a checkpoint, with no row missed

### 3.1 The problem, precisely

A client wants "everything that changed since I last looked". The obvious design stamps each row with an ever-growing number and the client remembers the highest number it saw. It fails when the number order and the finishing order differ.

- **Doc:** a sequence's `nextval` is "not reclaimed for re-use if the calling transaction later aborts", so gaps appear, and concurrent callers each receive a distinct value ([sequence functions](https://www.postgresql.org/docs/18/functions-sequence.html)). That page says nothing about commit order; the missing guarantee is the point.
- **Doc:** `xmin` is "the identity (transaction ID) of the inserting transaction for this row version" ([system columns](https://www.postgresql.org/docs/18/ddl-system-columns.html)). It is handed out when the transaction first writes, not when it finishes, and `xid` is 32 bits and wraps; the 64-bit `xid8` does not ([transaction IDs](https://www.postgresql.org/docs/18/transaction-id.html)). `now()` is the transaction's start time (PostgreSQL docs, not re-read today).
- **The failure, step by step:** transaction A takes number 41 and keeps working (an import, a slow request). Transaction B takes 42 and finishes. The client reads, sees 42 and stores checkpoint 42. A finishes. The next read asks for numbers above 42, so row 41 is never delivered, and stays missing until a full resync. The same happens with a transaction ID or a start timestamp. With one user this is rare but real: a device's batch of mutations, an Import run, the Hocuspocus store hook and a second device can overlap.
- **Observed** (8 connections, 150 transactions each, each held open a random 0 to 14 ms, one reader polling every 0 to 4 ms and remembering the highest number it saw):

| Stamp | Rows written | Rows read | Missed |
|---|---|---|---|
| `bigserial` taken at insert | 1,200 | 976 | **224** |
| Counter row bumped inside the transaction (3.3) | 1,200 | 1,200 | 0 |
| `xid8` plus snapshot horizon (3.4) | 1,200 | 1,200 | 0 |

### 3.2 The options

| Option | Correct? | Cost | Verdict |
|---|---|---|---|
| Highest `seq`, `xmin` or `updated_at` seen | No (above) | None | Reject |
| Re-read a window before the checkpoint ("lookback"), apply idempotently | Only if no write transaction outlives the window; cannot be proven | Extra rows each time | A heuristic, and a trap with long Import runs |
| **Counter row locked and bumped inside each write transaction** (Replicache's [Global Version strategy](https://doc.replicache.dev/strategies/global-version)) | **Yes**, by construction | Writes are serialised; a long write transaction blocks other writers | **Recommended: simplest, one integer checkpoint** |
| `xid8` stamp plus snapshot horizon (`pg_snapshot_xmin`) | Yes | No lock; but the checkpoint is a horizon, paging needs a composite cursor, and one open write transaction anywhere in the cluster stalls delivery | The lock-free fallback |
| Logical decoding (a replication slot, as Electric uses) | Yes, ordered by commit | A second process, `wal_level = logical`, slot management | Overkill for one user |
| `track_commit_timestamp` | Not examined | | Not evaluated |

### 3.3 Recommended: a counter row, taken first

**Doc (Replicache):** one `version` per space. Each mutation computes `nextVersion = version + 1`, stamps every changed row, and writes the new version before finishing. A read returns rows whose `lastModifiedVersion` is above the client's cookie, and the cookie is the current version. The page says "`GlobalVersion` functions as a global lock" and that "all pushes server-wide are serialized", and lists that as the downside (its example is 50 writes a second at 20 ms each). For one user the downside does not matter.

**Why it is correct (reasoning from the lock docs, confirmed by the Observed run):** the counter row is locked by the first transaction to update it, and PostgreSQL holds row locks until the transaction ends ([explicit locking](https://www.postgresql.org/docs/18/explicit-locking.html)). A second writer cannot get its number until the first has finished, so numbers are assigned in commit order. A reader that sees number 42 therefore also sees every number below it. If the first transaction rolls back, its increment rolls back too, so the next writer reuses the number and there is no gap. **Observed:** while A held number 3, B stayed blocked for the 400 ms I waited; after A rolled back, B received 3.

```sql
create table sync_state (
  id    int primary key check (id = 1),
  seq   bigint not null default 0,
  epoch uuid   not null default gen_random_uuid()
);
insert into sync_state default values;

create function stamp_seq() returns trigger language plpgsql as $$
begin
  update sync_state set seq = seq + 1 where id = 1 returning seq into new.seq;
  return new;
end $$;

-- on every synced table (it has seq, deleted and clocks columns):
create trigger task_stamp before insert or update on task
  for each row execute function stamp_seq();
create index on task (seq);
```

**Rules that make it work:**

1. **Take the lock first in every write transaction**: `update sync_state set seq = seq where id = 1` as the first statement, in one helper that every write path uses (API mutations, Import jobs, the Hocuspocus store hook). **Observed, why:** with only the trigger, two transactions that touched two rows in opposite order deadlocked (SQLSTATE 40P01, after about a second); with the lock taken first both finished in 6 ms. PostgreSQL's advice is the same: "acquire locks on multiple objects in a consistent order".
2. **Keep write transactions short.** An Import run that holds the lock for seconds blocks every user write meanwhile. Batch Imports (for example one Subject or 500 rows per transaction), and put only database calls inside a Prisma interactive transaction, never a network call.
3. **Gaps are fine.** `insert ... on conflict do update` fires both the insert and the update trigger, so the counter moved by two per upsert in my run (957 for 480 mutations). The client asks for `seq` above its checkpoint, so gaps do not matter. Do not rely on `seq` being dense.
4. **A trigger, not application code,** assigns `seq`, so a code path that forgets cannot skip it. The lock statement in rule 1 can be guarded too: have it call `set_config('chronos.locked', '1', true)` and let the trigger raise an error when that setting is missing (Judgement; not tested).
5. **Type:** `bigint`. Prisma 7 maps it to JavaScript `bigint`, which `JSON.stringify` cannot write, so send it as a string, or a number (safe below 2^53), in the API schema.

**The read, per table:** `select ... from task where seq > $after order by seq limit $n`. For several tables, take the first `n` rows of each, sort the union by `seq`, cut at the `n`th, and use the last `seq` kept as `next`. This is correct because the `n`th smallest value of the union is never larger than the `n`th value of any table that returned a full page, so no table can hide a row below the cut (Judgement, simple argument).

**Response (Judgement):** `{ epoch, rows, next, more, serverTime }`. The client applies a page and stores `next` in one Dexie transaction, so rows and checkpoint cannot disagree.

**Epoch.** A backup restore (`pg_dump` is the planned backup, per [ADR-0002](../docs/adr/0002-postgres-over-sqlite.md)) can put the counter back, and clients that are ahead would then never see new rows. Keep a random `epoch` in `sync_state`, return it with every read, and make the restore procedure run `update sync_state set epoch = gen_random_uuid()`. A client that sees a new epoch drops its entity tables and checkpoint, reads everything again, and **keeps its outbox and its Note bodies**; its pending changes are replayed on top. A request whose `after` is above the server's counter can get the same `reset` answer. Detecting a restore automatically (for example from `pg_control_system()`) was not examined.

**How soft deletes travel.** A delete is a field write: `deleted = true` with a clock. The trigger gives the row a new `seq`, and every device receives it as an ordinary row. A hard delete would be invisible to the read. The client keeps the tombstone locally. Dexie cannot index a boolean, because booleans are not valid IndexedDB keys, so store `deleted` as 0 or 1 or filter in code. **Do not purge tombstones in Cut 1 or 2** (Judgement: one user creates thousands of rows, not millions). If it is ever needed, record `purged_through_seq` and answer older checkpoints with `reset`. Imports follow [ADR-0004](../docs/adr/0004-imports-keep-owner-edits.md): an untouched missing future item is soft-deleted and restored if it returns, both as ordinary writes.

**Cascades are the trap.** Database-level `on delete cascade` removes rows without leaving tombstones, so no synced table may rely on it. Deleting a Subject must soft-delete its children in the same transaction, or the children must hide themselves while the Subject is deleted. Which of the two is right is a product question (see "Proposed conclusions").

**Prisma (Doc):**

- Prisma 7 has interactive transactions and `$queryRaw`/`$executeRaw` ([raw queries, v7](https://www.prisma.io/docs/orm/v7/prisma-client/using-raw-sql/raw-queries)), and hand-written SQL in a migration through `--create-only` ([customizing migrations](https://www.prisma.io/docs/orm/prisma-migrate/workflows/customizing-migrations), which documents v7). Triggers and functions go in that SQL. `Unsupported(...)` fields are left out of the generated client ([schema reference](https://www.prisma.io/docs/orm/reference/prisma-schema-reference)).
- Prisma ORM **8.0.1** is, per its [changelog](https://raw.githubusercontent.com/prisma/orm/HEAD/CHANGELOG.md), "the first stable release of Prisma 8", and it is now npm `latest` (the `@prisma/client` package is still at 7.10.1, because v8 has no such package). Queries go through `db.orm`, raw SQL through `db.raw.sql`, and the docs show `db.transaction` ([v8 intro](https://www.prisma.io/docs/orm/v8), [transactions](https://www.prisma.io/docs/orm/prisma-client/queries/transactions)). The v8 intro says to stay on 7 by pinning `prisma` and `@prisma/client`. The design needs only a transaction, raw SQL and hand-written migration SQL, but I did not run either line against it.
- **Unverified:** that Prisma's `create` and `update` return the trigger-assigned `seq`. PostgreSQL returns the post-trigger row from `RETURNING`, but I did not check what Prisma selects. Where it matters, read `seq` back with a raw query.

### 3.4 The lock-free alternative, tested

If serialising writes ever hurts, stamp each row with `pg_current_xact_id()` (an `xid8`, the top-level transaction's 64-bit ID) and read only rows whose stamp is below the snapshot's `xmin`.

- **Doc:** "`xmin`: Lowest transaction ID that was still active. All transaction IDs less than `xmin` are either committed and visible, or rolled back and dead" ([information functions](https://www.postgresql.org/docs/18/functions-info.html)). `pg_current_xact_id()` returns the top-level ID even inside a subtransaction.
- **Read:** one statement that computes `pg_snapshot_xmin(pg_current_snapshot())` as `h` and returns the rows with `checkpoint <= x and x < h`; the new checkpoint is `h`. One statement means one snapshot.
- **Observed:** a transaction A that had written and stayed open held the horizon at its own ID, and a row that C finished later (higher ID) was **not** delivered; once A finished, both arrived. An open transaction that had only read did **not** hold the horizon. An open transaction that had written to an unrelated table **did** hold it, because the horizon is cluster-wide. That last point is the cost: the Hocuspocus store hook or any other writer in the same database can delay delivery.
- **Cost:** many rows share a transaction ID, so paging needs a cursor of `(x, id)` and the plain integer checkpoint is gone. That is why it is the fallback.

## 4. Per-field last-write-wins

### 4.1 What to store per field

- **A value and a clock for every editable field,** kept in a `clocks` JSON map next to the columns (`{ "title": "<clock>", "due": "<clock>", "deleted": "<clock>" }`). A map in one `jsonb` column needs no migration when a field is added and works with Prisma's `Json`. One shared merge function in `packages/shared` runs on the server for incoming mutations and on the client for pulled rows, so both sides agree (Judgement).
- **Clock format: a hybrid logical clock (HLC) as a fixed-width string** that sorts as text: wall milliseconds, a logical counter, a device id. **Source:** Actual Budget's CRDT module uses exactly this, `2015-04-24T22:23:42.123Z-1000-0123456789ABCDEF` (ISO time, 4 hex digits of counter, 16-character node id), with `send()` computing `max(old, wall)` and bumping the counter when the wall time did not advance, and `recv()` merging a remote clock ([timestamp.ts](https://github.com/actualbudget/actual/blob/master/packages/crdt/src/crdt/timestamp.ts)). An HLC never goes backwards on one device even when its wall clock jumps back, and a clock that has seen a remote write stamps later edits after it.
- **Merge rule:** per field, the larger clock wins; equal clocks change nothing. **Observed** (merge function in the appendix): device B sent `title` at clock 2000 first; device A then sent `title` at clock 1000 plus `done` at 1001. The row kept B's title and took A's `done`. A different field is never lost because of a newer edit to another.
- **Group fields that must stay consistent into one register.** An Event's `start`, `end`, `allDay` and timezone share one clock, and so does its `recurrence` rule, so a merge can never produce an end before a start or half a recurrence rule. Task `due` is one field. Recurring Event exceptions are rows of their own, as `research/local-first-sync` already said.
- **Not covered by this:** Note bodies (Yjs) and file Resource contents (revision numbers and Conflicts, as decided in [What can be kept offline, and how are file Conflicts resolved?](https://github.com/MatyasMayer/Chronos/issues/27)).
- **Edit against delete.** `deleted` is a field like the others. **Observed:** after B deleted a Task (clock 3000), A's later-arriving edit to its title at clock 2500 was applied to the title, and the Task stayed deleted; a restore at clock 4000 brought it back. Whether an offline edit to an item deleted elsewhere should restore it is a product question. The file rule says Chronos offers a restore ([What can be kept offline, and how are file Conflicts resolved?](https://github.com/MatyasMayer/Chronos/issues/27)); nothing yet says that for Tasks and Events.

### 4.2 Whose clock decides

| Choice | Right when | Wrong when |
|---|---|---|
| Device wall clock, raw | Clocks are right | One wrong device (a year ahead) wins every field forever |
| Order of arrival at the server | All writes are online: arrival order is edit order | Offline edits: the device that reconnects last wins, whatever the edit time |
| **HLC from the device clock, corrected by the server's time, clamped by the server** | Almost always; the error is the clock jump since the last contact | Only if a device clock was changed while offline |

**Cut 1 (writes need a connection): the server stamps the clocks.** Every write reaches the server at the moment of the edit, so server time and arrival order are exact and no device clock is trusted. The `clocks` column ships in Cut 1 so Cut 2 changes no schema (Judgement).

**Cut 2 (offline editing): the device stamps, with a server offset.**

1. Every server response carries `serverTime`. The device stores `skew = serverTime - Date.now()` (less half the round trip) in `meta`.
2. A new clock is `max(Date.now() + skew, lastWall) ` with the counter bumped when equal. This keeps a device's own edits ordered even if its clock jumps back.
3. **A new install reads before it writes** (it must sign in, which needs the server), so the skew is known before any offline edit.
4. The server **clamps** any incoming field clock whose wall part is more than a few minutes past its own time to the server time, and stores the clamped clock. Actual Budget throws `ClockDriftError` beyond 5 minutes (`maxDrift: 5 * 60 * 1000`); Chronos must not reject, because that would strand the owner's real edit. Clamp and apply.
5. A device clock that is far behind and has no recent skew can lose a field it should have won. The loss is one field's value, and it needs the same field edited on two devices while both are offline, which is rare for one person (Judgement).
6. Optional: keep the overwritten value for 30 days (an `overwritten` log) and show "Your edit to X on the iPhone was replaced by a newer one", so a wrong winner is recoverable. Not required.

**Unverified refinement:** within one session, `performance.now()` is monotonic, so a jump of `Date.now()` against it can be detected and the skew corrected. Across restarts nothing detects a clock change.

### 4.3 Imports and the owner (extends ADR-0004)

[ADR-0004](../docs/adr/0004-imports-keep-owner-edits.md) says an edited field "stops following its Import" and that "each imported item stores ... which fields the owner has edited". A pure clock comparison cannot do that: an Import run that happens at 10:00 would beat an offline owner edit made at 09:00 and received at 11:00, even though the owner's edit must win.

**Judgement:** rank before clock. Prefix every clock with one character, `1` for an owner write and `0` for an Import write, so the text comparison is by origin first and time second. Then:

- an Import write beats an earlier Import write only;
- an owner write beats any Import write and any older owner write;
- the set of "fields the owner has edited" is simply the fields whose clock starts with `1`, so nothing needs a separate flag.

I did not run this variant; it is a prefix on strings the tested merge already compares.

## 5. Living next to `y-indexeddb`, the service worker cache and OPFS Offline copies

### 5.1 One origin, four stores

| Store | Holds | Written by | Notes |
|---|---|---|---|
| IndexedDB database `chronos` (Dexie) | Entities, `outbox`, `meta` (device id, skew, epoch, checkpoint, owner), Pin state, the index of Offline copies, the queue of pending file uploads | The data layer only | The one thing the UI reads |
| IndexedDB database `note:<id>`, one per Note | The Yjs updates of that Note | `y-indexeddb` | See 5.2 |
| OPFS `offline/<resourceId>/<revision>` and `pending/<uploadId>` | File contents of Offline copies and queued uploads | A dedicated worker (`research/large-offline-copies`) | Bytes never go through Dexie |
| Cache Storage | The app shell, through the service worker precache | `vite-plugin-pwa` | Nothing else |

**Rules (Judgement unless marked):**

1. **The service worker never caches API responses** (`/sync`, `/mutations` and the rest). The UI reads Dexie only, so there is exactly one offline copy of each fact and no second staleness to reason about.
2. **They share one quota and are evicted together.** WebKit evicts whole origins in least-recently-used order under storage pressure ([WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/)); the earlier findings recorded the 60% and 80% limits and that `persist()` was granted in the iPhone smoke test. Call `persist()` on every start until it returns true, and keep the "outbox not empty and `persisted()` false" warning from section 2.
3. **Check consistency at start.** After an eviction the stores can disagree: OPFS files without Pin rows are deleted, and Pin rows whose file is missing are shown as "needs re-download", as `research/large-offline-copies` advises. If `chronos` comes back empty, treat it as a new device: read everything again.
4. **IndexedDB transactions are per database.** A Note's title (a Dexie row) and its body (another database) can never change atomically. That is fine, because they are independent registers; the body is never part of the outbox.
5. **Each database upgrades on its own.** A Dexie upgrade does not touch `note:*` databases, and `versionchange` on one does not close the others.

### 5.2 `y-indexeddb`

- **Source:** `new IndexeddbPersistence(docName, ydoc)` opens `idb.openDB(name, ...)` with the document name as the database name, and two object stores, `updates` (auto-increment) and `custom`. It compacts to one snapshot after `PREFERRED_TRIM_SIZE = 500` updates, debounced by 1 s. The file has no `BroadcastChannel` or other cross-tab logic ([source](https://github.com/yjs/y-indexeddb/blob/master/src/y-indexeddb.js)).
- **Source:** the last release is 9.0.12 of 2023-11-02; the last commit on `master` is a typo fix merged on 2025-02-12. It is small, stable and effectively unmaintained (Judgement). The `@hocuspocus/provider` 4.11.0 package contains no `BroadcastChannel` either (I searched its `dist` and `src`), so two tabs on the same Note each keep their own server connection and their own persistence; Yjs merges them when they meet, which is safe.
- **Consequence:** one database per Note. Notes are "offline on every device" ([What can be kept offline, and how are file Conflicts resolved?](https://github.com/MatyasMayer/Chronos/issues/27)), and a Y.Doc only reaches IndexedDB while a provider runs for it, so Cut 1 needs a **Note warmer**: for each Note whose server body version is newer than the local one, open a provider, wait for `synced`, destroy it, one Note at a time, only while the app is open and online. The Note's row needs a `bodyVersion` that the server bumps when Hocuspocus stores the document, through the same stamped write as everything else, so the data pull announces "this Note changed" (Judgement; I did not check Hocuspocus's store hook).
- **Alternative: y-dexie** (4.4.0, 2026-06-16, Apache-2.0). It stores each Y property's updates in its own IndexedDB table inside the Dexie database, "the local setup works on its own" without Dexie Cloud, and `DexieYProvider.release()` reference-counts documents ([README](https://cdn.jsdelivr.net/npm/y-dexie@4.4.0/README.md)). One database for everything is attractive, but the README gives no maturity statement, no multi-tab notes and no example with Hocuspocus, and BlockNote documents `y-indexeddb`, not y-dexie ([collaboration](https://www.blocknotejs.org/docs/features/collaboration)).
- **Judgement:** start Cut 1 with `y-indexeddb` behind a small `NoteBodyStore` interface, because BlockNote documents it. **Measure on the iPhone with a few hundred Notes** whether many small databases behave (I found no documented database-count limit and did not test one). If they do not, or if reload health checks get awkward, move bodies to y-dexie in Cut 2 behind the same interface.

## 6. Recommendation: Cut 1, and how it grows into Cut 2

**Use Dexie 4 from the first day of Cut 1, with the server side of the pull and mutation protocol already in place. Cut 2 then adds a queue, not a new layer.**

### Cut 1 (saves online, reads offline, built for sync)

- **Server:** the `sync_state` counter and the `stamp_seq` trigger on every synced table; columns `id` (UUIDv7, made by the device or by the server for Imports; PostgreSQL 18 also has `uuidv7()`, [release notes](https://www.postgresql.org/docs/18/release-18.html)), `seq`, `deleted`, `clocks`; one write helper that locks the counter first; no database cascades; `GET /sync?after=` (rows, `next`, `more`, `epoch`, `serverTime`) and `POST /mutations` returning a result per mutation. The server stamps the clocks.
- **Client:** one Dexie database `chronos` with a table per entity and a `meta` table; a repository interface (`useTasks(...)`, `repo.task.set(id, fields)`) is the only thing components import, backed by `useLiveQuery`. Reads never touch the network. A sync loop reads pages into Dexie in one transaction per page with the checkpoint, on login, on app start, on `visibilitychange`, after each acknowledged write, and while the app is open on a timer.
- **Writes:** `repo.task.set` calls `POST /mutations` with one mutation (a UUIDv7 and field values) and applies the returned rows to Dexie on success. Offline, it fails with "needs a connection", as [What's in v1 and in what order?](https://github.com/MatyasMayer/Chronos/issues/10) decided. Because the mutation format and the server code are the Cut 2 ones, nothing on the server changes later.
- **Notes:** BlockNote on Yjs, `y-indexeddb` per Note, Hocuspocus to the server, plus the Note warmer so every Note is readable offline.
- **Defences:** `openDb()` wrapper, health read on `visibilitychange`, one guarded reload, `persist()` on start (section 1 and 5).
- **Deliberately not in Cut 1:** the `outbox` table, device-stamped clocks, coalescing, the failed-changes list, offset correction.
- **Do not:** hold entities in TanStack Query; pull by `updated_at` or Prisma's `@updatedAt`; hard-delete; use autoincrement ids; let a component call `fetch` for entity data.

### Cut 2 (sync engine and full offline editing)

1. Bump the Dexie version: add `outbox`; the upgrader needs no data change.
2. Change `repo.*.set` from "call the server, then apply" to "apply locally and queue, in one Dexie transaction", and add the drain loop (Web Locks, backoff, per-mutation results, 401 pause). The signature the components use does not change.
3. Stamp clocks on the device with the server offset; the server's clamp and the rank prefix for Imports are already in `apply`.
4. Run the shared merge function on pulled rows, so a pending local edit survives a pull.
5. Add the failed-changes list and the "N changes waiting" and "Sign in to send" states.
6. Recheck TanStack DB (1.0 stable? IndexedDB collection stable? Safari notes?) and y-dexie. Either swap happens behind the repository and `NoteBodyStore` interfaces.

### What would change this recommendation

- A Safari field test on the real iPhone that shows Dexie, or many `note:*` databases, failing in the Home Screen app.
- TanStack DB 1.0 with a stable IndexedDB collection and Safari coverage, before Cut 2 starts.
- Prisma 8 turning out unable to run a transaction with raw SQL and hand-written migrations (then stay on 7 or use plain SQL for the sync endpoints).

## Open product questions this raised

1. **Deleting a Subject:** do its Tasks, Events, Notes and Resources become soft-deleted too, or do they hide while the Subject is deleted (and come back if it is restored)? The sync design needs one of them.
2. **Edit against delete for Tasks and Events:** should an offline edit to an item deleted elsewhere restore it (as the decision for files does) or be dropped?
3. **Offline search:** [What can be kept offline, and how are file Conflicts resolved?](https://github.com/MatyasMayer/Chronos/issues/27) says offline search covers names, Notes and metadata. Dexie has no full-text search, so a local index (an in-memory library over Dexie, or SQLite with FTS5) is needed. I did not research it.

## Proposed conclusions

The owner decides which to adopt. None contradicts an existing ADR; the first two extend ADR-0001 and ADR-0004.

**ADR**

1. **The UI reads one local Dexie store through a repository layer.** Dexie 4 with `dexie-react-hooks` from Cut 1; TanStack Query only for transient server state; TanStack DB rechecked at the start of Cut 2; Safari defences (`openDb()`, health read, one guarded reload, `persist()`). Alternatives rejected: TanStack Query persister (a request cache, rewritten in Cut 2), `idb` (rebuilds what Dexie has), RxDB (paid IndexedDB storage), Zero (no offline writes).
2. **Devices pull changes by a counter stamped inside the write transaction.** One `sync_state` row locked first in every write transaction, a trigger stamping `seq`, one integer checkpoint, soft deletes as rows, tombstones never purged, an `epoch` bumped by the restore procedure. Records the rejected options (sequence or `xmin` high-water mark, lookback window, `xid8` horizon as the lock-free fallback).
3. **Edits are idempotent field writes in a first-in-first-out outbox, merged per field by hybrid logical clock, with the owner ranked above Imports.** UUIDv7 ids and mutation ids made on the device; a result per mutation, never a blocking 4xx; clocks server-stamped in Cut 1 and device-stamped with a server offset and a server clamp in Cut 2; clock prefix `1` owner and `0` Import (extends ADR-0004). Schema and session handling for queued edits as in section 2.

**Glossary term**

4. **Device:** a browser install of Chronos (the iPhone app, the Windows install) with its own local data, Pins, checkpoint and queue of unsent changes. The glossary already says Pins are "per device" without defining it, and the design needs a device identity for clocks and mutation ids.
5. **Clarify Conflict:** keep it for file Resources, and say "concurrent edit" for two devices changing the same field (resolved silently by the latest clock). No new term.

**Spec change**

6. **Data model:** every synced table has `id` (UUIDv7), `seq`, `deleted` and `clocks`; no database cascades on synced tables; the Subject-deletion rule (open question 1).
7. **Endpoints:** `GET /sync` and `POST /mutations` with the response shapes in sections 2 and 3; the Cut 1 writes use the same endpoint.
8. **Offline Notes:** a `bodyVersion` on each Note bumped by the Hocuspocus store, and the Note warmer; the `NoteBodyStore` interface.
9. **Visible states:** "needs a connection" (Cut 1 writes), "N changes waiting", "Sign in to send N changes", the failed-changes list, "Chronos needs to reload", the `persist()` warning.
10. **Restore procedure** (backups): bump `epoch` after restoring a dump. **Imports:** run in batched short transactions and write with the Import rank.
11. **Cut 1 scope line:** what is built and what is deferred, as in section 6.
12. **Recheck** [Which tech stack?](https://github.com/MatyasMayer/Chronos/issues/17) against Prisma ORM 8.0.1 (stable today, different client) or pin Prisma 7 explicitly.

## What is unverified

- **Everything browser-side.** No Dexie, IndexedDB, `BroadcastChannel`, Web Locks or service worker code was run, and nothing on an iPhone. Dexie's, TanStack's and WebKit's behaviour comes from docs, changelogs and bug threads.
- **Whether WebKit bug 309386's page-side fix is in iOS 27.** The Safari 27.0 notes name the worker half only (my read of that page stopped 17 KB short), and I did not read the 27.1 to 27.3 notes for storage entries. Whether the Home Screen app is affected by the connection-lost bugs at all is unknown.
- **The counter design through Prisma.** I ran it with `pg` against PostgreSQL 19.0 beta, not PostgreSQL 18, and not through Prisma 7 or 8: interactive transaction plus raw lock statement, whether `create` and `update` return the trigger's `seq`, and the v8 `db.transaction` and `db.raw` forms are all unrun. I did not measure latency or throughput of the serialised writes; the stress run only showed correctness with 8 writers.
- **The rank-prefix merge and the `chronos.locked` guard** were not run. **The skew correction** and its `performance.now()` refinement were not run, and no clock was changed on a real device.
- **Many `y-indexeddb` databases** (one per Note) on iPhone; any database-count limit; the Note warmer and the Hocuspocus store hook (not read); `y-dexie` multi-tab and Hocuspocus use.
- **TanStack DB and `offline-transactions` in Safari,** and their behaviour at scale; the IndexedDB collection's memory use with real data.
- **Zero's offline page is undated;** PowerSync's licence readings disagree between `research/local-first-sync` and GitHub; LiveStore, Evolu and PGlite were checked on npm metadata only; `track_commit_timestamp` was not evaluated.
- **An automatic restore detector** (for example `pg_control_system()`) and **offline search indexing** were not researched.
- **Dexie's team size and funding** are inferred from release cadence and issue threads, not from a source.

## Appendix: what I ran

All with Node 26.13.1, `pg` 8 and `embedded-postgres` 19.0.0-beta.20 (PostgreSQL 19.0), 2026-12-23. The scripts were temporary and are not kept.

**Stress test (3.1).** Three tables with 8 writer connections, 150 transactions each, a random 0 to 14 ms open time, one reader polling every 0 to 4 ms and keeping the highest stamp it saw. Writers inserted `w` and took `n bigserial` (naive), or ran `update ctr set v = v + 1 where id = 1 returning v` first (counter), or relied on `x xid8 not null default pg_current_xact_id()` (horizon). The horizon reader ran one statement per poll:

```sql
select h.h::text as h, r.id
from (select pg_snapshot_xmin(pg_current_snapshot()) as h) h
left join horizon r on $1::text::xid8 <= r.x and r.x < h.h
```

and stored `h` as its next checkpoint. Results: naive 976 of 1,200 read; counter 1,200; horizon 1,200.

**Horizon scenario (3.4).** Connection A wrote a row and stayed open (its ID was 665); C wrote a row and finished. The read returned horizon 665 and no rows. After A finished: horizon 667, both rows. An open read-only transaction did not hold the horizon; an open transaction that had written to another table did.

**Counter and deadlock (3.3).** `task(id, title, seq)` with the `stamp_seq` trigger. A updated row 1 and stayed open; B's update of row 2 stayed blocked for 400 ms; after A rolled back, B got the number A had held. Two transactions updating rows 1 and 2 in opposite order, trigger only: one failed with 40P01. The same with `update sync_state set seq = seq where id = 1` first: both finished in 6 ms.

**Merge and mutation scenario (4.1, section 2).** `task(id uuid, title, done, clocks jsonb, deleted, seq)`, an `applied_mutation(id)` table, and a send routine that (1) locked the counter, (2) inserted the mutation id with `on conflict do nothing` and stopped on a duplicate, (3) read the row `for update`, (4) took each field whose clock was larger than the stored one, (5) wrote the row. Results: out-of-order sends merged as described in 4.1; a repeated mutation returned `duplicate`; a client reading by checkpoint saw the tombstone and the restore; **8 concurrent senders, 480 mutations over 12 Tasks, with a reader polling throughout: server and client agreed on every row (0 mismatches), and the final checkpoint equalled the counter (957).**
