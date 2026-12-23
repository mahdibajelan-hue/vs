-- rollback of esign/004_phone_only.sql: computer keys count again. Afterwards re-run esign/002 (esg_level_detail, esg_verify_identity)
-- and deploy the earlier esign function.
alter table esg_devices drop constraint if exists esg_devices_kind_ck;
alter table esg_devices drop column if exists kind;
