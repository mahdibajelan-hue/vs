-- What has to be paid on a certificate, and so when it reads «paid». certified_amount is written in two ways:
--   * posted by the statements module (pst_certify_in_finance) or basic design (ex_bd_fin_post): gross − retention, the
--     certified WORK. The money due is payable_amount, which also takes off advance recovery, tax and insurance and adds
--     the adjustments (basic design keeps VAT there, so payable_amount may also be HIGHER than certified_amount);
--   * certified by hand (finance › billing, inbox): a net amount, payable_amount by default, which the certifier may lower.
-- So: certified = gross − retention → payable_amount; otherwise the smaller of the two; not certified yet → payable_amount.
-- The app follows the same rule: certificateDue() in src/modules/finance/lib/financeCalc.ts. Keep the two together.
create or replace function public.fin_certificate_due(p_certified numeric, p_payable numeric, p_gross numeric, p_retention numeric) returns numeric
language sql immutable set search_path = public, pg_temp as $$
  select case when p_certified is null or abs(p_certified - (p_gross - p_retention)) < 1 then p_payable else least(p_certified, p_payable) end
$$;
revoke all on function public.fin_certificate_due(numeric, numeric, numeric, numeric) from public, anon, authenticated;

-- 006 with the new threshold; nothing else changes. The triggers of 006 keep pointing at this function.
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
        when rial + fx > 0 and rial + fx >= fin_certificate_due(c.certified_amount, c.payable_amount, c.gross_amount, c.retention_amount) - 1 then 'paid'
        when rial + fx > 0 then 'partially_paid'
        when c.status in ('paid', 'partially_paid') and c.certified_amount is not null then 'certified'
        when c.status in ('paid', 'partially_paid') then 'submitted'
        else c.status end
  where c.id = cid;
  return null;
end $$;
revoke all on function public.fin_refresh_payment_summary() from public, anon, authenticated;

-- Existing rows: only those on which the old and the new threshold disagree, and only their status. Amounts and dates stay.
with x as (
  select id, coalesce(certified_amount, payable_amount) as old_due,
    fin_certificate_due(certified_amount, payable_amount, gross_amount, retention_amount) as due,
    paid_amount + coalesce(paid_ledger_fx_rial, paid_amount_fc_rial_equivalent, 0) as paid
  from fin_payment_certificates where status in ('paid', 'partially_paid')
), y as (
  select id, case when paid >= due - 1 then 'paid' else 'partially_paid' end as status
  from x where paid > 0 and (paid >= due - 1) <> (paid >= old_due - 1)
)
update fin_payment_certificates c set status = y.status from y where y.id = c.id and c.status <> y.status;
