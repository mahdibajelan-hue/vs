-- What the AI services are used for: one row a day for each function, service and model — how many calls, how many tokens, how many failed.
-- Only counts: no text, no person. Written by the edge functions with the server's own key (functions/*/usage.ts), read by the system admin
-- in «مدیریت کاربران ← هوش مصنوعی». Idempotent; no begin/commit. Rollback: rollback/010_ai_usage.sql
create table if not exists ai_usage (
  day date not null, fn text not null, host text not null, model text not null,
  calls int not null default 0, failed int not null default 0, tokens_in bigint not null default 0, tokens_out bigint not null default 0,
  last_status int, last_at timestamptz not null default now(), primary key (day, fn, host, model)
);
alter table ai_usage enable row level security;
revoke all on ai_usage from public, anon, authenticated;

create or replace function ai_note(p_fn text, p_host text, p_model text, p_in bigint, p_out bigint, p_status int) returns void language sql security definer set search_path to 'public' as $f$
  insert into ai_usage as u (day, fn, host, model, calls, failed, tokens_in, tokens_out, last_status)
  values ((now() at time zone 'Asia/Tehran')::date, left(coalesce(p_fn, ''), 60), left(coalesce(p_host, ''), 120), left(coalesce(p_model, ''), 120), 1, case when p_status between 200 and 299 then 0 else 1 end, greatest(coalesce(p_in, 0), 0), greatest(coalesce(p_out, 0), 0), p_status)
  on conflict (day, fn, host, model) do update set calls = u.calls + 1, failed = u.failed + excluded.failed, tokens_in = u.tokens_in + excluded.tokens_in, tokens_out = u.tokens_out + excluded.tokens_out, last_status = excluded.last_status, last_at = now();
$f$;
create or replace function ai_usage_look(p_days int default 30) returns jsonb language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not is_admin_user() then raise exception 'not_allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.calls desc) from (
    select fn, host, model, sum(calls)::int calls, sum(failed)::int failed, sum(tokens_in)::bigint tokens_in, sum(tokens_out)::bigint tokens_out, max(last_at) last_at, (array_agg(last_status order by last_at desc))[1] last_status
    from ai_usage where day > (now() at time zone 'Asia/Tehran')::date - least(greatest(coalesce(p_days, 30), 1), 400) group by fn, host, model) x), '[]'::jsonb);
end $f$;
revoke all on function ai_note(text, text, text, bigint, bigint, int), ai_usage_look(int) from public, anon, authenticated;
grant execute on function ai_note(text, text, text, bigint, bigint, int) to service_role;
grant execute on function ai_usage_look(int) to authenticated;
notify pgrst, 'reload schema';
