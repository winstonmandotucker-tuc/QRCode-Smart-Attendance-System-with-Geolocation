-- TrackAS production baseline. Apply to a new Supabase project with `supabase db reset`
-- or link a project and run `supabase db push`.
create extension if not exists pgcrypto;

create table if not exists public.lecturers (
  lecturer_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone_number text not null check (char_length(phone_number) between 7 and 24),
  created_at timestamptz not null default now()
);

create table if not exists public.classes (
  course_id uuid primary key default gen_random_uuid(),
  lecturer_id uuid not null references public.lecturers(lecturer_id) on delete cascade,
  course_title text not null check (char_length(course_title) between 2 and 120),
  course_code text not null check (course_code ~ '^[A-Z0-9][A-Z0-9 ._-]{1,31}$'),
  location_name text not null check (char_length(location_name) between 2 and 240),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  radius_m integer not null default 50 check (radius_m between 20 and 500),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  note text not null default '' check (char_length(note) <= 500),
  token_hash text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint valid_class_window check (ends_at > starts_at and ends_at <= starts_at + interval '12 hours')
);

create table if not exists public.attendance (
  attendance_id bigint generated always as identity primary key,
  course_id uuid not null references public.classes(course_id) on delete cascade,
  matric_no text not null check (matric_no ~ '^[A-Z0-9][A-Z0-9/_-]{2,31}$'),
  student_name text not null check (char_length(student_name) between 2 and 120),
  recorded_at timestamptz not null default now(),
  reported_latitude double precision not null check (reported_latitude between -90 and 90),
  reported_longitude double precision not null check (reported_longitude between -180 and 180),
  reported_accuracy_m double precision not null check (reported_accuracy_m between 0 and 10000),
  calculated_distance_m double precision not null check (calculated_distance_m >= 0),
  unique (course_id, matric_no)
);

create index if not exists classes_lecturer_starts_idx on public.classes (lecturer_id, starts_at desc);
create index if not exists attendance_course_recorded_idx on public.attendance (course_id, recorded_at);

alter table public.lecturers enable row level security;
alter table public.classes enable row level security;
alter table public.attendance enable row level security;

create policy "lecturers_read_self" on public.lecturers for select to authenticated
  using ((select auth.uid()) = lecturer_id);
create policy "lecturers_update_self" on public.lecturers for update to authenticated
  using ((select auth.uid()) = lecturer_id) with check ((select auth.uid()) = lecturer_id);
create policy "classes_owner_read" on public.classes for select to authenticated
  using ((select auth.uid()) = lecturer_id);
create policy "classes_owner_update" on public.classes for update to authenticated
  using ((select auth.uid()) = lecturer_id) with check ((select auth.uid()) = lecturer_id);
create policy "attendance_owner_read" on public.attendance for select to authenticated
  using (exists (select 1 from public.classes c where c.course_id = attendance.course_id and c.lecturer_id = (select auth.uid())));

create or replace function public.handle_new_lecturer()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.lecturers (lecturer_id, full_name, phone_number)
  values (new.id, trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), trim(coalesce(new.raw_user_meta_data ->> 'phone_number', '')));
  return new;
end;
$$;
revoke all on function public.handle_new_lecturer() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_lecturer();

create or replace function public.create_class_session(
  p_course_title text, p_course_code text, p_location_name text,
  p_latitude double precision, p_longitude double precision,
  p_starts_at timestamptz, p_ends_at timestamptz, p_note text default '', p_radius_m integer default 50
) returns table(course_id uuid, token text)
language plpgsql security definer set search_path = '' as $$
declare v_token text := encode(extensions.gen_random_bytes(32), 'hex'); v_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'authentication required' using errcode = '42501'; end if;
  insert into public.classes (lecturer_id, course_title, course_code, location_name, latitude, longitude, starts_at, ends_at, note, radius_m, token_hash)
  values ((select auth.uid()), trim(p_course_title), upper(trim(p_course_code)), trim(p_location_name), p_latitude, p_longitude,
          p_starts_at, p_ends_at, trim(coalesce(p_note, '')), p_radius_m,
          encode(extensions.digest(v_token, 'sha256'), 'hex')) returning classes.course_id into v_id;
  return query select v_id, v_token;
end;
$$;
revoke all on function public.create_class_session(text,text,text,double precision,double precision,timestamptz,timestamptz,text,integer) from public, anon;
grant execute on function public.create_class_session(text,text,text,double precision,double precision,timestamptz,timestamptz,text,integer) to authenticated;

create or replace function public.get_attendance_session(p_course_id uuid, p_token text)
returns table(course_title text, course_code text, location_name text, starts_at timestamptz, ends_at timestamptz, radius_m integer)
language sql security definer set search_path = '' stable as $$
  select c.course_title, c.course_code, c.location_name, c.starts_at, c.ends_at, c.radius_m
  from public.classes c where c.course_id = p_course_id and c.is_active
    and extensions.digest(coalesce(p_token, ''), 'sha256') = decode(c.token_hash, 'hex')
    and now() between c.starts_at - interval '15 minutes' and c.ends_at;
$$;
revoke all on function public.get_attendance_session(uuid,text) from public, anon, authenticated;
grant execute on function public.get_attendance_session(uuid,text) to anon, authenticated;

create or replace function public.mark_attendance(
  p_course_id uuid, p_token text, p_matric_no text, p_student_name text,
  p_latitude double precision, p_longitude double precision, p_accuracy_m double precision
) returns table(recorded_at timestamptz, distance_m double precision, course_code text, course_title text)
language plpgsql security definer set search_path = '' as $$
declare c public.classes%rowtype; v_distance double precision; v_recorded timestamptz;
begin
  select * into c from public.classes where course_id = p_course_id for update;
  if not found or not c.is_active or extensions.digest(coalesce(p_token, ''), 'sha256') <> decode(c.token_hash, 'hex') then
    raise exception 'invalid or closed attendance session' using errcode = '22023';
  end if;
  if now() < c.starts_at - interval '15 minutes' or now() > c.ends_at then raise exception 'attendance window is closed' using errcode = '22023'; end if;
  if p_accuracy_m is null or p_accuracy_m > least(100, c.radius_m) then raise exception 'location accuracy is insufficient' using errcode = '22023'; end if;
  v_distance := 6371000 * 2 * asin(sqrt(power(sin(radians(p_latitude - c.latitude) / 2), 2) + cos(radians(c.latitude)) * cos(radians(p_latitude)) * power(sin(radians(p_longitude - c.longitude) / 2), 2)));
  if v_distance + p_accuracy_m > c.radius_m then raise exception 'device is outside the attendance area' using errcode = '22023'; end if;
  insert into public.attendance(course_id, matric_no, student_name, reported_latitude, reported_longitude, reported_accuracy_m, calculated_distance_m)
  values (p_course_id, upper(trim(p_matric_no)), trim(p_student_name), p_latitude, p_longitude, p_accuracy_m, v_distance)
  returning attendance.recorded_at into v_recorded;
  return query select v_recorded, v_distance, c.course_code, c.course_title;
exception when unique_violation then raise exception 'attendance has already been recorded for this student' using errcode = '23505';
end;
$$;
revoke all on function public.mark_attendance(uuid,text,text,text,double precision,double precision,double precision) from public, anon, authenticated;
grant execute on function public.mark_attendance(uuid,text,text,text,double precision,double precision,double precision) to anon, authenticated;

grant usage on schema public to anon, authenticated;
revoke all on public.lecturers, public.classes, public.attendance from anon, authenticated;
grant select on public.lecturers to authenticated;
grant update (full_name, phone_number) on public.lecturers to authenticated;
grant select on public.classes to authenticated;
grant update (is_active) on public.classes to authenticated;
grant select on public.attendance to authenticated;
