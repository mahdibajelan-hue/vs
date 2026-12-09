-- rollback missions 009
begin;
alter table ms_tickets drop column if exists flight_no;
commit;
