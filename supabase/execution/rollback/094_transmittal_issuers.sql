-- undo of execution/094: issuing goes back to ex_bd_may_issue without a code. The «method» column of the signatures stays.
create or replace function public.ex_bd_tr_steps() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    if not ex_bd_may_issue(new.project_id) then raise exception 'صدور ترانسمیتال با مدیر پروژهٔ مشاور طراح است؛ کارشناس مدرک آماده را در «کارهای من» بارگذاری می‌کند.'; end if;
    perform ex_bd_put_sign('tr_issue', new.id, new.project_id);
  elsif new.status is distinct from old.status and new.status in ('received', 'refused') then
    if not ex_bd_may_receive(new.project_id) then raise exception 'دریافت ترانسمیتال با رئیس مهندسی و طراحی پروژه است.'; end if;
    if new.status = 'received' then
      perform ex_bd_put_sign('tr_receive', new.id, new.project_id);
      perform ex_bd_route(c.id) from ex_eng_doc_cycles c where c.transmittal_id = new.id and c.result = 'pending';
    end if;
  end if;
  return new;
end $f$;
do $$ declare d text := pg_get_functiondef('public.ex_bd_routing(uuid)'::regprocedure); begin
  execute replace(d, ' ''may_transmit'', ex_bd_may_transmit(p_project), ''issuers'', ex_bd_issuers(p_project),', '');
end $$;
select ex_bd_mirror();
drop function if exists public.ex_tr_look(uuid), public.ex_tr_save(uuid, text, uuid[]), public.ex_bd_may_transmit(uuid), public.ex_dd_may_transmit(uuid), public.ex_bd_issuers(uuid), public.ex_dd_issuers(uuid), public.ex_tr_pool(uuid, text), public.ex_tr_listed(uuid, text);
drop table if exists ex_tr_issuers;
notify pgrst, 'reload schema';
