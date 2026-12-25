drop function if exists cor_doc_days(uuid), cor_docs(uuid, text, date, date, text), cor_docs_freeze(uuid), cor_hit(text, text), cor_norm(text);
notify pgrst, 'reload schema';
