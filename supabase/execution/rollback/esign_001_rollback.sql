-- Rollback of supabase/esign/001_trust_center.sql — BY HAND ONLY, and only if nothing has been signed through it yet:
-- dropping it erases the signature records and their chain. Export them first (esg_document per document).
drop trigger if exists trg_esg_mn_on_step on ofc_minutes_signs;
drop function if exists esg_mn_on_step() cascade;
drop table if exists esg_signers, esg_signatures, esg_events, esg_anchors, esg_versions, esg_documents, esg_enrollment, esg_authority, esg_settings cascade;
drop sequence if exists esg_events_seq;
