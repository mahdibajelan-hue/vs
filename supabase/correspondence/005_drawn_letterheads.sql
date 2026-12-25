-- The company's own drawn letterheads as two templates of letters. The pictures are in the app (src/modules/correspondence/assets); a template only names its style.
-- Neither takes the place of a default that is already chosen; when there is none, the first becomes the default. Running it again adds nothing.
insert into cor_templates (name, is_default, layout, preset)
select t.name, t.style = 'iran' and not exists (select 1 from cor_templates where is_default),
  jsonb_build_object('style', t.style, 'company', 'شرکت مهندسی و توسعه گاز ایران', 'unit', '', 'address', '', 'logo', '', 'accent', t.accent, 'basmala', 'باسمه تعالی', 'opening', 'با سلام و احترام', 'closing', 'با تشکر و احترام', 'band', true, 'bandText', 'Iranian Gas Engineering & Development Co.', 'qr', true, 'fontSize', 13),
  '{"subject": "", "body": "", "cc": ""}'::jsonb
from (values ('سربرگ اداری فرین', 'iran', '#172b4d'), ('سربرگ مدرن و صنعتی فرین', 'industrial', '#17365f')) t(name, style, accent)
where not exists (select 1 from cor_templates c where c.layout->>'style' = t.style);
