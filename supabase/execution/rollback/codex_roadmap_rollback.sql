-- Undoes the database side of the merged codex/farin-roadmap-foundation work
-- (security/002, security/003, finance/006, statements/007, weldqc/009).
-- The row-level policies altered by security/002 and 003 are not restored here: their earlier text is in
-- the files that created them (git history of supabase/security and supabase/finance).
begin;
drop trigger if exists trg_wq_guard_joint_release on public.wq_joints;
drop function if exists public.wq_guard_joint_release();
drop trigger if exists trg_ht_guard_section_acceptance on public.ht_sections;
drop function if exists public.ht_guard_section_acceptance();
drop trigger if exists trg_fin_lock_payment_certificate on public.fin_payments;
drop trigger if exists trg_fin_refresh_payment_summary on public.fin_payments;
drop function if exists public.fin_lock_payment_certificate();
drop function if exists public.fin_refresh_payment_summary();
-- paid_ledger_fx_rial is left in place (the app reads it when present and falls back otherwise)
update storage.buckets set public = true where id = 'lifecycle-evidence';
grant update, delete on public.sg_lifecycle_gate_decisions, public.sg_lifecycle_schedule_baselines,
  public.sg_lifecycle_schedule_baseline_items, public.sg_lifecycle_audit_log to authenticated;
drop policy if exists sg_gate_decisions_role on public.sg_lifecycle_gate_decisions;
-- pst_set_status / pst_certify_in_finance: re-run supabase/statements/005_final_approval_in_module.sql
commit;
