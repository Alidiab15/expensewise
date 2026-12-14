-- Run AFTER you have registered in the app. Put your own email.
insert into public.admins (user_id)
select id from auth.users where email = 'YOUR_EMAIL@example.com'
on conflict do nothing;
