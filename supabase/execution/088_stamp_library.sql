-- execution/088: the electronic stamp comes in several designs, and every stamp has a code of its own. The QR code beside a
-- stamp opens the verification page (?verify=ST-…): which document and revision it belongs to, whether that revision is still
-- the current one, the rosette the paper must show, and — for whoever may see the project — the stamped page itself.
--   ex_eng_afd.stamps   each stamp now also keeps its design, code, rosette numbers and printed names
--   ex_stamp_look(code, sha256)  public: by the code on the paper, or by the fingerprint of a file
--   ex_bd_stamp_store   «already stamped» looks at the kinds of stamps only (codes differ every time)
-- Needs 086. Idempotent. Rollback: rollback/execution_088_rollback.sql
create index if not exists idx_ex_eng_afd_stamps on ex_eng_afd using gin (stamps jsonb_path_ops);
create index if not exists idx_ex_eng_afd_sha on ex_eng_afd (sha256);

do $$ declare d text; a text := 'and stamps @> p_stamps)'; begin
  d := pg_get_functiondef('public.ex_bd_stamp_store(uuid,uuid,uuid,text,text,bigint,text,jsonb)'::regprocedure);
  if position('kinds of stamps' in d) = 0 then
    if position(a in d) = 0 then raise exception 'ex_bd_stamp_store is not the expected version'; end if;
    execute replace(d, a, 'and stamps @> (select jsonb_agg(jsonb_build_object(''k'', x->''k'')) from jsonb_array_elements(p_stamps) x) /* kinds of stamps */)');
  end if;
end $$;

create or replace function public.ex_stamp_look(p_code text, p_sha256 text default null) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
declare c text := upper(btrim(coalesce(p_code, ''))); h text := lower(btrim(coalesce(p_sha256, ''))); a ex_eng_afd; d ex_eng_docs; y ex_eng_doc_cycles; s jsonb; n record; see boolean; live boolean;
begin
  if h !~ '^[0-9a-f]{64}$' then h := ''; end if;
  if c = '' and h <> '' then select x.stamps->0->>'code' into c from ex_eng_afd x where x.sha256 = h and x.stamps->0 ? 'code' order by x.uploaded_at desc limit 1; end if;
  if coalesce(c, '') !~ '^ST-[A-Z2-9]{10}$' then if c <> '' then perform esg_check_note('stamp', c, false); end if; return jsonb_build_object('found', false); end if;
  -- the copy in force first; a voided one still tells what it was
  select * into a from ex_eng_afd x where x.stamps @> jsonb_build_array(jsonb_build_object('code', c)) order by x.voided_at nulls first, x.uploaded_at desc limit 1;
  perform esg_check_note('stamp', c, a.id is not null);
  if a.id is null then return jsonb_build_object('found', false, 'code', c); end if;
  select z into s from jsonb_array_elements(a.stamps) z where z->>'code' = c limit 1;
  select * into d from ex_eng_docs where id = a.doc_id; select * into y from ex_eng_doc_cycles where id = a.cycle_id;
  select z.rev, z.result, z.result_on into n from ex_eng_doc_cycles z where z.doc_id = d.id and z.seq > coalesce(y.seq, 0) and z.result <> 'withdrawn' order by z.seq desc limit 1;
  live := a.voided_at is null and d.status <> 'superseded' and coalesce(y.result, '') = 'approved'; see := auth.uid() is not null and ex_can_view(d.project_id);
  return jsonb_build_object('found', true, 'code', c, 'kind', s->>'k', 'mark', case when s->>'k' = 'op' then 'OPR' when d.stream = 'basic' then 'AFD' else 'AFC' end, 'style', s->>'style', 'seed', s->'seed', 'on', s->>'on', 'who', s->>'who', 'ref', s->>'ref',
    'no', d.doc_no, 'title', d.title, 'rev', a.rev, 'state', case when not live then 'void' when n.result = 'approved' then 'old' when n.rev is not null then 'review' else 'ok' end, 'newer', n.rev,
    'file', case when h <> '' then exists (select 1 from ex_eng_afd x where x.sha256 = h and x.stamps @> jsonb_build_array(jsonb_build_object('code', c))) end,
    'can_see', see, 'project', case when see then (select coalesce(nullif(short_name, ''), official_name) from master_projects where id = d.project_id) end, 'path', case when see then a.file_path end);
end $f$;
revoke all on function public.ex_stamp_look(text, text) from public;
grant execute on function public.ex_stamp_look(text, text) to anon, authenticated;
select ex_bd_mirror();
notify pgrst, 'reload schema';
