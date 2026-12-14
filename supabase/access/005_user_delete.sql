-- User management: delete a user.
-- A user with no records anywhere (an account made by mistake, never used) is deleted completely: the profile and the
-- sign-in account. A user with history (they created, signed or own records) cannot be removed without breaking that
-- history, so «delete» there removes them from the user lists instead: sign-in is closed, admin rights are taken away,
-- the profile is kept only so old records still show their name. An archived user can be brought back.
-- Idempotent; no begin/commit of its own.

alter table profiles add column if not exists deleted_at timestamptz;

-- what still points to a user: table and number of rows, from every foreign key that would block the delete
create or replace function uc_admin_user_refs(p_user uuid) returns table (tbl text, n bigint)
language plpgsql stable security definer set search_path = public as $f$
declare r record; c bigint;
begin
  if not is_admin_user() then raise exception 'دسترسی مجاز نیست' using errcode = '42501'; end if;
  for r in
    select c2.conrelid::regclass as rel, a.attname as col
      from pg_constraint c2 join pg_attribute a on a.attrelid = c2.conrelid and a.attnum = c2.conkey[1]
     where c2.contype = 'f' and array_length(c2.conkey, 1) = 1 and c2.confdeltype in ('a', 'r')
       and c2.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
       and c2.conrelid <> 'public.profiles'::regclass
  loop
    execute format('select count(*) from %s where %I = $1', r.rel, r.col) into c using p_user;
    if c > 0 then tbl := r.rel::text; n := c; return next; end if;
  end loop;
  -- some tables keep a user's id without a foreign key: whoever has ever signed in is treated as having history
  if exists (select 1 from auth.users u where u.id = p_user and u.last_sign_in_at is not null) then tbl := 'auth.sign_in'; n := 1; return next; end if;
end $f$;
revoke execute on function uc_admin_user_refs(uuid) from public, anon;
grant execute on function uc_admin_user_refs(uuid) to authenticated;

-- p_mode: 'delete' (completely; only without records) · 'archive' (out of the lists, sign-in closed) · 'restore'
create or replace function uc_admin_delete_user(p_user uuid, p_mode text, p_reason text default null) returns text
language plpgsql security definer set search_path = public as $f$
declare p profiles; others int;
begin
  if not is_admin_user() then raise exception 'دسترسی مجاز نیست' using errcode = '42501'; end if;
  if p_user = auth.uid() then raise exception 'نمی‌توانید حساب خودتان را حذف کنید'; end if;
  select * into p from profiles where id = p_user;
  if not found then raise exception 'کاربر پیدا نشد'; end if;
  if p_mode in ('delete', 'archive') and p.is_admin and p.account_status = 'active' then
    select count(*) into others from profiles where is_admin and account_status = 'active' and deleted_at is null and id <> p_user;
    if others = 0 then raise exception 'این تنها مدیر فعال سامانه است و حذف نمی‌شود'; end if;
  end if;

  if p_mode = 'delete' then
    if exists (select 1 from auth.users u where u.id = p_user and u.last_sign_in_at is not null) then
      raise exception 'این کاربر پیش‌تر وارد سامانه شده و ممکن است سابقه داشته باشد؛ «حذف از فهرست کاربران» را به‌کار ببرید';
    end if;
    insert into uc_audit (actor_id, target_id, category, action, detail)
    values (auth.uid(), p_user, 'account', 'delete', jsonb_build_object('mode', 'delete', 'email', p.email, 'full_name', p.full_name, 'reason', p_reason));
    begin
      delete from profiles where id = p_user;
      delete from auth.users where id = p_user;
    exception when foreign_key_violation then
      raise exception 'این کاربر در سامانه سابقه دارد و حذف کامل او سوابق را از بین می‌برد؛ «حذف از فهرست کاربران» را به‌کار ببرید';
    end;
    return 'deleted';
  elsif p_mode = 'archive' then
    update profiles set account_status = 'disabled', status_reason = coalesce(nullif(btrim(p_reason), ''), 'حذف‌شده توسط مدیر سامانه'),
           is_admin = false, deleted_at = now()
     where id = p_user;
    insert into uc_audit (actor_id, target_id, category, action, detail)
    values (auth.uid(), p_user, 'account', 'delete', jsonb_build_object('mode', 'archive', 'reason', p_reason));
    return 'archived';
  elsif p_mode = 'restore' then
    update profiles set deleted_at = null where id = p_user;
    insert into uc_audit (actor_id, target_id, category, action, detail)
    values (auth.uid(), p_user, 'account', 'create', jsonb_build_object('mode', 'restore'));
    return 'restored';
  end if;
  raise exception 'عملیات ناشناخته است';
end $f$;
revoke execute on function uc_admin_delete_user(uuid, text, text) from public, anon;
grant execute on function uc_admin_delete_user(uuid, text, text) to authenticated;
