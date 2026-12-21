-- Rollback of supabase/bale/003_link_is_proof.sql: the marks it set cannot be told apart from proofs made by code, so
-- nothing is undone here. To ask everyone linked for a code again (not advised): update profiles set bale_verified_at = null;
select 1;
