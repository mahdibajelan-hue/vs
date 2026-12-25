-- finance/008: the other half of the 007 clean-up. Where VAT makes payable_amount higher than the certified work (basic
-- design), the rule before 007 wrote «paid» as soon as the certified amount was covered, with the VAT still owed. 007 set
-- statuses only towards «paid»; this puts those rows back to «partially_paid». Only rows the old rule itself had called paid;
-- certificates with a currency part keep their status, as in 007. Idempotent; amounts and dates stay.
update fin_payment_certificates c set status = 'partially_paid'
  where c.status = 'paid' and coalesce(c.gross_amount_fc_rial_equivalent, 0) = 0 and c.certified_amount > 0
    and c.paid_amount + coalesce(c.paid_ledger_fx_rial, c.paid_amount_fc_rial_equivalent, 0) >= c.certified_amount - 1
    and c.paid_amount + coalesce(c.paid_ledger_fx_rial, c.paid_amount_fc_rial_equivalent, 0) < fin_certificate_owed(c) - 1;
