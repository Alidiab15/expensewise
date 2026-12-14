// Runs schema.sql on an in-memory Postgres (with Supabase's auth/storage stubbed) and checks isolation.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const db = new PGlite()
await db.exec(`
create role anon; create role authenticated;
create schema auth; create schema storage;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(n text) returns text[] language sql immutable as $$ select string_to_array(n, '/') $$;
grant usage on schema public, auth, storage to anon, authenticated;
grant select, insert, delete on storage.objects to authenticated;
`)
await db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b'
await db.exec(`insert into auth.users (id,email) values ('${A}','a@x'),('${B}','b@x'); insert into public.admins values ('${A}')`)
const as = async (uid, role = 'authenticated') => db.exec(`reset role; set test.uid = '${uid}'; set role ${role}`)
const q = async (s) => (await db.query(s)).rows
const ins = `insert into expenses (merchant,amount,spent_on,category) values ('Shop',10,'2026-12-01','other')`
let n = 0
const ok = (name) => console.log('PASS', ++n, name)

await as(A); await q(ins); assert.equal((await q('select * from expenses')).length, 1); ok('owner sees own expense')
await as(B)
assert.equal((await q('select * from expenses')).length, 0); ok('other user sees nothing')
assert.equal((await db.query(`update expenses set amount=1`)).affectedRows, 0); ok('cannot edit others')
assert.equal((await db.query(`delete from expenses`)).affectedRows, 0); ok('cannot delete others')
await assert.rejects(q(`insert into expenses (user_id,merchant,amount,spent_on,category) values ('${A}','x',1,'2026-12-01','other')`)); ok('cannot insert as someone else')
await assert.rejects(q(`insert into expenses (merchant,amount,spent_on,category,receipt_path) values ('x',1,'2026-12-01','other','${A}/1.jpg')`)); ok('cannot point at others receipt')
await assert.rejects(q(`insert into storage.objects values ('receipts','${A}/1.jpg')`)); ok('cannot upload to others folder')
await assert.rejects(q('select admin_stats()')); ok('non-admin gets no stats')
await assert.rejects(q(`insert into admins values ('${B}')`)); ok('cannot make self admin')
await assert.rejects(q('select * from presence')); ok('presence table hidden')
await q('select heartbeat()'); await as(A); await q('select heartbeat()')
let s = (await q('select admin_stats() s'))[0].s
assert.equal(s.registered, 2); assert.equal(s.online, 2); ok('admin sees 2 registered, 2 online')
await as(B); await q('select go_offline()'); await as(A)
assert.equal((await q('select admin_stats() s'))[0].s.online, 1); ok('logout drops online count')
for (let i = 0; i < 20; i++) await q('select consume_scan()')
await assert.rejects(q('select consume_scan()'), /scan_limit/); ok('21st scan blocked')
await as('', 'anon'); await assert.rejects(q('select * from expenses')); await assert.rejects(q('select heartbeat()')); ok('anonymous blocked')
await as(B); await q(ins); await q('select delete_my_account()'); await db.exec('reset role')
assert.equal((await q(`select * from expenses where user_id='${B}'`)).length, 0); assert.equal((await q('select * from auth.users')).length, 1); ok('delete account removes own data only')
