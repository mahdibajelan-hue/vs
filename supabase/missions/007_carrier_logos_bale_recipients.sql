-- Missions 007 — carrier logos for the travel cards, uploaded by the system admin (public bucket «ms-carrier-logos»,
-- one file per carrier code), and who may receive a travel card in Bale (the applicant and the mission's travellers).
-- Idempotent; no begin/commit of its own. Rollback: supabase/execution/rollback/missions_007_rollback.sql

create table if not exists ms_carrier_logos (
  code text primary key check (code ~ '^[A-Z0-9]{2,6}$'),
  url text not null,
  updated_at timestamptz not null default now()
);
alter table ms_carrier_logos enable row level security;
drop policy if exists ms_carrier_logos_sel on ms_carrier_logos;
create policy ms_carrier_logos_sel on ms_carrier_logos for select to authenticated using (true);
drop policy if exists ms_carrier_logos_write on ms_carrier_logos;
create policy ms_carrier_logos_write on ms_carrier_logos for all to authenticated using (is_admin_user()) with check (is_admin_user());
grant select, insert, update, delete on ms_carrier_logos to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ms-carrier-logos', 'ms-carrier-logos', true, 524288, array['image/png', 'image/svg+xml', 'image/webp', 'image/jpeg'])
on conflict (id) do nothing;
drop policy if exists ms_carrier_logos_obj_read on storage.objects;
create policy ms_carrier_logos_obj_read on storage.objects for select using (bucket_id = 'ms-carrier-logos');
drop policy if exists ms_carrier_logos_obj_write on storage.objects;
create policy ms_carrier_logos_obj_write on storage.objects for insert to authenticated with check (bucket_id = 'ms-carrier-logos' and is_admin_user());
drop policy if exists ms_carrier_logos_obj_update on storage.objects;
create policy ms_carrier_logos_obj_update on storage.objects for update to authenticated using (bucket_id = 'ms-carrier-logos' and is_admin_user());
drop policy if exists ms_carrier_logos_obj_delete on storage.objects;
create policy ms_carrier_logos_obj_delete on storage.objects for delete to authenticated using (bucket_id = 'ms-carrier-logos' and is_admin_user());

-- the Bale recipients a sender may choose for a mission's cards: its applicant and every traveller with an account
create or replace function ms_bale_recipients(p_mission uuid)
returns table (user_id uuid, full_name text, linked boolean) language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(p.full_name, ''), p.email), exists (select 1 from ms_bale_links b where b.user_id = p.id)
    from profiles p
   where ms_can_view(p_mission)
     and p.id in (select requester_id from ms_missions where id = p_mission
                  union select user_id from ms_participants where mission_id = p_mission and user_id is not null);
$$;
revoke all on function ms_bale_recipients(uuid) from public, anon;
grant execute on function ms_bale_recipients(uuid) to authenticated;
