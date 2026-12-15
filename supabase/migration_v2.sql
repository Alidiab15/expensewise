-- ExpenseWise v2: Budgets, AI Chat Quota, and Work/Shifts Tracker

-- 1. Monthly Budgets
create table if not exists public.monthly_budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month_key text not null check (month_key ~ '^\d{4}-\d{2}$'),
  amount numeric(12,2) not null check (amount >= 0),
  updated_at timestamptz not null default now(),
  unique (user_id, month_key)
);
alter table public.monthly_budgets enable row level security;
create policy "own budgets" on public.monthly_budgets for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.monthly_budgets from anon;
grant select, insert, update, delete on public.monthly_budgets to authenticated;

-- 2. Jobs (Workplaces & Payroll Rules)
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  hourly_rate numeric(10,2) not null default 35.90 check (hourly_rate >= 0),
  overtime_after numeric(4,2) not null default 8.0 check (overtime_after between 1 and 24),
  special_rate_pct integer not null default 150 check (special_rate_pct between 100 and 300),
  break_minutes integer not null default 0 check (break_minutes between 0 and 180),
  paid_break boolean not null default false,
  travel_per_shift numeric(10,2) not null default 0 check (travel_per_shift >= 0),
  cycle_start_day integer not null default 1 check (cycle_start_day between 1 and 28),
  quick_shifts jsonb not null default '[{"label":"08:00 - 16:00","start":"08:00","end":"16:00"},{"label":"16:00 - 23:00","start":"16:00","end":"23:00"}]'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.jobs enable row level security;
create policy "own jobs" on public.jobs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.jobs from anon;
grant select, insert, update, delete on public.jobs to authenticated;

-- 3. Work Shifts (Regular, Special Rate, Sick Days)
create table if not exists public.shifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  shift_date date not null,
  start_time text not null default '08:00' check (start_time ~ '^\d{2}:\d{2}$'),
  end_time text not null default '16:00' check (end_time ~ '^\d{2}:\d{2}$'),
  shift_type text not null default 'regular' check (shift_type in ('regular', 'special', 'sick_1', 'sick_2_3', 'sick_4_plus')),
  break_minutes integer not null default 0 check (break_minutes between 0 and 180),
  hours numeric(6,2) not null check (hours >= 0),
  earned numeric(12,2) not null check (earned >= 0),
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists shifts_user_date on public.shifts (user_id, shift_date desc);
alter table public.shifts enable row level security;
create policy "own shifts" on public.shifts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.shifts from anon;
grant select, insert, update, delete on public.shifts to authenticated;

-- 4. AI Chat & Insights Rate Limit (40 requests per 24h per user)
create table if not exists public.ai_chat_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists ai_chat_log_user on public.ai_chat_log (user_id, at);
alter table public.ai_chat_log enable row level security;
revoke all on public.ai_chat_log from anon, authenticated;

create or replace function public.consume_ai_chat() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not allowed'; end if;
  perform pg_advisory_xact_lock(hashtext('chat:' || auth.uid()::text));
  if (select count(*) from public.ai_chat_log where user_id = auth.uid() and at > now() - interval '24 hours') >= 40 then
    raise exception 'chat_limit';
  end if;
  insert into public.ai_chat_log (user_id) values (auth.uid());
end $$;

revoke execute on function public.consume_ai_chat() from public, anon;
grant execute on function public.consume_ai_chat() to authenticated;
