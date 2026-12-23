-- Puts back the threshold of 006_payment_ledger_summary.sql. Statuses already corrected by 007 are left as they are (they
-- describe the real payments); a certificate goes back to the old reading the next time one of its payments is changed.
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
        when rial + fx > 0 and rial + fx >= coalesce(c.certified_amount, c.payable_amount) - 1 then 'paid'
        when rial + fx > 0 then 'partially_paid'
        when c.status in ('paid', 'partially_paid') and c.certified_amount is not null then 'certified'
        when c.status in ('paid', 'partially_paid') then 'submitted'
        else c.status end
  where c.id = cid;
  return null;
end $$;
revoke all on function public.fin_refresh_payment_summary() from public, anon, authenticated;
drop function if exists public.fin_certificate_due(numeric, numeric, numeric, numeric);
