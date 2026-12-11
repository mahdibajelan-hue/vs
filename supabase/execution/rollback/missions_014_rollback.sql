-- rollback of missions 014 (Bale during the trip). The inbox's files stay in the mission-evidence bucket and the
-- evidence rows already attached stay; only the inbox, the sent log and the functions go.
drop function if exists ms_bale_dismiss(bigint);
drop function if exists ms_bale_attach(bigint, uuid);
drop function if exists ms_bale_attach_core(bigint, uuid, uuid);
drop table if exists ms_bale_sent;
drop table if exists ms_bale_inbox;
