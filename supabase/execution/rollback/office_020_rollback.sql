-- Undo office/020_voice.sql. The minutes, their people, topics, resolutions, signatures and actions are untouched; the recordings and proposals go.
-- The encrypted files stay in the bucket «office-audio» (without their keys nobody can open them); remove them in the store.
drop policy if exists office_audio_read on storage.objects; drop policy if exists office_audio_write on storage.objects;
drop table if exists ofc_vc_items, ofc_vc_runs, ofc_vc_segments, ofc_vc_voices, ofc_vc_speakers, ofc_vc_parts, ofc_vc_keys, ofc_vc_records, ofc_vc_prints, ofc_vc_trash cascade;
drop function if exists ofc_vc_mine(boolean), ofc_vc_opened(), ofc_vc_can_hear(uuid), ofc_vc_key(uuid), ofc_vc_drop(uuid, boolean, text), ofc_vc_join(uuid, uuid), ofc_vc_known(uuid), ofc_vc_print(real[], real, text), ofc_vc_my_print(),
  ofc_vc_ask(uuid, boolean), ofc_vc_take(int, uuid), ofc_vc_sweep(), ofc_vc_rules(), ofc_vc_new_key(), ofc_vc_part_gone(), ofc_vc_path(text, int), ofc_vc_terms(), ofc_vc_alike(real[], real[]);
alter table ofc_mn_settings drop constraint if exists ofc_mn_settings_voice_ck, drop column if exists voice_on, drop column if exists voice_keep_days;
notify pgrst, 'reload schema';
