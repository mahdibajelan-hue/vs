-- finance/007: a certificate is «paid» when what it really owes has been paid. The certified amount is the accepted work
-- (gross less retention); advance recovery, tax and insurance come off it in payable_amount, so a certificate paid in full
-- used to stay «partially paid». Same rule as certificateOwed (src/modules/finance/lib/financeCalc.ts): the whole work
-- accepted → the payable amount; less certified → no more than that; with a currency part → the certified figure, as
-- before (its currency share is settled apart). Existing rial certificates are put right. Idempotent. Rollback: rollback/007_paid_status_net_payable.sql
create or replace function public.fin_certificate_owed(c fin_payment_certificates) returns numeric language sql immutable set search_path = public, pg_temp as $$
  select case
    when coalesce(c.certified_amount, 0) <= 0 then c.payable_amount
    when coalesce(c.gross_amount_fc_rial_equivalent, 0) > 0 then c.certified_amount
    when abs(c.certified_amount - (c.gross_amount - c.retention_amount)) <= 1 then c.payable_amount
    else least(c.certified_amount, c.payable_amount) end
$$;
revoke all on function public.fin_certificate_owed(fin_payment_certificates) from public, anon;
grant execute on function public.fin_certificate_owed(fin_payment_certificates) to authenticated;

create or replace function public.fin_refresh_payment_summary() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cid uuid := case when tg_op = 'DELETE' then old.certificate_id else new.certificate_id end;
  rial numeric; fx numeric; latest date;
begin
  select coalesce(sum(amount), 0), coalesce(sum(amount_fc_rial_equivalent), 0), max(payment_date)
  into rial, fx, latest from fin_payments where certificate_id = cid;

  update fin_payment_certificates c
  set paid_amount = rial, paid_ledger_fx_rial = fx,
      paid_date = case when rial + fx > 0 then latest else null end,
      status = case
        when rial + fx > 0 and rial + fx >= fin_certificate_owed(c) - 1 then 'paid'
        when rial + fx > 0 then 'partially_paid'
        when c.status in ('paid', 'partially_paid') and c.certified_amount is not null then 'certified'
        when c.status in ('paid', 'partially_paid') then 'submitted'
        else c.status end
  where c.id = cid;
  return null;
end $$;
revoke all on function public.fin_refresh_payment_summary() from public, anon, authenticated;

-- the overdue-payment notice reads the same figure
do $$ declare d text; begin
  if to_regprocedure('public.my_finance_notifications()') is not null then
    d := pg_get_functiondef('public.my_finance_notifications()'::regprocedure);
    if position('coalesce(c.certified_amount, c.payable_amount) - c.paid_amount' in d) > 0 then
      execute replace(d, 'coalesce(c.certified_amount, c.payable_amount) - c.paid_amount', 'fin_certificate_owed(c) - c.paid_amount');
    end if;
  end if;
end $$;

update fin_payment_certificates c set status = 'paid'
  where c.status = 'partially_paid' and coalesce(c.gross_amount_fc_rial_equivalent, 0) = 0 and c.paid_amount + coalesce(c.paid_ledger_fx_rial, c.paid_amount_fc_rial_equivalent, 0) > 0
    and c.paid_amount + coalesce(c.paid_ledger_fx_rial, c.paid_amount_fc_rial_equivalent, 0) >= fin_certificate_owed(c) - 1;
