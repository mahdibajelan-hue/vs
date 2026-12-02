-- the signature slots of the two new site minutes (route preparation «route», trench excavation «trench») on the demo
-- projects: the same four boxes as their sand-padding minute (technical office, site manager, specialist supervisor,
-- head of supervision). Only projects that already have the sand slots; the real projects are not touched here.
insert into ex_sign_slots (project_id, form_key, slot_key, label, party, user_id, sort, required, active)
select s.project_id, f.k, s.slot_key, s.label, s.party, s.user_id, s.sort, s.required, s.active
from ex_sign_slots s cross join (values ('route'), ('trench')) f(k)
where s.form_key = 'sand' and s.active
  and s.project_id in ('6b25ebd9-e2f7-4385-90e7-c954a0880232', (select project_id from ex_sign_slots where form_key = 'sand' and project_id::text like '5aa1afc2%' limit 1))
  and not exists (select 1 from ex_sign_slots x where x.project_id = s.project_id and x.form_key = f.k and x.slot_key = s.slot_key);
