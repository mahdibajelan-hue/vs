-- «ندا»: linking Bale is itself the proof of the person's Bale — the link code comes from their own signed-in app (or
-- Bale shares their own verified number) — so no second six-digit code is asked any more. Everyone already linked
-- counts as proven from the time they linked.
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/bale_003_rollback.sql (nothing to undo safely)
update profiles p
   set bale_verified_at = l.linked_at
  from ms_bale_links l
 where l.user_id = p.id and p.bale_verified_at is null and l.linked_at is not null;
