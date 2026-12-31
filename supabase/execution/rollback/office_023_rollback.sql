-- Put back the earlier edge function office-voice FIRST: this version writes these columns. What was accepted into the minutes stays.
alter table ofc_vc_items drop column if exists approver_person, drop column if exists approver_id, drop column if exists approver_name, drop column if exists start_date;
