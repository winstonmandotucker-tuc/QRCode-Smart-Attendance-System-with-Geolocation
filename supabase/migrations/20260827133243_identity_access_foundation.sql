create type public.app_role as enum ('admin', 'lecturer', 'student');
create type public.account_status as enum ('pending', 'active', 'suspended', 'rejected');

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 120),
  phone_number text check (phone_number is null or char_length(phone_number) between 7 and 24),
  status public.account_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  user_id uuid primary key references public.profiles(user_id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now()
);

create table public.student_roster (
  roster_id bigint generated always as identity primary key,
  student_id text not null unique check (student_id ~ '^[A-Z0-9][A-Z0-9/_-]{2,31}$'),
  full_name text not null check (char_length(full_name) between 2 and 120),
  email text,
  phone_number text,
  user_id uuid unique references auth.users(id) on delete set null,
  status public.account_status not null default 'pending',
  created_at timestamptz not null default now(),
  check (email is not null or phone_number is not null)
);

create table public.audit_events (
  event_id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null check (char_length(action) between 3 and 80),
  target_type text not null check (char_length(target_type) between 2 and 40),
  target_id text,
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create function private.has_active_role(p_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles r
    join public.profiles p on p.user_id = r.user_id
    where r.user_id = (select auth.uid())
      and r.role = p_role
      and p.status = 'active'::public.account_status
  );
$$;

revoke all on function private.has_active_role(public.app_role) from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.has_active_role(public.app_role) to authenticated;

create or replace function public.create_class_session(
  p_course_title text,
  p_course_code text,
  p_location_name text,
  p_latitude double precision,
  p_longitude double precision,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_note text default '',
  p_radius_m integer default 50
)
returns table(course_id uuid, token text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_id uuid;
begin
  if not private.has_active_role('lecturer'::public.app_role) then
    raise exception 'active lecturer access required' using errcode = '42501';
  end if;

  insert into public.classes (
    lecturer_id,
    course_title,
    course_code,
    location_name,
    latitude,
    longitude,
    starts_at,
    ends_at,
    note,
    radius_m,
    token_hash
  )
  values (
    (select auth.uid()),
    trim(p_course_title),
    upper(trim(p_course_code)),
    trim(p_location_name),
    p_latitude,
    p_longitude,
    p_starts_at,
    p_ends_at,
    trim(coalesce(p_note, '')),
    p_radius_m,
    encode(extensions.digest(v_token, 'sha256'), 'hex')
  )
  returning classes.course_id into v_id;

  return query select v_id, v_token;
end;
$$;

revoke all on function public.create_class_session(
  text,
  text,
  text,
  double precision,
  double precision,
  timestamptz,
  timestamptz,
  text,
  integer
) from public, anon, authenticated;
grant execute on function public.create_class_session(
  text,
  text,
  text,
  double precision,
  double precision,
  timestamptz,
  timestamptz,
  text,
  integer
) to authenticated;

insert into public.profiles (user_id, display_name, phone_number, status)
select l.lecturer_id, l.full_name, l.phone_number, 'pending'::public.account_status
from public.lecturers l
on conflict (user_id) do nothing;

insert into public.user_roles (user_id, role)
select l.lecturer_id, 'lecturer'::public.app_role
from public.lecturers l
on conflict (user_id) do nothing;

create or replace function public.handle_new_lecturer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text := trim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  v_phone_number text := trim(coalesce(new.raw_user_meta_data ->> 'phone_number', ''));
begin
  insert into public.profiles (user_id, display_name, phone_number, status)
  values (new.id, v_display_name, v_phone_number, 'pending'::public.account_status);

  insert into public.user_roles (user_id, role)
  values (new.id, 'lecturer'::public.app_role);

  insert into public.lecturers (lecturer_id, full_name, phone_number)
  values (new.id, v_display_name, v_phone_number);

  return new;
end;
$$;

revoke all on function public.handle_new_lecturer() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_lecturer();

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.student_roster enable row level security;
alter table public.audit_events enable row level security;

drop policy if exists classes_owner_read on public.classes;
create policy classes_owner_read
on public.classes
for select
to authenticated
using (
  (select auth.uid()) = lecturer_id
  and (select private.has_active_role('lecturer'::public.app_role))
);

drop policy if exists classes_owner_update on public.classes;
create policy classes_owner_update
on public.classes
for update
to authenticated
using (
  (select auth.uid()) = lecturer_id
  and (select private.has_active_role('lecturer'::public.app_role))
)
with check (
  (select auth.uid()) = lecturer_id
  and (select private.has_active_role('lecturer'::public.app_role))
);

drop policy if exists attendance_owner_read on public.attendance;
create policy attendance_owner_read
on public.attendance
for select
to authenticated
using (
  (select private.has_active_role('lecturer'::public.app_role))
  and exists (
    select 1
    from public.classes c
    where c.course_id = attendance.course_id
      and c.lecturer_id = (select auth.uid())
  )
);

create policy profiles_read_self_or_admin
on public.profiles
for select
to authenticated
using (
  (select auth.uid()) = user_id
  or (select private.has_active_role('admin'::public.app_role))
);

create policy user_roles_read_self_or_admin
on public.user_roles
for select
to authenticated
using (
  (select auth.uid()) = user_id
  or (select private.has_active_role('admin'::public.app_role))
);

create policy student_roster_read_linked_or_admin
on public.student_roster
for select
to authenticated
using (
  (select private.has_active_role('admin'::public.app_role))
  or (
    (select auth.uid()) = user_id
    and (select private.has_active_role('student'::public.app_role))
  )
);

create policy audit_events_read_admin
on public.audit_events
for select
to authenticated
using ((select private.has_active_role('admin'::public.app_role)));

revoke all on public.profiles, public.user_roles, public.student_roster, public.audit_events
from anon, authenticated;
grant select on public.profiles, public.user_roles, public.student_roster, public.audit_events
to authenticated;

create function public.get_my_access()
returns table(
  user_id uuid,
  display_name text,
  role public.app_role,
  status public.account_status
)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.user_id, p.display_name, r.role, p.status
  from public.profiles p
  join public.user_roles r on r.user_id = p.user_id
  where p.user_id = (select auth.uid());
$$;

create function public.review_lecturer(
  p_lecturer_id uuid,
  p_approved boolean,
  p_note text
)
returns public.account_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.account_status := case
    when p_approved then 'active'::public.account_status
    else 'rejected'::public.account_status
  end;
begin
  if not private.has_active_role('admin'::public.app_role) then
    raise exception 'active administrator access required' using errcode = '42501';
  end if;

  update public.profiles p
  set status = v_status,
      updated_at = now()
  from public.user_roles r
  where p.user_id = p_lecturer_id
    and r.user_id = p.user_id
    and r.role = 'lecturer'::public.app_role;

  if not found then
    raise exception 'lecturer account not found' using errcode = '22023';
  end if;

  insert into public.audit_events (
    actor_user_id,
    action,
    target_type,
    target_id,
    summary
  )
  values (
    (select auth.uid()),
    'review_lecturer',
    'lecturer',
    p_lecturer_id::text,
    jsonb_build_object(
      'approved', p_approved,
      'note', trim(coalesce(p_note, '')),
      'status', v_status
    )
  );

  return v_status;
end;
$$;

create function public.add_student_roster_entry(
  p_student_id text,
  p_full_name text,
  p_email text,
  p_phone_number text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_roster_id bigint;
  v_student_id text := upper(trim(coalesce(p_student_id, '')));
  v_full_name text := trim(coalesce(p_full_name, ''));
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_phone_number text := nullif(trim(coalesce(p_phone_number, '')), '');
begin
  if not private.has_active_role('admin'::public.app_role) then
    raise exception 'active administrator access required' using errcode = '42501';
  end if;

  insert into public.student_roster (
    student_id,
    full_name,
    email,
    phone_number
  )
  values (
    v_student_id,
    v_full_name,
    v_email,
    v_phone_number
  )
  returning roster_id into v_roster_id;

  insert into public.audit_events (
    actor_user_id,
    action,
    target_type,
    target_id,
    summary
  )
  values (
    (select auth.uid()),
    'add_student_roster_entry',
    'student_roster',
    v_roster_id::text,
    jsonb_build_object('student_id', v_student_id)
  );

  return v_roster_id;
end;
$$;

create function public.bootstrap_first_admin(
  p_user_id uuid,
  p_display_name text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text := trim(coalesce(p_display_name, ''));
begin
  if session_user <> 'postgres' then
    raise exception 'postgres session required' using errcode = '42501';
  end if;

  lock table public.user_roles in share row exclusive mode;

  if exists (
    select 1
    from public.user_roles
    where role = 'admin'::public.app_role
  ) then
    raise exception 'an administrator already exists' using errcode = '42501';
  end if;

  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'Auth user not found' using errcode = '22023';
  end if;

  insert into public.profiles (user_id, display_name, status)
  values (p_user_id, v_display_name, 'active'::public.account_status)
  on conflict (user_id) do update
  set display_name = excluded.display_name,
      status = 'active'::public.account_status,
      updated_at = now();

  insert into public.user_roles (user_id, role)
  values (p_user_id, 'admin'::public.app_role)
  on conflict (user_id) do update
  set role = 'admin'::public.app_role;

  insert into public.audit_events (
    actor_user_id,
    action,
    target_type,
    target_id,
    summary
  )
  values (
    p_user_id,
    'bootstrap_first_admin',
    'profile',
    p_user_id::text,
    jsonb_build_object('display_name', v_display_name)
  );
end;
$$;

create function public.get_admin_access_summary()
returns table(
  pending_lecturers bigint,
  active_lecturers bigint,
  active_students bigint,
  suspended_accounts bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_active_role('admin'::public.app_role) then
    raise exception 'active administrator access required' using errcode = '42501';
  end if;

  return query
  select
    count(*) filter (
      where r.role = 'lecturer'::public.app_role
        and p.status = 'pending'::public.account_status
    )::bigint,
    count(*) filter (
      where r.role = 'lecturer'::public.app_role
        and p.status = 'active'::public.account_status
    )::bigint,
    count(*) filter (
      where r.role = 'student'::public.app_role
        and p.status = 'active'::public.account_status
    )::bigint,
    count(*) filter (
      where p.status = 'suspended'::public.account_status
    )::bigint
  from public.user_roles r
  join public.profiles p on p.user_id = r.user_id;
end;
$$;

revoke all on function public.get_my_access() from public, anon, authenticated;
revoke all on function public.get_admin_access_summary() from public, anon, authenticated;
revoke all on function public.review_lecturer(uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.add_student_roster_entry(text, text, text, text) from public, anon, authenticated;
revoke all on function public.bootstrap_first_admin(uuid, text) from public, anon, authenticated;

grant execute on function public.get_my_access() to authenticated;
grant execute on function public.get_admin_access_summary() to authenticated;
grant execute on function public.review_lecturer(uuid, boolean, text) to authenticated;
grant execute on function public.add_student_roster_entry(text, text, text, text) to authenticated;
grant execute on function public.bootstrap_first_admin(uuid, text) to postgres;
