-- Rollback of supabase/usermgmt/013_one_module_each.sql (rights copied to 'issues' stay; they were the same module)
update public.rasta_modules set label_fa = 'مدیریت مسائل' where key = 'issues';
update public.rasta_modules set is_active = true where key in ('taskissue', 'lifecycle');
update public.rasta_modules set label_fa = 'چرخه عمر Stage-Gate' where key = 'stagegate';
