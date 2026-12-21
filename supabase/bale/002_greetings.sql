-- «ندا»: birthday and occasion greetings, in the executive's name, through Bale (later the in-app messenger too).
-- The bot's one-minute tick (bale-bot) sends each greeting once per person and day after the occasion's hour; the
-- admin page «تبریک‌ها» sets the switch, the signature, the occasions, the texts and who is greeted how.
-- Birthdays come from sec_identity.birth_date (security/007); names from profiles.full_name, or the form of address
-- set for a person here. Lunar (Hijri) occasions are computed by the bot and can be pinned to the official date of a year.
-- Idempotent; no begin/commit. Rollback: supabase/execution/rollback/bale_002_rollback.sql

create table if not exists neda_greet_settings (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,
  signature text not null default E'با احترام،\nمهدی باجلان\nمجری طرح خط لوله ششم سراسری',
  sender_id uuid references auth.users(id) on delete set null,
  -- Iran's official lunar calendar usually runs one day behind Umm al-Qura
  hijri_shift int not null default 1 check (hijri_shift between -2 and 2),
  channels text[] not null default '{bale}',
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into neda_greet_settings (id) values (1) on conflict do nothing;

create table if not exists neda_occasions (
  key text primary key,
  title text not null,
  kind text not null check (kind in ('birthday', 'jalali', 'hijri')),
  month int check (month between 1 and 12),
  day int check (day between 1 and 31),
  send_hour int not null default 9 check (send_hour between 0 and 23),
  enabled boolean not null default true,
  sort int not null default 0,
  note text
);

-- the official date of a lunar occasion in a Jalali year, when it differs from the computed one
create table if not exists neda_occasion_dates (
  occasion_key text not null references neda_occasions(key) on delete cascade,
  jyear int not null,
  on_date date not null,
  primary key (occasion_key, jyear)
);

create table if not exists neda_greet_texts (
  id uuid primary key default gen_random_uuid(),
  occasion_key text not null references neda_occasions(key) on delete cascade,
  body text not null check (length(btrim(body)) > 0),
  active boolean not null default true,
  sort int not null default 0,
  seed_key text unique,
  created_at timestamptz not null default now()
);

-- per person: how they are addressed ({خطاب}) and whether they get greetings at all
create table if not exists neda_greet_people (
  user_id uuid primary key references auth.users(id) on delete cascade,
  call_name text,
  excluded boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists neda_greet_log (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  occasion_key text not null,
  on_date date not null,
  channel text not null default 'bale',
  text_id uuid,
  ok boolean not null default true,
  error text,
  preview text,
  sent_at timestamptz not null default now(),
  unique (user_id, occasion_key, on_date, channel)
);
create index if not exists neda_greet_log_sent on neda_greet_log (sent_at desc);

alter table neda_greet_settings enable row level security;
alter table neda_occasions enable row level security;
alter table neda_occasion_dates enable row level security;
alter table neda_greet_texts enable row level security;
alter table neda_greet_people enable row level security;
alter table neda_greet_log enable row level security;
do $$ declare t text; begin
  foreach t in array array['neda_greet_settings', 'neda_occasions', 'neda_occasion_dates', 'neda_greet_texts', 'neda_greet_people', 'neda_greet_log'] loop
    execute format('drop policy if exists %I on %I', t || '_admin', t);
    execute format('create policy %I on %I for all to authenticated using (is_admin_user()) with check (is_admin_user())', t || '_admin', t);
  end loop;
end $$;

-- who can be greeted: active accounts, their birth date, Bale chat and form of address (admin or the server)
create or replace function neda_greet_people_list()
returns table (user_id uuid, full_name text, call_name text, birth_date date, chat_id bigint, excluded boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_admin_user() or coalesce(auth.jwt() ->> 'role', '') = 'service_role') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
  select p.id, p.full_name, g.call_name, i.birth_date, l.chat_id, coalesce(g.excluded, false)
    from profiles p
    left join sec_identity i on i.user_id = p.id
    left join ms_bale_links l on l.user_id = p.id
    left join neda_greet_people g on g.user_id = p.id
   where coalesce(p.account_status, 'active') = 'active' and p.deleted_at is null
   order by p.full_name nulls last;
end $$;
revoke all on function neda_greet_people_list() from public, anon;
grant execute on function neda_greet_people_list() to authenticated, service_role;

-- the occasions (Hijri month/day for the lunar ones; Jalali for the solar ones)
insert into neda_occasions (key, title, kind, month, day, send_hour, enabled, sort, note) values
  ('birthday', 'تولد', 'birthday', null, null, 9, true, 0, 'از تاریخ تولدی که هر کس در حساب خود ثبت کرده'),
  ('nowruz', 'نوروز', 'jalali', 1, 1, 9, true, 10, '۱ فروردین'),
  ('worker', 'روز کارگر', 'jalali', 2, 11, 9, false, 20, '۱۱ اردیبهشت'),
  ('yalda', 'شب یلدا', 'jalali', 9, 30, 17, true, 30, '۳۰ آذر، عصر'),
  ('engineer', 'روز مهندس', 'jalali', 12, 5, 9, true, 40, '۵ اسفند'),
  ('nabi', 'میلاد پیامبر اکرم (ص)', 'hijri', 3, 17, 9, true, 50, '۱۷ ربیع‌الاول'),
  ('mother', 'روز زن و مادر', 'hijri', 6, 20, 9, true, 60, '۲۰ جمادی‌الثانی'),
  ('father', 'روز پدر', 'hijri', 7, 13, 9, true, 70, '۱۳ رجب'),
  ('mabath', 'عید مبعث', 'hijri', 7, 27, 9, true, 80, '۲۷ رجب'),
  ('shaban15', 'نیمهٔ شعبان', 'hijri', 8, 15, 9, true, 90, '۱۵ شعبان'),
  ('fitr', 'عید فطر', 'hijri', 10, 1, 9, true, 100, '۱ شوال'),
  ('qurban', 'عید قربان', 'hijri', 12, 10, 9, true, 110, '۱۰ ذی‌الحجه'),
  ('ghadir', 'عید غدیر', 'hijri', 12, 18, 9, true, 120, '۱۸ ذی‌الحجه')
on conflict (key) do nothing;

-- ready texts: {خطاب} is the person's form of address (or full name), {نام} the first name, {سال} the new Jalali year;
-- the signature is added under every text
insert into neda_greet_texts (occasion_key, body, sort, seed_key) values
  ('birthday', E'{خطاب} عزیز، زادروزتان خجسته باد! 🎂\nآرزو می‌کنم سال تازهٔ زندگی‌تان سرشار از سلامتی، آرامش و موفقیت باشد. حضور شما در خانوادهٔ طرح خط لوله ششم سراسری مایهٔ دلگرمی همهٔ ماست.', 1, 'birthday-1'),
  ('birthday', E'سلام {خطاب} گرامی،\nتولدتان مبارک! 🌷 امروز روز شماست؛ روزی برای قدردانی از تلاش و همراهی‌تان. امیدوارم سالی پر از شادی، تندرستی و دستاوردهای تازه پیش رو داشته باشید.', 2, 'birthday-2'),
  ('birthday', E'{خطاب} عزیز،\nسالروز تولدتان را صمیمانه تبریک می‌گویم. 🎉 برایتان سالی پربرکت، روزهایی روشن و لحظه‌هایی خوش کنار عزیزانتان آرزو دارم.', 3, 'birthday-3'),
  ('birthday', E'همکار ارجمند، {خطاب}\nزادروزتان فرخنده! 🎂 از همراهی و تعهد شما در این مسیر سپاسگزارم و برایتان عمری طولانی همراه با سلامتی و کامیابی آرزو می‌کنم.', 4, 'birthday-4'),
  ('birthday', E'{خطاب} عزیز، تولدتان مبارک! 🎈\nامیدوارم سال تازهٔ زندگی‌تان، همان‌گونه که خط لوله را قدم‌به‌قدم پیش می‌بریم، پر از پیشرفت و رسیدن به آرزوهایتان باشد.', 5, 'birthday-5'),
  ('birthday', E'سلام {خطاب} گرامی،\nزادروزتان را به شما و خانوادهٔ محترمتان شادباش می‌گویم. 🌹 آرزومندم هر روزِ سال پیش رو برایتان پر از خبرهای خوب باشد.', 6, 'birthday-6'),

  ('yalda', E'{خطاب} گرامی،\nشب یلدا، بلندترین شب سال و آغاز پیروزی روشنایی بر تاریکی، بر شما و خانوادهٔ محترمتان خجسته باد. 🍉 دلتان گرم و سفره‌تان پربرکت.', 1, 'yalda-1'),
  ('yalda', E'یلدایتان مبارک! 🌙\n{خطاب} عزیز، امیدوارم امشب کنار عزیزانتان، با انار و هندوانه و فال حافظ، شبی شاد و به‌یادماندنی داشته باشید. از فردا روزها بلندتر و روشن‌تر می‌شوند؛ برای شما هم چنین باد.', 2, 'yalda-2'),
  ('yalda', E'{خطاب} گرامی،\nشب چله را به شما تبریک می‌گویم و برایتان زمستانی گرم و سالی سرشار از روشنی و تندرستی آرزو دارم. 🔥', 3, 'yalda-3'),

  ('nowruz', E'{خطاب} گرامی،\nفرارسیدن نوروز {سال} و آغاز بهار را به شما و خانوادهٔ محترمتان شادباش می‌گویم. 🌸 سالی سرشار از سلامتی، شادکامی و موفقیت برایتان آرزو دارم و از همراهی ارزشمندتان در سال گذشته سپاسگزارم.', 1, 'nowruz-1'),
  ('nowruz', E'نوروزتان پیروز! 🌱\n{خطاب} عزیز، امیدوارم سال {سال} سالی پربرکت، آرام و پر از خبرهای خوش برای شما و عزیزانتان باشد. سال تازه را با انگیزه و امید با هم آغاز می‌کنیم.', 2, 'nowruz-2'),
  ('nowruz', E'{خطاب} گرامی،\nحلول سال نو و بهار طبیعت را تبریک می‌گویم. 🌷 سپاس از تلاش‌های بی‌دریغ شما در طرح خط لوله ششم سراسری؛ سال {سال} بر شما خجسته باد.', 3, 'nowruz-3'),

  ('engineer', E'{خطاب} گرامی،\nروز مهندس، زادروز خواجه نصیرالدین طوسی، را به شما تبریک می‌گویم. 🛠️ هر کیلومتر از خط لوله ششم سراسری حاصل دانش، دقت و تعهد شماست. سپاسگزارم.', 1, 'engineer-1'),
  ('engineer', E'روز مهندس مبارک! 📐\n{خطاب} عزیز، از تلاش و دانش شما در پیشبرد طرح صمیمانه قدردانی می‌کنم و برایتان سالی پر از دستاورد آرزو دارم.', 2, 'engineer-2'),

  ('worker', E'{خطاب} گرامی،\nروز جهانی کار و کارگر را گرامی می‌دارم. 👷 تلاش و زحمت شما ستون اصلی پیشرفت طرح خط لوله ششم سراسری است؛ خسته نباشید و سپاس.', 1, 'worker-1'),

  ('mother', E'{خطاب} گرامی،\nسالروز میلاد حضرت فاطمه زهرا (س)، روز زن و مادر، را به شما و مادر گرامی‌تان تبریک می‌گویم. 🌹 سایهٔ مهر مادر همیشه بر زندگی‌تان مستدام باد.', 1, 'mother-1'),
  ('mother', E'روز مادر مبارک! 💐\n{خطاب} عزیز، این روز فرخنده را به شما و همهٔ بانوان خانواده‌تان شادباش می‌گویم و برایتان سلامتی و شادکامی آرزو دارم.', 2, 'mother-2'),

  ('father', E'{خطاب} گرامی،\nمیلاد باسعادت حضرت علی (ع) و روز پدر را به شما و پدر بزرگوارتان تبریک می‌گویم. 🌿 همیشه در پناه مهر و حمایت عزیزانتان باشید.', 1, 'father-1'),
  ('father', E'روز پدر مبارک! 🎁\n{خطاب} عزیز، این روز فرخنده را به شما و خانوادهٔ محترمتان شادباش می‌گویم و برایتان عزت، سلامتی و سربلندی آرزو دارم.', 2, 'father-2'),

  ('mabath', E'{خطاب} گرامی،\nعید سعید مبعث، روز بعثت پیامبر رحمت (ص)، را به شما و خانوادهٔ محترمتان تبریک می‌گویم. ✨ این روز نورانی بر شما مبارک باد.', 1, 'mabath-1'),
  ('shaban15', E'{خطاب} گرامی،\nمیلاد باسعادت حضرت مهدی (عج) و جشن نیمهٔ شعبان را به شما و خانوادهٔ محترمتان شادباش می‌گویم. 💡 دلتان روشن و روزگارتان پر از امید باد.', 1, 'shaban15-1'),
  ('fitr', E'{خطاب} گرامی،\nعید سعید فطر را به شما و خانوادهٔ محترمتان تبریک می‌گویم. 🌙 طاعات و عباداتتان قبول و روزهایتان سرشار از برکت باد.', 1, 'fitr-1'),
  ('fitr', E'عید فطر مبارک! 🌙\n{خطاب} عزیز، امیدوارم شادی این روز فرخنده همیشه در خانه و دلتان بماند.', 2, 'fitr-2'),
  ('qurban', E'{خطاب} گرامی،\nعید سعید قربان، عید بندگی و گذشت، را به شما و خانوادهٔ محترمتان تبریک می‌گویم. 🕊️ قبولی طاعات و سلامتی همیشگی‌تان را آرزو دارم.', 1, 'qurban-1'),
  ('ghadir', E'{خطاب} گرامی،\nعید سعید غدیر خم را به شما و خانوادهٔ محترمتان شادباش می‌گویم. 🌿 این عید بزرگ بر شما فرخنده باد.', 1, 'ghadir-1'),
  ('nabi', E'{خطاب} گرامی،\nمیلاد باسعادت پیامبر اکرم (ص) و امام جعفر صادق (ع) و آغاز هفتهٔ وحدت را به شما و خانوادهٔ محترمتان تبریک می‌گویم. 🌹', 1, 'nabi-1')
on conflict (seed_key) do nothing;
