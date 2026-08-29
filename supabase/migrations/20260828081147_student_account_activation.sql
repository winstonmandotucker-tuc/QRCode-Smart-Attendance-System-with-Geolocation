create or replace function private.normalize_phone(p_phone text)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select nullif(regexp_replace(trim(coalesce(p_phone, '')), '[\s().-]', '', 'g'), '');
$$;

revoke all on function private.normalize_phone(text) from public, anon, authenticated;

update public.student_roster
set email = nullif(lower(trim(coalesce(email, ''))), ''),
    phone_number = private.normalize_phone(phone_number);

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
  if not private.has_active_role('admin'::public.app_role) then
    raise exception 'active administrator access required' using errcode = '42501';
  end if;

  if v_student_id !~ '^[A-Z0-9][A-Z0-9/_-]{2,31}$' then
    raise exception 'invalid student roster entry' using errcode = '22023';
  end if;

  if char_length(v_full_name) < 2 or char_length(v_full_name) > 120 then
    raise exception 'invalid student roster entry' using errcode = '22023';
  end if;

  if v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'invalid student roster entry' using errcode = '22023';
  end if;

  if v_phone_number is not null and v_phone_number !~ '^\+?[0-9]{7,24}$' then
    raise exception 'invalid student roster entry' using errcode = '22023';
  end if;

  if v_email is null and v_phone_number is null then
    raise exception 'a verified school contact is required' using errcode = '22023';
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
    jsonb_build_object('roster_id', v_roster_id)
  );

  return v_roster_id;
end;
$$;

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
  if v_user_id is null then
    raise exception 'student activation unavailable' using errcode = '42501';
  end if;

  if v_student_id !~ '^[A-Z0-9][A-Z0-9/_-]{2,31}$' then
    raise exception 'student activation unavailable' using errcode = '22023';
  end if;

  select
    case when u.email_confirmed_at is not null then lower(trim(u.email)) end,
    case when u.phone_confirmed_at is not null then private.normalize_phone(u.phone) end
  into v_verified_email, v_verified_phone
  from auth.users u
  where u.id = v_user_id;

  if v_verified_email is null and v_verified_phone is null then
    raise exception 'student activation unavailable' using errcode = '22023';
  end if;

  select r.*
  into v_roster
  from public.student_roster r
  join auth.users u on u.id = v_user_id
  where r.student_id = v_student_id
    and r.user_id is null
    and r.status = 'pending'::public.account_status
    and (
      (u.email_confirmed_at is not null and r.email = lower(u.email))
      or (
        u.phone_confirmed_at is not null
        and r.phone_number = private.normalize_phone(u.phone)
      )
    )
  for update of r;

  if not found then
    raise exception 'student activation unavailable' using errcode = '22023';
  end if;

  update public.profiles p
  set status = 'active'::public.account_status,
      updated_at = now()
  where p.user_id = v_user_id
    and p.status = 'pending'::public.account_status;

  if not found then
    raise exception 'student activation unavailable' using errcode = '22023';
  end if;

  update public.user_roles
  set role = 'student'::public.app_role
  where user_id = v_user_id;

  if not found then
    raise exception 'student activation unavailable' using errcode = '22023';
  end if;

  update public.student_roster
  set user_id = v_user_id,
      status = 'active'::public.account_status
  where roster_id = v_roster.roster_id
    and user_id is null
    and status = 'pending'::public.account_status;

  if not found then
    raise exception 'student activation unavailable' using errcode = '22023';
  end if;

  insert into public.audit_events (
    actor_user_id,
    action,
    target_type,
    target_id,
    summary
  )
  values (
    v_user_id,
    'activate_student_account',
    'student_roster',
    v_roster.roster_id::text,
    jsonb_build_object('roster_id', v_roster.roster_id)
  );
end;
$$;

revoke all on function public.add_student_roster_entry(text, text, text, text) from public, anon, authenticated;
revoke all on function public.activate_student_account(text) from public, anon, authenticated;

grant execute on function public.add_student_roster_entry(text, text, text, text) to authenticated;
grant execute on function public.activate_student_account(text) to authenticated;
