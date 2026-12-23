-- CreateTable
CREATE TABLE "sync_state" (
    "id" INTEGER NOT NULL,
    "seq" BIGINT NOT NULL DEFAULT 0,
    "epoch" UUID NOT NULL DEFAULT gen_random_uuid(),

    CONSTRAINT "sync_state_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subject" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "clocks" JSONB NOT NULL DEFAULT '{}',
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "seq" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "subject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task" (
    "id" UUID NOT NULL,
    "subject_id" UUID,
    "title" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "due" TEXT,
    "external_id" TEXT,
    "clocks" JSONB NOT NULL DEFAULT '{}',
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    "seq" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "applied_mutation" (
    "id" SERIAL NOT NULL,
    "mutation_id" UUID NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "applied_mutation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "subject_seq_idx" ON "subject"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "task_external_id_key" ON "task"("external_id");

-- CreateIndex
CREATE INDEX "task_seq_idx" ON "task"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "applied_mutation_mutation_id_key" ON "applied_mutation"("mutation_id");

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subject"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;
-- One counter row; every write transaction locks it first through lock_sync().
insert into sync_state (id) values (1);

create function lock_sync() returns bigint language plpgsql as $$
declare s bigint;
begin
  select seq into s from sync_state where id = 1 for update;
  if s is null then raise exception 'sync_state row is missing'; end if;
  perform set_config('chronos.locked', pg_current_xact_id()::text, true);
  return s;
end $$;

create function stamp_seq() returns trigger language plpgsql as $$
begin
  if current_setting('chronos.locked', true) is distinct from pg_current_xact_id()::text then
    raise exception 'chronos: write to % without lock_sync()', tg_table_name using errcode = 'CH001';
  end if;
  update sync_state set seq = seq + 1 where id = 1 returning seq into new.seq;
  return new;
end $$;

create trigger task_stamp before insert or update on task for each row execute function stamp_seq();
create trigger subject_stamp before insert or update on subject for each row execute function stamp_seq();
