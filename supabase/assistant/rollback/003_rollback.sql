-- Undo of assistant/003: the library is a copy, nothing of the modules is lost; the members' own watches go with it
drop function if exists asst_library_look();
drop function if exists asst_search(text[], uuid[], text[], int);
drop function if exists asst_file_put(text, uuid, text, text, text[]);
drop function if exists asst_file_next();
drop function if exists asst_library_fill(boolean);
drop function if exists asst_file_sources();
drop table if exists asst_watches;
drop table if exists asst_library;
drop table if exists asst_files;
drop table if exists asst_library_runs;
drop function if exists asst_library_kinds();
drop function if exists asst_plain(text);
drop function if exists asst_clean(text);
notify pgrst, 'reload schema';
