-- What the meeting's assistant heard about who confirms that a thing was done, and since when it runs («از شنبه»), beside its owner and deadline.
alter table ofc_vc_items add column if not exists approver_person uuid references ofc_minutes_people(id) on delete set null;
alter table ofc_vc_items add column if not exists approver_id uuid;
alter table ofc_vc_items add column if not exists approver_name text not null default '';
alter table ofc_vc_items add column if not exists start_date date;
