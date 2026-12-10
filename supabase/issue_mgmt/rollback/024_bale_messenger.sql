-- Rollback of issue_mgmt/024: the messenger channel back to a plain webhook (links and codes are removed).
update im_notif_rules set channels = array_remove(channels, 'messenger') where scope = 'issues';
drop function if exists im_set_rule_channels(text, text[]);
drop function if exists im_bale_unlink();
drop function if exists im_bale_new_code();
drop table if exists im_bale_codes;
drop table if exists im_bale_links;
