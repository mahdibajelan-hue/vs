-- Undo of 016_outside.sql: the links stop working. What was recorded in cor_receipts stays, for it cannot be changed; so its list of kinds stays too.
drop function if exists cor_out_ack(text, text, text, text, text), cor_out_read(text, text), cor_out_enter(uuid, text, text, text, text), cor_out_code(uuid, text), cor_out_door(text), cor_out_sent(uuid, uuid, text, text, text), cor_out_send_data(uuid), cor_contact_remove(uuid), cor_out_step(uuid, text), cor_out_new(uuid, jsonb), cor_out_look(uuid), cor_pin_new(uuid), cor_mask(text), cor_out_log(cor_sends, text, jsonb), cor_out_may(uuid);
drop table if exists cor_send_sessions, cor_send_codes, cor_send_tries, cor_sends, cor_contacts;
notify pgrst, 'reload schema';
