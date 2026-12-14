-- ExpenseWise: run once in Supabase → SQL Editor

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  merchant text not null check (char_length(merchant) between 1 and 120),
  amount numeric(12,2) not null check (amount > 0),
  spent_on date not null,
  category text not null check (category in ('groceries','dining','transport','bills','shopping','health','education','other')),
  note text check (char_length(note) <= 500),
  receipt_path text check (receipt_path is null or split_part(receipt_path,'/',1) = user_id::text),
  created_at timestamptz not null default now()
);
create index expenses_user_date on public.expenses (user_id, spent_on desc);
alter table public.expenses enable row level security;
create policy "own expenses" on public.expenses for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.expenses from anon;
grant select, insert, update, delete on public.expenses to authenticated;

-- Tables below have no policies: only the functions can touch them.
create table public.admins (user_id uuid primary key references auth.users(id) on delete cascade);
create table public.presence (user_id uuid primary key references auth.users(id) on delete cascade, last_seen timestamptz not null default now());
create table public.scan_log (user_id uuid not null references auth.users(id) on delete cascade, at timestamptz not null default now());
create index scan_log_user on public.scan_log (user_id, at);
alter table public.admins enable row level security;
alter table public.presence enable row level security;
alter table public.scan_log enable row level security;
revoke all on public.admins, public.presence, public.scan_log from anon, authenticated;

create function public.heartbeat() returns void language sql security definer set search_path = '' as $$
  insert into public.presence (user_id, last_seen) select auth.uid(), now() where auth.uid() is not null
  on conflict (user_id) do update set last_seen = now();
$$;

create function public.go_offline() returns void language sql security definer set search_path = '' as $$
  update public.presence set last_seen = now() - interval '1 hour' where user_id = auth.uid();
$$;

create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create function public.admin_stats() returns json language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return json_build_object(
    'registered', (select count(*) from auth.users),
    'confirmed',  (select count(*) from auth.users where email_confirmed_at is not null),
    'online',     (select count(*) from public.presence where last_seen > now() - interval '2 minutes'),
    'active_day', (select count(*) from public.presence where last_seen > now() - interval '24 hours'),
    'new_week',   (select count(*) from auth.users where created_at > now() - interval '7 days')
  );
end $$;

-- 20 AI scans per user per 24h, so one person cannot use up the free quota
create function public.consume_scan() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not allowed'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if (select count(*) from public.scan_log where user_id = auth.uid() and at > now() - interval '24 hours') >= 20 then
    raise exception 'scan_limit';
  end if;
  insert into public.scan_log (user_id) values (auth.uid());
end $$;

create function public.delete_my_account() returns void language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;

revoke execute on function public.heartbeat(), public.go_offline(), public.is_admin(), public.admin_stats(), public.consume_scan(), public.delete_my_account() from public, anon;
grant execute on function public.heartbeat(), public.go_offline(), public.is_admin(), public.admin_stats(), public.consume_scan(), public.delete_my_account() to authenticated;

-- Private receipt images: each user only reaches their own folder
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 3145728, array['image/jpeg']);
create policy "own receipts read" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own receipts add" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own receipts delete" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
