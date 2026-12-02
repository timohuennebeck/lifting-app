-- Dots (README, "Dots"): AI helpers the user makes in the Dots tab, each with a name, a
-- shape and a colour and one ongoing chat. What a dot is for comes from its name or from the
-- user's first answer. A dot logs what the user ate (text, voice or photos), keeps routines
-- ("every day at 20:00 my calorie recap") and checks in by itself after a day of silence. Only
-- the dots-chat and dots-tick Edge Functions write messages, routines and food entries.

-- The dot the Action button opens.
alter table public.profiles add column default_dot_id uuid;

create table public.dots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- As long as limits.ts allows (DOT_NAME_MAX). The built-in dot has none until the user names
  -- it: the app and the functions call it "Kalorien" in the user's language until then.
  name text check (char_length(name) between 1 and 24),
  -- The calorie dot every account starts with. It can be renamed and restyled, not deleted.
  builtin boolean not null default false,
  shape text not null default 'squircle' check (shape in ('squircle', 'flower')),
  color text not null default 'lime' check (color in (
    'lime', 'amber', 'orange', 'red', 'pink', 'purple',
    'blue', 'sky', 'teal', 'green', 'brown', 'white'
  )),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (builtin or name is not null)
);

create index on public.dots (user_id, created_at);
create unique index dots_builtin on public.dots (user_id) where builtin;

create trigger dots_updated_at before update on public.dots
  for each row execute function private.set_updated_at();

alter table public.profiles
  add constraint profiles_default_dot_id_fkey
  foreign key (default_dot_id) references public.dots (id) on delete set null;

-- What only the server knows about a dot: what it is for, and when the user and the dot
-- last wrote, which decides the check-ins.
create table public.dot_state (
  dot_id uuid primary key references public.dots (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- In a few words ("Calories and macros"), once the name or the user said it.
  purpose text check (char_length(purpose) <= 200),
  -- The phone's time zone at the user's last message: routines and quiet hours go by it.
  time_zone text,
  last_user_message_at timestamptz,
  last_checkin_at timestamptz,
  -- Check-ins since the user's last message; after two the dot waits for the user.
  unanswered_checkins int not null default 0
);

create index on public.dot_state (user_id);

-- At most DOTS_MAX (limits.ts) per user; an upload past it is dropped (connector.ts).
create function private.limit_dots() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.dots where user_id = new.user_id) >= 10 then
    raise exception 'At most 10 dots per user';
  end if;
  return new;
end $$;

create trigger dots_limit before insert on public.dots
  for each row execute function private.limit_dots();

create function private.dot_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The built-in dot knows what it is for, so it never asks.
  insert into public.dot_state (dot_id, user_id, purpose)
  values (new.id, new.user_id, case when new.builtin then 'Calories and macros' end);
  return null;
end $$;

create trigger dots_state after insert on public.dots
  for each row execute function private.dot_created();

-- Every account starts with the built-in dot: new ones get it with their profile, the ones
-- there already get it now.
create function private.profile_dot() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.dots (user_id, builtin) values (new.id, true) on conflict do nothing;
  return null;
end $$;

create trigger profiles_dot after insert on public.profiles
  for each row execute function private.profile_dot();

insert into public.dots (user_id, builtin) select id, true from public.profiles;

-- A dot's chat: the user's messages (with photo paths in the dot-photos bucket), the dot's
-- answers, and lines such as "Routine angelegt" (kind 'event', its data in meta).
create table public.dot_messages (
  id uuid primary key default gen_random_uuid(),
  dot_id uuid not null references public.dots (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'dot')),
  kind text not null default 'message' check (kind in ('message', 'event')),
  -- Why the dot wrote: an answer, its first message, a routine, or a check-in by itself.
  origin text not null default 'chat' check (origin in ('chat', 'intro', 'routine', 'checkin')),
  -- A user's message as long as limits.ts allows (DOT_MESSAGE_MAX); none with photos only.
  content text not null default '' check (
    char_length(content) <= (case role when 'user' then 500 else 2000 end)
  ),
  attachments jsonb not null default '[]'::jsonb check (
    jsonb_typeof(attachments) = 'array' and jsonb_array_length(attachments) <= 4
  ),
  -- Under an answer: what is left of the day's targets, a day's entries or its recap
  -- (dots/blocks.ts); for an event: what happened.
  meta jsonb check (meta is null or jsonb_typeof(meta) = 'object'),
  created_at timestamptz not null default now(),
  check (kind = 'event' or content <> '' or jsonb_array_length(attachments) > 0)
);

create index on public.dot_messages (dot_id, created_at);
create index on public.dot_messages (user_id, created_at);

-- A message a dot sends at a set time: "every day at 20:00 my calorie recap". The dot makes
-- and changes them when asked in the chat; the app only turns one on or off.
create table public.dot_routines (
  id uuid primary key default gen_random_uuid(),
  dot_id uuid not null references public.dots (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 40),
  -- What to write when it runs, in the model's words.
  instruction text not null check (char_length(instruction) between 1 and 300),
  -- The time of day in time_zone ("20:00") and the weekdays as ISO digits ("135" = Monday,
  -- Wednesday, Friday); null: every day.
  time text not null check (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  weekdays text check (weekdays ~ '^[1-7]{1,7}$'),
  time_zone text not null,
  enabled boolean not null default true,
  next_run_at timestamptz not null,
  last_run_at timestamptz,
  created_at timestamptz not null default now()
);

create index on public.dot_routines (dot_id, created_at);
create index on public.dot_routines (next_run_at) where enabled;

-- What the user ate, as a dot logged it: one row per food, on the user's calendar day.
create table public.food_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  dot_id uuid references public.dots (id) on delete set null,
  date date not null,
  -- The local time it was eaten ("13:05").
  time text not null check (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  name text not null check (char_length(name) between 1 and 120),
  -- "200 g", "2 slices": as the user said or the dot estimated.
  amount text check (char_length(amount) <= 60),
  kcal int not null check (kcal between 0 and 10000),
  protein_g numeric(6, 1) not null check (protein_g between 0 and 1000),
  carbs_g numeric(6, 1) not null check (carbs_g between 0 and 2000),
  fat_g numeric(6, 1) not null check (fat_g between 0 and 1000),
  created_at timestamptz not null default now()
);

create index on public.food_entries (user_id, date);

-- The user's daily targets as a dot worked them out, one row per change: the newest that applies
-- on a day is that day's, so a look back at an earlier day is measured against the targets of
-- then.
create table public.macro_targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  dot_id uuid references public.dots (id) on delete set null,
  -- The user's calendar day they apply from.
  date date not null,
  kcal int not null check (kcal between 800 and 8000),
  protein_g int not null check (protein_g between 0 and 600),
  carbs_g int not null check (carbs_g between 0 and 1200),
  fat_g int not null check (fat_g between 0 and 400),
  created_at timestamptz not null default now()
);

create index on public.macro_targets (user_id, date, created_at);

-- One per message to a dot and per message a dot wrote by itself, server-only: the chat's
-- limits count them, and they record what each answer cost.
create table public.dot_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  dot_id uuid references public.dots (id) on delete set null,
  kind text not null check (kind in ('chat', 'intro', 'routine', 'checkin')),
  status text not null default 'pending'
    check (status in ('pending', 'ok', 'failed', 'refused')),
  answer_id uuid references public.dot_messages (id) on delete set null,
  calls jsonb,
  model text,
  fast boolean,
  input_tokens int,
  cached_tokens int,
  output_tokens int,
  ms int,
  created_at timestamptz not null default now()
);

create index on public.dot_runs (user_id, kind, created_at desc);
create index on public.dot_runs (dot_id);
create index on public.dot_runs (answer_id);

-- Deleting a dot deletes what its runs looked up (the user's food and training); the rest of a
-- run stays for the limits and the costs. The built-in dot only goes with its account.
create function private.dot_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.builtin and exists (select 1 from auth.users where id = old.user_id) then
    raise exception 'The built-in dot cannot be deleted' using errcode = '42501';
  end if;
  update public.dot_runs set calls = null where dot_id = old.id;
  return old;
end $$;

create trigger dots_runs before delete on public.dots
  for each row execute function private.dot_deleted();

-- Where a dot's messages reach the user while the app is closed: the Expo push token of each
-- phone that allowed notifications.
create table public.push_tokens (
  token text primary key check (char_length(token) between 10 and 200),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now()
);

create index on public.push_tokens (user_id);

-- Saves this phone's push token for the signed-in user. A phone has one token whoever is signed
-- in, so the token moves to the account that registers it last.
create function public.register_push_token(p_token text, p_platform text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, (select auth.uid()), p_platform)
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
$$;

revoke execute on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

alter table public.dots enable row level security;
alter table public.dot_messages enable row level security;
alter table public.dot_routines enable row level security;
alter table public.food_entries enable row level security;
alter table public.macro_targets enable row level security;
alter table public.push_tokens enable row level security;
-- No policies: the app can neither read nor write them.
alter table public.dot_state enable row level security;
alter table public.dot_runs enable row level security;

create policy "own rows" on public.dots for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- The app makes, names and styles dots; whether one is built in is not for it to say. (An upload
-- is an upsert, so it needs to update every column it sends.)
revoke insert, update on public.dots from authenticated;
grant insert (id, user_id, name, shape, color, created_at, updated_at),
  update (id, user_id, name, shape, color, created_at, updated_at)
  on public.dots to authenticated;
create policy "read own dot messages" on public.dot_messages
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "read own dot routines" on public.dot_routines
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "switch own dot routines" on public.dot_routines
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "read own food entries" on public.food_entries
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "read own macro targets" on public.macro_targets
  for select to authenticated using ((select auth.uid()) = user_id);
-- The app registers a token with register_push_token and deletes it when signing out.
create policy "read own push tokens" on public.push_tokens
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "delete own push tokens" on public.push_tokens
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Of a routine the app changes only whether it is on.
revoke update on public.dot_routines from authenticated;
grant update (enabled) on public.dot_routines to authenticated;

alter publication powersync
  add table public.dots, public.dot_messages, public.dot_routines;

-- Photos of meals the user sends a dot; objects live under "<user id>/<dot id>/...".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dot-photos', 'dot-photos', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

create policy "own dot photos" on storage.objects for all to authenticated
  using (
    bucket_id = 'dot-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'dot-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Takes one of the user's message slots (a 'pending' run) and returns {"run": id}, or past a
-- limit {"limit": "daily" | "monthly", "retry_at": …}, as start_coach_run does for Kai. Only
-- messages the user sent count ('chat'); one request per user decides at a time.
create function public.start_dot_run(
  p_user_id uuid,
  p_dot_id uuid,
  p_kind text,
  p_daily_limit int,
  p_monthly_limit int
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  day_count int;
  month_count int;
  slot uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('dots:' || p_user_id::text, 0));
  if p_kind = 'chat' then
    select
      count(*) filter (where created_at > now() - interval '24 hours'),
      count(*)
    into day_count, month_count
    from public.dot_runs
    where user_id = p_user_id and kind = 'chat' and created_at > now() - interval '30 days';
    if day_count >= p_daily_limit then
      return jsonb_build_object('limit', 'daily', 'retry_at', (
        select created_at + interval '24 hours' from public.dot_runs
        where user_id = p_user_id and kind = 'chat' and created_at > now() - interval '24 hours'
        order by created_at offset day_count - p_daily_limit limit 1
      ));
    end if;
    if month_count >= p_monthly_limit then
      return jsonb_build_object('limit', 'monthly', 'retry_at', (
        select created_at + interval '30 days' from public.dot_runs
        where user_id = p_user_id and kind = 'chat' and created_at > now() - interval '30 days'
        order by created_at offset month_count - p_monthly_limit limit 1
      ));
    end if;
  end if;
  insert into public.dot_runs (user_id, dot_id, kind)
  values (p_user_id, p_dot_id, p_kind)
  returning id into slot;
  return jsonb_build_object('run', slot);
end;
$$;

-- Saves what one run of a dot did once its answer is complete, all or nothing: the user's
-- message (none when the dot wrote by itself), the answer, the lines under it, the food it
-- logged or removed, new targets, what the dot is for, its routines, and the run's usage.
--   p_question  {id, content, attachments, created_at} or null
--   p_answer    {id, content, origin, meta}
--   p_events    [{id, meta}] in order
--   p_food_add  [{id, date, time, name, amount, kcal, protein_g, carbs_g, fat_g}]
--   p_targets   {date, kcal, protein_g, carbs_g, fat_g} or null: new targets from that day on
--   p_routines  [{op: "create" | "update" | "delete", id, title, instruction, time, weekdays,
--               time_zone, next_run_at}]
create function public.save_dot_reply(
  p_run_id uuid,
  p_user_id uuid,
  p_dot_id uuid,
  p_question jsonb,
  p_answer jsonb,
  p_events jsonb,
  p_food_add jsonb,
  p_food_remove uuid[],
  p_targets jsonb,
  p_purpose text,
  p_routines jsonb,
  p_time_zone text,
  p_calls jsonb,
  p_usage jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  answered_at timestamptz := clock_timestamp();
  v_origin text := coalesce(p_answer ->> 'origin', 'chat');
  item jsonb;
  v_position int := 0;
begin
  if not exists (
    select 1 from public.dots where id = p_dot_id and user_id = p_user_id
  ) then
    raise exception 'Dot % is gone or belongs to another user', p_dot_id
      using errcode = '42501';
  end if;

  if p_question is not null then
    insert into public.dot_messages (
      id, dot_id, user_id, role, content, attachments, created_at
    ) values (
      (p_question ->> 'id')::uuid, p_dot_id, p_user_id, 'user',
      coalesce(p_question ->> 'content', ''),
      coalesce(p_question -> 'attachments', '[]'::jsonb),
      (p_question ->> 'created_at')::timestamptz
    );
  end if;

  insert into public.dot_messages (
    id, dot_id, user_id, role, origin, content, meta, created_at
  ) values (
    (p_answer ->> 'id')::uuid, p_dot_id, p_user_id, 'dot', v_origin,
    p_answer ->> 'content', nullif(p_answer -> 'meta', 'null'::jsonb), answered_at
  );

  -- A millisecond apart, so they keep their order under the answer.
  for item in select * from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) loop
    v_position := v_position + 1;
    insert into public.dot_messages (
      id, dot_id, user_id, role, kind, origin, meta, created_at
    ) values (
      (item ->> 'id')::uuid, p_dot_id, p_user_id, 'dot', 'event', v_origin,
      item -> 'meta', answered_at + v_position * interval '1 millisecond'
    );
  end loop;

  delete from public.food_entries
  where user_id = p_user_id and id = any (coalesce(p_food_remove, '{}'::uuid[]));

  insert into public.food_entries (
    id, user_id, dot_id, date, time, name, amount, kcal, protein_g, carbs_g, fat_g
  )
  select
    (f ->> 'id')::uuid, p_user_id, p_dot_id, (f ->> 'date')::date, f ->> 'time',
    f ->> 'name', f ->> 'amount', (f ->> 'kcal')::int, (f ->> 'protein_g')::numeric,
    (f ->> 'carbs_g')::numeric, (f ->> 'fat_g')::numeric
  from jsonb_array_elements(coalesce(p_food_add, '[]'::jsonb)) f;

  if p_targets is not null then
    insert into public.macro_targets (user_id, dot_id, date, kcal, protein_g, carbs_g, fat_g)
    values (
      p_user_id, p_dot_id, (p_targets ->> 'date')::date, (p_targets ->> 'kcal')::int,
      (p_targets ->> 'protein_g')::int, (p_targets ->> 'carbs_g')::int,
      (p_targets ->> 'fat_g')::int
    );
  end if;

  for item in select * from jsonb_array_elements(coalesce(p_routines, '[]'::jsonb)) loop
    if item ->> 'op' = 'delete' then
      delete from public.dot_routines
      where id = (item ->> 'id')::uuid and dot_id = p_dot_id and user_id = p_user_id;
    elsif item ->> 'op' = 'update' then
      update public.dot_routines set
        title = item ->> 'title',
        instruction = item ->> 'instruction',
        time = item ->> 'time',
        weekdays = item ->> 'weekdays',
        time_zone = item ->> 'time_zone',
        next_run_at = (item ->> 'next_run_at')::timestamptz
      where id = (item ->> 'id')::uuid and dot_id = p_dot_id and user_id = p_user_id;
    else
      insert into public.dot_routines (
        id, dot_id, user_id, title, instruction, time, weekdays, time_zone, next_run_at
      ) values (
        (item ->> 'id')::uuid, p_dot_id, p_user_id, item ->> 'title', item ->> 'instruction',
        item ->> 'time', item ->> 'weekdays', item ->> 'time_zone',
        (item ->> 'next_run_at')::timestamptz
      );
    end if;
  end loop;

  update public.dot_state set
    purpose = coalesce(p_purpose, purpose),
    time_zone = coalesce(p_time_zone, time_zone),
    last_user_message_at = case
      when p_question is not null then (p_question ->> 'created_at')::timestamptz
      else last_user_message_at
    end,
    unanswered_checkins = case
      when p_question is not null then 0
      when v_origin = 'checkin' then unanswered_checkins + 1
      else unanswered_checkins
    end,
    last_checkin_at = case when v_origin = 'checkin' then answered_at else last_checkin_at end
  where dot_id = p_dot_id;

  update public.dot_runs set
    status = 'ok',
    answer_id = (p_answer ->> 'id')::uuid,
    calls = p_calls,
    model = p_usage ->> 'model',
    fast = (p_usage ->> 'fast')::boolean,
    input_tokens = (p_usage ->> 'input')::int,
    cached_tokens = (p_usage ->> 'cached')::int,
    output_tokens = (p_usage ->> 'output')::int,
    ms = (p_usage ->> 'ms')::int
  where id = p_run_id and user_id = p_user_id;
end;
$$;

-- The dots whose user hasn't written for a day and who may check in: at most one check-in a
-- dot a day and two a user, none after two went unanswered, during a workout or in a dot's
-- first day. The function still looks at the user's local time (quiet hours).
create function public.dots_due_checkins(p_limit int)
returns table (dot_id uuid, user_id uuid, name text, time_zone text, last_checkin_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select c.id, c.user_id, c.name, s.time_zone, s.last_checkin_at
  from public.dots c
  join public.dot_state s on s.dot_id = c.id
  join public.profiles p on p.id = c.user_id
  where c.created_at < now() - interval '24 hours'
    and coalesce(s.last_user_message_at, c.created_at) < now() - interval '24 hours'
    and (s.last_checkin_at is null or s.last_checkin_at < now() - interval '20 hours')
    and s.unanswered_checkins < 2
    and s.time_zone is not null
    and p.coach_consent_at is not null
    and (
      select count(*) from public.dot_messages m
      where m.user_id = c.user_id and m.origin = 'checkin' and m.kind = 'message'
        and m.created_at > now() - interval '20 hours'
    ) < 2
    and not exists (
      select 1 from public.workout_entries w
      where w.user_id = c.user_id and w.finished_at is null
        and w.started_at > now() - interval '4 hours'
    )
  order by coalesce(s.last_user_message_at, c.created_at)
  limit p_limit
$$;

-- Only the Edge Functions (service role) call these.
revoke execute on function public.start_dot_run(uuid, uuid, text, int, int)
  from public, anon, authenticated;
revoke execute on function public.save_dot_reply(
  uuid, uuid, uuid, jsonb, jsonb, jsonb, jsonb, uuid[], jsonb, text, jsonb, text, jsonb, jsonb
) from public, anon, authenticated;
revoke execute on function public.dots_due_checkins(int) from public, anon, authenticated;
grant execute on function public.start_dot_run(uuid, uuid, text, int, int)
  to service_role;
grant execute on function public.save_dot_reply(
  uuid, uuid, uuid, jsonb, jsonb, jsonb, jsonb, uuid[], jsonb, text, jsonb, text, jsonb, jsonb
) to service_role;
grant execute on function public.dots_due_checkins(int) to service_role;

-- Every five minutes the database calls dots-tick, which sends the routines that are due and
-- the check-ins. Its address and shared secret come from the Vault (README, "Dots"); without
-- them nothing is sent.
create extension if not exists pg_cron;

create function private.request_dots_tick() returns void
language plpgsql security definer set search_path = '' as $$
declare
  base_url text;
  secret text;
begin
  select decrypted_secret into base_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into secret
  from vault.decrypted_secrets where name = 'dots_tick_secret';
  if base_url is null or secret is null then
    return;
  end if;
  perform net.http_post(
    url := rtrim(base_url, '/') || '/functions/v1/dots-tick',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Webhook-Secret', secret),
    timeout_milliseconds := 120000
  );
end $$;

revoke execute on function private.request_dots_tick() from public;

select cron.schedule('dots-tick', '*/5 * * * *', 'select private.request_dots_tick()');
