-- AlterTable
ALTER TABLE "task" ADD COLUMN     "cancelled" BOOLEAN NOT NULL DEFAULT false;
create function refuse_delete() returns trigger language plpgsql as $$
begin raise exception 'chronos: hard delete on %', tg_table_name using errcode = 'CH002'; end $$;
create trigger task_no_delete before delete on task for each row execute function refuse_delete();
create trigger subject_no_delete before delete on subject for each row execute function refuse_delete();
