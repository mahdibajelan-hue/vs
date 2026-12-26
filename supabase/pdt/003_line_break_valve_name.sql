-- «شیر خط‌شکن» was a wrong rendering of Line Break Valve; its name on site is «شیر بین‌راهی» (شیر قطع بین‌راهی).
-- Corrects the names already stored by the demo data. Idempotent. IGAT-9 and Ahvaz are left alone.
do $$
declare pat constant text := '(شیر(های)?[ ‌]+)خط[ ‌-]*شکن';
begin
  if to_regclass('public.pdt_assets') is not null then
    update pdt_assets set name = regexp_replace(name, pat, '\1بین‌راهی', 'g') where name ~ pat and master_project_id::text !~ '^(53ea4e50|07b39e09)';
  end if;
  if to_regclass('public.sp_stations') is not null then
    update sp_stations set name = regexp_replace(name, pat, '\1بین‌راهی', 'g') where name ~ pat and master_project_id::text !~ '^(53ea4e50|07b39e09)';
  end if;
  if to_regclass('public.pssr_punches') is not null then
    update pssr_punches p set title = regexp_replace(p.title, pat, '\1بین‌راهی', 'g') from pssr_systems s where s.id = p.system_id and p.title ~ pat and s.master_project_id::text !~ '^(53ea4e50|07b39e09)';
  end if;
  if to_regclass('public.pssr_gasin_logs') is not null then
    update pssr_gasin_logs g set location = regexp_replace(g.location, pat, '\1بین‌راهی', 'g') from pssr_gasin_permits t join pssr_systems s on s.id = t.system_id where t.id = g.permit_id and g.location ~ pat and s.master_project_id::text !~ '^(53ea4e50|07b39e09)';
  end if;
end $$;
