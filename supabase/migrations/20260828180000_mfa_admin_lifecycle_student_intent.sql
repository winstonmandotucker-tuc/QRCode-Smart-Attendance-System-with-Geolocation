-- Forward-only hardening: AAL2 protects administrator authority, account state
-- transitions are audited compare-and-set operations, and Auth metadata selects
-- only a constrained provisioning path for newly created accounts.

create or replace function private.has_active_admin_aal2()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'aal') = 'aal2', false)
    and private.has_active_role('admin'::public.app_role);
$$;

revoke all on function private.has_active_admin_aal2() from public, anon, authenticated;
grant execute on function private.has_active_admin_aal2() to authenticated;

drop policy if exists profiles_read_self_or_admin on public.profiles;
create policy profiles_read_self_or_admin
on public.profiles
for select
to authenticated
using (
  (select auth.uid()) = user_id
  or (select private.has_active_admin_aal2())
);

drop policy if exists user_roles_read_self_or_admin on public.user_roles;
create policy user_roles_read_self_or_admin
on public.user_roles
for select
to authenticated
using (
  (select auth.uid()) = user_id
  or (select private.has_active_admin_aal2())
);

drop policy if exists student_roster_read_linked_or_admin on public.student_roster;
create policy student_roster_read_linked_or_admin
on public.student_roster
for select
to authenticated
using (
  (select private.has_active_admin_aal2())
  or (
    (select auth.uid()) = user_id
    and (select private.has_active_role('student'::public.app_role))
  )
);

drop policy if exists audit_events_read_admin on public.audit_events;
create policy audit_events_read_admin
on public.audit_events
for select
to authenticated
using ((select private.has_active_admin_aal2()));

create or replace function public.get_admin_access_summary()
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
  if not private.has_active_admin_aal2() then
    raise exception 'multi-factor administrator access required' using errcode = '42501';
  end if;

  return query
  select
    count(*) filter (where r.role = 'lecturer'::public.app_role and p.status = 'pending'::public.account_status)::bigint,
    count(*) filter (where r.role = 'lecturer'::public.app_role and p.status = 'active'::public.account_status)::bigint,
    count(*) filter (where r.role = 'student'::public.app_role and p.status = 'active'::public.account_status)::bigint,
    count(*) filter (where p.status = 'suspended'::public.account_status)::bigint
  from public.user_roles r
  join public.profiles p on p.user_id = r.user_id;
end;
$$;

create or replace function public.review_lecturer(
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
  v_note text := trim(coalesce(p_note, ''));
  v_status public.account_status := case when p_approved then 'active'::public.account_status else 'rejected'::public.account_status end;
begin
  if not private.has_active_admin_aal2() then
    raise exception 'multi-factor administrator access required' using errcode = '42501';
  end if;
  if char_length(v_note) > 500 then
    raise exception 'lecturer review note is too long' using errcode = '22023';
  end if;

  update public.profiles p
  set status = v_status, updated_at = now()
  from public.user_roles r
  where p.user_id = p_lecturer_id
    and r.user_id = p.user_id
    and r.role = 'lecturer'::public.app_role
    and p.status = 'pending'::public.account_status;
  if not found then
    raise exception 'lecturer review state conflict' using errcode = '22023';
  end if;

  insert into public.audit_events (actor_user_id, action, target_type, target_id, summary)
  values ((select auth.uid()), 'review_lecturer', 'lecturer', p_lecturer_id::text,
    jsonb_build_object('approved', p_approved, 'note', v_note, 'status', v_status));
  return v_status;
end;
$$;

create or replace function public.add_student_roster_entry(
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
  v_phone_number text := private.normalize_phone(p_phone_number);
begin
  if not private.has_active_admin_aal2() then
    raise exception 'multi-factor administrator access required' using errcode = '42501';
  end if;
  if v_student_id !~ '^[A-Z0-9][A-Z0-9/_-]{2,31}$'
    or char_length(v_full_name) < 2 or char_length(v_full_name) > 120
    or (v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$')
    or (v_phone_number is not null and v_phone_number !~ '^\+?[0-9]{7,24}$')
    or (v_email is null and v_phone_number is null) then
    raise exception 'invalid student roster entry' using errcode = '22023';
  end if;

  insert into public.student_roster (student_id, full_name, email, phone_number)
  values (v_student_id, v_full_name, v_email, v_phone_number)
  returning roster_id into v_roster_id;
  insert into public.audit_events (actor_user_id, action, target_type, target_id, summary)
  values ((select auth.uid()), 'add_student_roster_entry', 'student_roster', v_roster_id::text,
    jsonb_build_object('roster_id', v_roster_id));
  return v_roster_id;
exception
  when unique_violation then
    raise exception 'invalid student roster entry' using errcode = '22023';
end;
$$;

create or replace function public.set_account_suspension(
  p_user_id uuid,
  p_suspended boolean,
  p_note text
)
returns public.account_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := trim(coalesce(p_note, ''));
  v_expected_status public.account_status := case when p_suspended then 'active'::public.account_status else 'suspended'::public.account_status end;
  v_next_status public.account_status := case when p_suspended then 'suspended'::public.account_status else 'active'::public.account_status end;
begin
  if not private.has_active_admin_aal2() then
    raise exception 'multi-factor administrator access required' using errcode = '42501';
  end if;
  if char_length(v_note) > 500 then
    raise exception 'account state note is too long' using errcode = '22023';
  end if;

  update public.profiles p
  set status = v_next_status, updated_at = now()
  from public.user_roles r
  where p.user_id = p_user_id
    and r.user_id = p.user_id
    and r.role in ('lecturer'::public.app_role, 'student'::public.app_role)
    and p.status = v_expected_status;
  if not found then
    raise exception 'account state conflict' using errcode = '22023';
  end if;

  insert into public.audit_events (actor_user_id, action, target_type, target_id, summary)
  values ((select auth.uid()), 'set_account_suspension', 'profile', p_user_id::text,
    jsonb_build_object('suspended', p_suspended, 'note', v_note, 'status', v_next_status));
  return v_next_status;
end;
$$;

create or replace function public.handle_new_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_intent text := coalesce(new.raw_user_meta_data ->> 'account_intent', '');
  v_display_name text := trim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  v_phone_number text := private.normalize_phone(new.raw_user_meta_data ->> 'phone_number');
begin
  if v_intent not in ('lecturer', 'student') then
    raise exception 'invalid account intent' using errcode = '22023';
  end if;
  if char_length(v_display_name) < 2 or char_length(v_display_name) > 120 then
    raise exception 'invalid account intent' using errcode = '22023';
  end if;

  if v_intent = 'lecturer' then
    if v_phone_number is null or v_phone_number !~ '^\+?[0-9]{7,24}$' then
      raise exception 'invalid account intent' using errcode = '22023';
    end if;
    insert into public.profiles (user_id, display_name, phone_number, status)
    values (new.id, v_display_name, v_phone_number, 'pending'::public.account_status);
    insert into public.user_roles (user_id, role)
    values (new.id, 'lecturer'::public.app_role);
    insert into public.lecturers (lecturer_id, full_name, phone_number)
    values (new.id, v_display_name, v_phone_number);
  else
    insert into public.profiles (user_id, display_name, status)
    values (new.id, v_display_name, 'pending'::public.account_status);
    insert into public.user_roles (user_id, role)
    values (new.id, 'student'::public.app_role);
  end if;
  return new;
end;
$$;

revoke all on function public.handle_new_account() from public, anon, authenticated;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_account();

create or replace function public.activate_student_account(p_student_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_student_id text := upper(trim(coalesce(p_student_id, '')));
  v_verified_email text;
  v_verified_phone text;
  v_roster public.student_roster%rowtype;
begin
  if v_user_id is null then raise exception 'student activation unavailable' using errcode = '42501'; end if;
  if v_student_id !~ '^[A-Z0-9][A-Z0-9/_-]{2,31}$' then raise exception 'student activation unavailable' using errcode = '22023'; end if;
  select case when u.email_confirmed_at is not null then lower(trim(u.email)) end,
         case when u.phone_confirmed_at is not null then private.normalize_phone(u.phone) end
  into v_verified_email, v_verified_phone from auth.users u where u.id = v_user_id;
  if v_verified_email is null and v_verified_phone is null then raise exception 'student activation unavailable' using errcode = '22023'; end if;

  select r.* into v_roster from public.student_roster r
  where r.student_id = v_student_id and r.user_id is null and r.status = 'pending'::public.account_status
    and ((v_verified_email is not null and lower(trim(r.email)) = v_verified_email and
      (select count(*) from public.student_roster e where e.status = 'pending'::public.account_status and e.user_id is null and lower(trim(e.email)) = v_verified_email) = 1)
      or (v_verified_phone is not null and private.normalize_phone(r.phone_number) = v_verified_phone and
      (select count(*) from public.student_roster p where p.status = 'pending'::public.account_status and p.user_id is null and private.normalize_phone(p.phone_number) = v_verified_phone) = 1))
  for update of r;
  if not found then raise exception 'student activation unavailable' using errcode = '22023'; end if;

  update public.profiles p set status = 'active'::public.account_status, updated_at = now()
  where p.user_id = v_user_id and p.status = 'pending'::public.account_status;
  if not found then raise exception 'student activation unavailable' using errcode = '22023'; end if;
  update public.user_roles r set role = 'student'::public.app_role
  where r.user_id = v_user_id and r.role in ('student'::public.app_role, 'lecturer'::public.app_role);
  if not found then raise exception 'student activation unavailable' using errcode = '22023'; end if;
  update public.student_roster set user_id = v_user_id, status = 'active'::public.account_status
  where roster_id = v_roster.roster_id and user_id is null and status = 'pending'::public.account_status;
  if not found then raise exception 'student activation unavailable' using errcode = '22023'; end if;
  insert into public.audit_events (actor_user_id, action, target_type, target_id, summary)
  values (v_user_id, 'activate_student_account', 'student_roster', v_roster.roster_id::text,
    jsonb_build_object('roster_id', v_roster.roster_id));
end;
$$;

revoke all on function public.get_admin_access_summary() from public, anon, authenticated;
revoke all on function public.review_lecturer(uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.add_student_roster_entry(text, text, text, text) from public, anon, authenticated;
revoke all on function public.set_account_suspension(uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.activate_student_account(text) from public, anon, authenticated;
grant execute on function public.get_admin_access_summary() to authenticated;
grant execute on function public.review_lecturer(uuid, boolean, text) to authenticated;
grant execute on function public.add_student_roster_entry(text, text, text, text) to authenticated;
grant execute on function public.set_account_suspension(uuid, boolean, text) to authenticated;
grant execute on function public.activate_student_account(text) to authenticated;
