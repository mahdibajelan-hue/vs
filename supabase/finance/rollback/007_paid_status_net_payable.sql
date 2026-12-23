-- rollback of finance/007: re-run finance/006 (fin_refresh_payment_summary with the certified amount), then this file.
do $$ declare d text; begin
  d := pg_get_functiondef('public.my_finance_notifications()'::regprocedure);
  execute replace(d, 'fin_certificate_owed(c) - c.paid_amount', 'coalesce(c.certified_amount, c.payable_amount) - c.paid_amount');
end $$;
drop function if exists public.fin_certificate_owed(fin_payment_certificates);
