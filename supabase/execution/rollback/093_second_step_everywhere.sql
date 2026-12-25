-- Undo of 093: run 091 again for sec_session_ok and sec_gate, security/004 and 007 for sec_my_policy and sec_guard_contact, esign/002 and 006 for the
-- check in person, office/008 for the upload rule and office/017 with esign/005 for the final paper; then:
drop function if exists sec_otp_new(uuid, text, text, text, text, int), sec_hit(text, int);
alter table esg_id_reviews drop column if exists factors;
