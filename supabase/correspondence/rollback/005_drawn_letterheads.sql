-- Undo of 005: the two templates go. Letters already issued keep their file and their look.
delete from cor_templates where layout->>'style' in ('iran', 'industrial');
