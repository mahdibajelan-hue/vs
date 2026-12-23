-- finance/007 and 008: when a certificate reads «paid». Run on the test database only (everything is rolled back).
\set ON_ERROR_STOP on
begin;
insert into fin_contracts (id, master_project_id, contract_number, title, contract_value, status)
select 'ad500000-0000-4000-8000-000000000077', id, 'TEST-DUE', 'آزمون مبلغ قابل پرداخت', 10000, 'active' from master_projects limit 1;

create temp table due_case (no text, gross numeric, adj numeric, ret numeric, adv numeric, tax numeric, ins numeric, certified numeric, pay numeric, expected text);
insert into due_case values
 ('statement, payable paid',        10000,    0, 1000, 1000, 300, 500, 9000, 7200, 'paid'),
 ('statement, part paid',           10000,    0, 1000, 1000, 300, 500, 9000, 7000, 'partially_paid'),
 ('basic design VAT, payable paid', 10000, 1000, 1000,    0,   0,   0, 9000, 10000, 'paid'),
 ('basic design VAT, VAT unpaid',   10000, 1000, 1000,    0,   0,   0, 9000, 9000, 'partially_paid'),
 ('by hand, lowered, paid',         10000,    0, 1000, 1000, 300, 500, 6000, 6000, 'paid'),
 ('by hand, lowered, part paid',    10000,    0, 1000, 1000, 300, 500, 6000, 5000, 'partially_paid'),
 ('by hand, certified = gross',     10000,    0, 1000, 1000, 300, 500, 10000, 7200, 'paid'),
 ('not certified, payable paid',    10000,    0, 1000, 1000, 300, 500, null, 7200, 'paid'),
 ('one rial of rounding',           10000,    0, 1000, 1000, 300, 500, 9000, 7199, 'paid');
insert into fin_payment_certificates (contract_id, certificate_number, gross_amount, adjustments, retention_amount, advance_recovery_amount, tax_deduction, insurance_deduction, certified_amount, status)
select 'ad500000-0000-4000-8000-000000000077', no, gross, adj, ret, adv, tax, ins, certified, case when certified is null then 'submitted' else 'certified' end from due_case;
insert into fin_payments (certificate_id, payment_date, amount)
select c.id, '2026-12-01', d.pay from due_case d join fin_payment_certificates c on c.certificate_number = d.no and c.contract_id = 'ad500000-0000-4000-8000-000000000077';

create function pg_temp.check_due(p_when text) returns void language plpgsql as $$
declare bad text;
begin
  select string_agg(d.no || ' → ' || c.status, '; ') into bad from due_case d
    left join fin_payment_certificates c on c.certificate_number = d.no and c.contract_id = 'ad500000-0000-4000-8000-000000000077'
    where c.status is distinct from d.expected or c.paid_amount is distinct from d.pay;
  if bad is not null then raise exception 'payment due (%): %', p_when, bad; end if;
end $$;
select pg_temp.check_due('trigger');

-- existing rows: put back what the old threshold would have written, then run the migrations again (twice: idempotent)
update fin_payment_certificates set status = case when paid_amount >= coalesce(certified_amount, payable_amount) - 1 then 'paid' else 'partially_paid' end
where contract_id = 'ad500000-0000-4000-8000-000000000077';
\ir ../../finance/007_paid_status_net_payable.sql
\ir ../../finance/008_paid_status_vat.sql
select pg_temp.check_due('refresh');
\ir ../../finance/007_paid_status_net_payable.sql
\ir ../../finance/008_paid_status_vat.sql
select pg_temp.check_due('second run');

-- deleting the payment returns the certificate to where it was
delete from fin_payments p using fin_payment_certificates c where c.id = p.certificate_id and c.contract_id = 'ad500000-0000-4000-8000-000000000077';
do $$ begin
  if exists (select 1 from fin_payment_certificates where contract_id = 'ad500000-0000-4000-8000-000000000077'
    and (paid_amount <> 0 or status <> case when certified_amount is null then 'submitted' else 'certified' end)) then
    raise exception 'payment due: reversal'; end if;
end $$;
select 'PASS: payment due — statements, basic design with VAT, certified by hand, refresh, reversal' as acceptance;
rollback;
