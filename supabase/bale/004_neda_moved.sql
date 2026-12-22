-- 004: «ندا» moves to a new Bale bot. While the old bot's token is still on the server, each linked person gets one
-- notice from the old bot with a one-tap link to the new one; this column marks that it went (or that the person
-- already linked through the new bot). Idempotent.
alter table ms_bale_links add column if not exists moved_notice_at timestamptz;
