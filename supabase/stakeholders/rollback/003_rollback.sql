-- the links and the issues or risks made from concerns are kept: the constraints go on accepting source 'stakeholder'
drop trigger if exists trg_sh_concern_guard on sh_concerns;
drop trigger if exists trg_sh_concern_answer on im_issues;
drop trigger if exists trg_sh_concern_answer on rm_risks;
drop function if exists sh_concern_guard();
drop function if exists sh_concern_answer();
drop function if exists sh_concern_work(uuid);
drop function if exists sh_concern_raise(uuid, text);
drop function if exists sh_concern_open(sh_concerns);
