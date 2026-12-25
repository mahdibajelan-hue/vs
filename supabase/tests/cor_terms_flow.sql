-- The company's words (supabase/correspondence/008): who may write them, what is refused. Rolled back. Needs a user in cor_people with can_manage and one without.
begin;
do $t$
declare a uuid; b uuid; t uuid; n int;
begin
  select user_id into a from cor_people where can_manage limit 1; select id into b from profiles p where not exists (select 1 from cor_people c where c.user_id = p.id) and not coalesce(p.is_admin, false) limit 1;
  if a is null or b is null then raise notice 'skipped: no such users'; return; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true); set local role authenticated;
  t := cor_term_save(null, '{"term":" صورت‌وضعیت ","wrong":["صورت وضعیت","صورت وضعیت","x"],"en":"Statement"}');
  select cardinality(wrong) into n from cor_terms where id = t; if n <> 1 then raise exception 'wrong forms: %', n; end if;
  begin perform cor_term_save(null, '{"term":"صورت وضعیت"}'); raise exception 'taken term accepted'; exception when others then if sqlerrm <> 'term_taken' then raise; end if; end;
  begin insert into cor_terms (term) values ('q'); raise exception 'direct write accepted'; exception when insufficient_privilege then null; end;
  reset role; perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from cor_terms; if n <> 0 then raise exception 'outsider reads %', n; end if;
  begin perform cor_term_save(null, '{"term":"abc"}'); raise exception 'outsider writes'; exception when insufficient_privilege then null; end;
  raise notice 'terms ok';
end $t$;
rollback;
