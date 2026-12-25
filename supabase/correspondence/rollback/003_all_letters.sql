-- Undo of 003: design and the office stand alone again (numbers typed by hand, letters read by every member of the project). Letters of no project are removed from the register.
do $$ declare s text; begin
  foreach s in array array['bd', 'dd'] loop
    execute format('drop trigger if exists trg_cor_guard on ex_%1$s_letters; drop trigger if exists trg_cor_file on ex_%1$s_letters; drop trigger if exists trg_cor_pack on ex_%1$s_packs; drop trigger if exists trg_cor_release on ex_%1$s_releases', s);
    execute format('drop policy if exists ex_%1$s_letters_read on ex_%1$s_letters', s);
    execute format('create policy ex_%1$s_letters_read on ex_%1$s_letters for select to authenticated using (ex_can_view(project_id) and (status = ''issued'' or ex_%1$s_can_approve(project_id)))', s);
  end loop;
end $$;
drop policy if exists bd_files_read on storage.objects;
create policy bd_files_read on storage.objects for select to authenticated using (bucket_id = 'bd-files' and ex_can_view(ex_afd_path_project(name)));
drop function if exists cor_uses(uuid), cor_invite_save(uuid, uuid, jsonb), cor_invite_look(uuid), cor_meeting_mine(uuid), cor_design_file_open(text), cor_design_release_trg(), cor_design_pack_trg(), cor_design_letter_trg(), cor_file_design(text, uuid),
  cor_source_file(text, uuid, text, text), cor_source_paper(text, uuid), cor_step_letter(text, uuid, uuid, text, text, text, text, uuid), cor_signer_title(uuid);
delete from cor_letters where project_id is null or source_module ~ '^(bd|dd)_';
alter table cor_letters drop column if exists about, drop column if exists about_id;
alter table cor_letters alter column project_id set not null;
-- the functions of 001 and 002 that 003 replaced (cor_file_project, cor_of_project, cor_save, cor_step, cor_source_number): run those two files again after this one
