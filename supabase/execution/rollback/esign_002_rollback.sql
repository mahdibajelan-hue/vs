-- rollback of esign/002 (identity levels): esg_may_sign goes back to esign/001 (re-run its definition from 001)
drop function if exists esg_set_financial(uuid, uuid, boolean, text);
drop function if exists esg_set_required_level(uuid, int, text);
drop function if exists esg_revoke_device(uuid, text);
drop function if exists esg_verify_identity(uuid, text);
drop function if exists esg_level_board();
drop function if exists esg_my_level();
drop function if exists esg_level(uuid);
drop function if exists esg_level_detail(uuid);
drop function if exists esg_required_level(uuid);
drop function if exists esg_is_id_officer(uuid);
drop table if exists esg_passkey_challenges;
drop table if exists esg_devices;
drop table if exists esg_id_reviews;
drop table if exists esg_level_override;
alter table sec_verified drop constraint if exists sec_verified_method_check;
alter table sec_verified add constraint sec_verified_method_check check (method in ('totp', 'sms'));
