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
