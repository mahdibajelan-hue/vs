-- Rollback of execution/087: the work packages with everything people confirmed in them. The links of ex_doc_links are untouched.
do $g$ begin execute replace(pg_get_functiondef('ex_dd_notices()'::regprocedure), ' || ex_pkg_notices()', ''); end $g$;
drop function if exists ex_pkg_notices();
drop function if exists ex_pkg_learned(uuid);
drop function if exists ex_pkg_save(uuid, jsonb);
drop function if exists ex_pkg_can(uuid);
drop table if exists ex_package_docs;
drop table if exists ex_package_acts;
drop table if exists ex_work_packages;
notify pgrst, 'reload schema';
