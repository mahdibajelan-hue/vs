-- Trust center 003: everyone's identity level for the small mark beside profile photos, and the photo on the officer's
-- board. Only the level number (0-3) is shown to other users, never which steps are missing. Idempotent; no begin/commit.
-- Rollback: drop function esg_levels(); re-run esign/002 for esg_level_board.

create or replace function esg_levels() returns table (user_id uuid, level int)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  return query select p.id, esg_level(p.id) from profiles p where coalesce(p.account_status, 'active') = 'active';
end $$;
revoke all on function esg_levels() from public, anon;
grant execute on function esg_levels() to authenticated;

create or replace function esg_level_board() returns setof jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not esg_is_id_officer() then raise exception 'فهرست سطح‌ها فقط برای مدیر سامانه، مجری طرح و امور اداری طرح است' using errcode = '42501'; end if;
  return query select esg_level_detail(p.id) || jsonb_build_object('email', p.email, 'position', coalesce(p.position_title, ''), 'avatar', coalesce(p.avatar_url, ''))
                 from profiles p where coalesce(p.account_status, 'active') = 'active' order by p.full_name;
end $$;
revoke all on function esg_level_board() from public, anon;
grant execute on function esg_level_board() to authenticated;
