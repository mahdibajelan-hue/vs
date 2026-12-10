-- 025 — «سابقهٔ ارسال هشدارها»: for each issue, who was alerted, by which channel, how many times, when first and last,
-- and whether they read it — evidence for «I was not told». Read from the notification outbox (nothing new is stored).
--   * in-app alerts count as delivered when made (they show in the person's bell); «read» when the person opened them;
--   * Bale / SMS / e-mail count as delivered only when actually sent (sent_at); queued, skipped and failed are shown apart;
--   * bale_linked tells whether the person had linked Bale at all.
-- Who may see it: the system admin, or a manager of the issue's project in the issues module (im_can_manage).
-- Idempotent. Rollback: rollback/025_delivery_report.sql

create or replace function im_notif_delivery_report(p_days integer default 90, p_project uuid default null, p_issue uuid default null)
returns table (
  issue_id uuid, issue_code text, issue_title text, project_id uuid, project_name text, issue_stage text,
  recipient_id uuid, recipient_name text, bale_linked boolean, channel text,
  alerts integer, delivered integer, read_count integer, waiting integer, not_sent integer,
  first_at timestamptz, last_at timestamptz, first_read_at timestamptz, max_level smallint, rules text[], last_error text
)
language sql stable security definer set search_path = public as $$
  with o as (
    select x.* from im_notif_outbox x
    join im_issues i on i.id = x.issue_id
    where x.risk_id is null
      and x.created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 90), 730)))
      and (p_project is null or i.project_id = p_project)
      and (p_issue is null or x.issue_id = p_issue)
      and (is_admin_user() or im_can_manage(i.project_id))
  )
  select i.id, i.code, i.title, i.project_id,
         coalesce((select coalesce(nullif(mp.short_name, ''), mp.official_name) from rasta_project_mappings m join master_projects mp on mp.id = m.master_project_id
                    where m.source_module = 'issues' and m.source_project_id = i.project_id and m.status = 'confirmed' limit 1), p.name, ''),
         i.stage,
         o.recipient_id, coalesce(pr.full_name, ''), exists (select 1 from im_bale_links b where b.user_id = o.recipient_id), o.channel,
         count(*)::int,
         count(*) filter (where o.channel = 'in_app' or o.sent_at is not null)::int,
         count(o.read_at)::int,
         count(*) filter (where o.channel <> 'in_app' and o.status = 'queued')::int,
         count(*) filter (where o.channel <> 'in_app' and o.status in ('skipped', 'failed'))::int,
         min(coalesce(o.sent_at, o.created_at)), max(coalesce(o.sent_at, o.created_at)), min(o.read_at), max(o.level),
         array_agg(distinct o.rule_key), (array_agg(nullif(o.last_error, '') order by o.id desc) filter (where nullif(o.last_error, '') is not null))[1]
  from o
  join im_issues i on i.id = o.issue_id
  left join im_projects p on p.id = i.project_id
  left join profiles pr on pr.id = o.recipient_id
  group by i.id, i.code, i.title, i.project_id, p.name, i.stage, o.recipient_id, pr.full_name, o.channel
  order by max(coalesce(o.sent_at, o.created_at)) desc, i.code, pr.full_name, o.channel
  limit 3000;
$$;
revoke all on function im_notif_delivery_report(integer, uuid, uuid) from public, anon;
grant execute on function im_notif_delivery_report(integer, uuid, uuid) to authenticated;
