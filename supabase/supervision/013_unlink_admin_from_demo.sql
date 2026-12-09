-- 013 — the demo projects (DEMO-42-SM, MAT-DEMO-48) had the administrator's account linked to the made-up supervisor
--       «مهندس حسین کریمی», so «ورود و خروج من» opened first and showed only those two test projects. The link is removed
--       (the team row keeps the name; sv_team_sync clears sv_people.user_id). The old links are kept in
--       sv_demo_unlinked so rollback/013_unlink_admin_from_demo.sql can put them back.
create table if not exists sv_demo_unlinked (team_id uuid primary key, user_id uuid not null, at timestamptz not null default now());
alter table sv_demo_unlinked enable row level security;
revoke all on sv_demo_unlinked from anon, authenticated;

with t as (
  select t.id, t.user_id from master_project_team t
  join master_projects mp on mp.id = t.project_id
  join profiles p on p.id = t.user_id
  where mp.project_id_code in ('DEMO-42-SM', 'MAT-DEMO-48')
    and t.position_key in ('site_supervisor', 'supervision_head', 'employer_rep')
    and trim(t.person_name) = 'مهندس حسین کریمی'
    and p.is_admin
), saved as (
  insert into sv_demo_unlinked (team_id, user_id) select id, user_id from t on conflict (team_id) do nothing returning team_id
)
update master_project_team set user_id = null where id in (select id from t);
