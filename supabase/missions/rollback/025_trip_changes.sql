-- Undo of missions 025. The columns kind/detail/closed_* and the forms already made stay (they are history); open cancel/change/extend forms must be closed first.
do $c$ begin if exists (select 1 from ms_ticket_requests where kind <> 'book' and status in ('awaiting_signatures', 'sent')) then raise exception 'open cancel/change/extend forms exist: close them first'; end if; end $c$;
drop trigger if exists ms_request_signed on ms_form_signatures;
do $n$ declare d text; i int; j int; begin
  d := pg_get_functiondef('my_mission_notifications()'::regprocedure);
  i := position('  for r in select * from ms_my_requests() loop' in d);
  if i > 0 then
    j := position('  return v;' || E'\n' || 'end' in substr(d, i));
    execute left(d, i - 1) || $x$  for r in
    select t.id, t.seq, t.status, t.directions, t.created_at, t.sent_at, t.issued_at, m.id mid, m.code, m.requester_id, m.approver_id
      from ms_ticket_requests t join ms_missions m on m.id = t.mission_id
     where t.status in ('awaiting_signatures', 'sent') or (t.status = 'issued' and t.issued_at > now() - interval '7 days')
     order by t.created_at desc limit 200
  loop
    add_item := null;
    if r.status = 'awaiting_signatures' then
      if r.requester_id = me and not exists (select 1 from ms_form_signatures s where s.request_id = r.id and s.slot = 'requester' and s.revoked_at is null) then
        add_item := 'فرم درخواست تهیهٔ بلیت منتظر امضای شما (متقاضی)';
      elsif r.requester_id <> me and (r.approver_id = me or is_mgr) and not exists (select 1 from ms_form_signatures s where s.request_id = r.id and s.slot = 'manager' and s.revoked_at is null) then
        add_item := 'فرم درخواست تهیهٔ بلیت منتظر امضای شما (مجری طرح)';
      elsif is_aa then
        add_item := 'فرم درخواست تهیهٔ بلیت: امضا و ارسال برای پشتیبانی';
      end if;
    elsif r.status = 'sent' and is_sup then
      add_item := 'درخواست تهیهٔ بلیت / خودرو منتظر اقدام پشتیبانی';
    elsif r.status = 'issued' and r.requester_id = me then
      add_item := case when r.directions = array['back'] then 'بلیت برگشت شما تهیه شد؛ مشخصات را ببینید' else 'بلیت / خودروی مأموریت شما تهیه شد؛ مشخصات را ببینید' end;
    end if;
    if add_item is not null then
      v := v || jsonb_build_object('id', 'mst-' || r.id || '-' || r.status, 'source', 'missions', 'module', 'missions',
        'severity', case when r.status = 'issued' then 'info' else 'action' end, 'title', r.code, 'body', add_item, 'recordId', r.mid,
        'at', coalesce(r.issued_at, r.sent_at, r.created_at));
    end if;
  end loop;
$x$ || substr(d, i + j - 1);
  end if;
  d := pg_get_functiondef('inbox_my_items()'::regprocedure);
  i := position('  -- missions 025:' in d);
  if i > 0 then
    j := position('''issue'');' in substr(d, i));
    execute left(d, i - 1) || ltrim(substr(d, i + j + length('''issue'');') - 1), E'\n');
  end if;
  d := pg_get_functiondef('ms_send_ticket_request(uuid, text)'::regprocedure);
  execute replace(d, 'perform ms_apply_change(r.id);' || E'\n  ', '');
  d := pg_get_functiondef('ms_issue_ticket_request(uuid, text)'::regprocedure);
  execute replace(d, E'\n  if r.kind = ''cancel'' then raise exception ''penalty_required''; end if;', '');
  d := pg_get_functiondef('ms_request_return(uuid, date, text, text, text)'::regprocedure);
  execute replace(replace(d, 'note, detail)', 'note)'), ', ''{"later": true}''::jsonb)', ')');
  d := pg_get_functiondef('ms_revoke_signatures_on_change()'::regprocedure);
  execute replace(d, ' and r.kind = ''book''', '');
end $n$;
drop function if exists ms_my_requests(), ms_request_title(text, boolean, text[]), ms_request_change(uuid, text, text[], text, text, jsonb, date), ms_ticket_refund(uuid, jsonb, text), ms_close_ticket_request(uuid, text), ms_apply_change(uuid), ms_request_signed(), ms_ticket_copy(uuid, text[]);
notify pgrst, 'reload schema';
