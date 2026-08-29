\set ON_ERROR_STOP on

begin;

do $verification$
declare
  v_labels text[];
  v_table text;
begin
  select array_agg(e.enumlabel order by e.enumsortorder)
    into v_labels
  from pg_catalog.pg_enum e
  join pg_catalog.pg_type t on t.oid = e.enumtypid
  join pg_catalog.pg_namespace n on n.oid = t.typnamespace
  where n.nspname = 'public' and t.typname = 'app_role';

  if v_labels is distinct from array['admin', 'lecturer', 'student']::text[] then
    raise exception 'app_role labels are missing or incorrect: %', v_labels;
  end if;

  select array_agg(e.enumlabel order by e.enumsortorder)
    into v_labels
  from pg_catalog.pg_enum e
  join pg_catalog.pg_type t on t.oid = e.enumtypid
  join pg_catalog.pg_namespace n on n.oid = t.typnamespace
  where n.nspname = 'public' and t.typname = 'account_status';

  if v_labels is distinct from array['pending', 'active', 'suspended', 'rejected']::text[] then
    raise exception 'account_status labels are missing or incorrect: %', v_labels;
  end if;

  foreach v_table in array array['profiles', 'user_roles', 'student_roster', 'audit_events'] loop
    if not exists (
      select 1
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = v_table
        and c.relkind = 'r'
        and c.relrowsecurity
    ) then
      raise exception 'public.% is missing or does not have RLS enabled', v_table;
    end if;

    if has_table_privilege('anon', format('public.%I', v_table), 'select')
       or has_table_privilege('anon', format('public.%I', v_table), 'insert')
       or has_table_privilege('anon', format('public.%I', v_table), 'update')
       or has_table_privilege('anon', format('public.%I', v_table), 'delete') then
      raise exception 'anon unexpectedly has a data privilege on public.%', v_table;
    end if;

    if not has_table_privilege('authenticated', format('public.%I', v_table), 'select')
       or has_table_privilege('authenticated', format('public.%I', v_table), 'insert')
       or has_table_privilege('authenticated', format('public.%I', v_table), 'update')
       or has_table_privilege('authenticated', format('public.%I', v_table), 'delete') then
      raise exception 'authenticated table privileges are not read-only on public.%', v_table;
    end if;
  end loop;

  if has_function_privilege('anon', 'public.get_my_access()', 'execute')
     or has_function_privilege('anon', 'public.get_admin_access_summary()', 'execute')
     or has_function_privilege('anon', 'public.review_lecturer(uuid,boolean,text)', 'execute')
     or has_function_privilege('anon', 'public.add_student_roster_entry(text,text,text,text)', 'execute')
     or has_function_privilege('anon', 'public.activate_student_account(text)', 'execute')
     or has_function_privilege(
       'anon',
       'public.create_class_session(text,text,text,double precision,double precision,timestamptz,timestamptz,text,integer)',
       'execute'
     )
     or has_function_privilege('anon', 'public.bootstrap_first_admin(uuid,text)', 'execute') then
    raise exception 'anon unexpectedly has EXECUTE on an authenticated or administrator RPC';
  end if;

  if not has_function_privilege('authenticated', 'public.get_my_access()', 'execute')
     or not has_function_privilege('authenticated', 'public.get_admin_access_summary()', 'execute')
     or not has_function_privilege('authenticated', 'public.review_lecturer(uuid,boolean,text)', 'execute')
     or not has_function_privilege('authenticated', 'public.add_student_roster_entry(text,text,text,text)', 'execute')
     or not has_function_privilege('authenticated', 'public.activate_student_account(text)', 'execute') then
    raise exception 'authenticated is missing an explicitly exposed access RPC';
  end if;

  if has_function_privilege('anon', 'public.bootstrap_first_admin(uuid,text)', 'execute')
     or has_function_privilege('authenticated', 'public.bootstrap_first_admin(uuid,text)', 'execute')
     or not has_function_privilege('postgres', 'public.bootstrap_first_admin(uuid,text)', 'execute') then
    raise exception 'bootstrap_first_admin(uuid,text) execution privileges are incorrect';
  end if;
end
$verification$;

insert into auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  phone,
  encrypted_password,
  email_confirmed_at,
  phone_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    '10000000-0000-4000-8000-000000000001',
    'authenticated',
    'authenticated',
    'admin-verification@example.invalid',
    '+23270000001',
    '',
    now(),
    now(),
    '{}'::jsonb,
    '{"full_name":"Verification Admin","phone_number":"+23270000001"}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '10000000-0000-4000-8000-000000000002',
    'authenticated',
    'authenticated',
    'lecturer-verification@example.invalid',
    '+23270000002',
    '',
    now(),
    now(),
    '{}'::jsonb,
    '{"full_name":"Verification Lecturer","phone_number":"+23270000002"}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '10000000-0000-4000-8000-000000000003',
    'authenticated',
    'authenticated',
    'student-verification@example.invalid',
    '+23270000003',
    '',
    now(),
    now(),
    '{}'::jsonb,
    '{"full_name":"Verification Student","phone_number":"+23270000003"}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '10000000-0000-4000-8000-000000000004',
    'authenticated',
    'authenticated',
    'ambiguous-student@example.invalid',
    '+23270000004',
    '',
    now(),
    now(),
    '{}'::jsonb,
    '{"full_name":"Ambiguous Student","phone_number":"+23270000004"}'::jsonb,
    now(),
    now()
  );

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);

do $verification$
begin
  begin
    perform public.create_class_session(
      'Pending Lecturer Class',
      'PEN101',
      'Verification Hall',
      8.484,
      -13.234,
      now(),
      now() + interval '1 hour',
      '',
      50
    );
    raise exception 'pending lecturer unexpectedly created a class';
  exception
    when insufficient_privilege then null;
  end;
end
$verification$;

reset role;

select public.bootstrap_first_admin(
  '10000000-0000-4000-8000-000000000001',
  'Verification Admin'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);

do $verification$
declare
  v_access record;
  v_count bigint;
  v_review_audit_count bigint;
  v_status public.account_status;
  v_roster_id bigint;
begin
  select * into strict v_access from public.get_my_access();
  if v_access.user_id <> '10000000-0000-4000-8000-000000000001'::uuid
     or v_access.display_name <> 'Verification Admin'
     or v_access.role <> 'admin'::public.app_role
     or v_access.status <> 'active'::public.account_status then
    raise exception 'get_my_access() returned incorrect admin access: %', row_to_json(v_access);
  end if;

  select count(*) into v_count from public.profiles;
  if v_count < 3 then
    raise exception 'active admin should read all verification profiles, saw only %', v_count;
  end if;

  v_status := public.review_lecturer(
    '10000000-0000-4000-8000-000000000002',
    true,
    '  credentials verified  '
  );
  if v_status <> 'active'::public.account_status then
    raise exception 'review_lecturer() returned %, expected active', v_status;
  end if;

  select count(*) into v_review_audit_count
  from public.audit_events
  where action = 'review_lecturer'
    and target_id = '10000000-0000-4000-8000-000000000002';
  if v_review_audit_count <> 1 then
    raise exception 'first lecturer review should create exactly one audit event, saw %', v_review_audit_count;
  end if;

  if (
    select summary ->> 'note'
    from public.audit_events
    where action = 'review_lecturer'
      and target_id = '10000000-0000-4000-8000-000000000002'
  ) is distinct from 'credentials verified' then
    raise exception 'review note was not normalized before audit';
  end if;

  begin
    perform public.review_lecturer(
      '10000000-0000-4000-8000-000000000002',
      false,
      'conflicting rejection'
    );
    raise exception 'opposite lecturer review unexpectedly succeeded';
  exception
    when invalid_parameter_value then null;
  end;

  begin
    perform public.review_lecturer(
      '10000000-0000-4000-8000-000000000002',
      true,
      'replayed approval'
    );
    raise exception 'replayed lecturer review unexpectedly succeeded';
  exception
    when invalid_parameter_value then null;
  end;

  begin
    perform public.review_lecturer(
      '10000000-0000-4000-8000-000000000003',
      true,
      repeat('x', 501)
    );
    raise exception 'oversized lecturer review note unexpectedly succeeded';
  exception
    when invalid_parameter_value then null;
  end;

  select count(*) into v_count
  from public.audit_events
  where action = 'review_lecturer';
  if v_count <> v_review_audit_count then
    raise exception 'failed/replayed reviews changed audit count from % to %', v_review_audit_count, v_count;
  end if;

  v_roster_id := public.add_student_roster_entry(
    ' stU/001 ',
    ' Verification Student ',
    ' STUDENT@EXAMPLE.INVALID ',
    '+232 70 000 003'
  );
  if v_roster_id is null then
    raise exception 'add_student_roster_entry() did not return a roster id';
  end if;

  select count(*) into v_count
  from public.student_roster
  where roster_id = v_roster_id
    and student_id = 'STU/001'
    and full_name = 'Verification Student'
    and email = 'student@example.invalid'
    and phone_number = '+23270000003'
    and status = 'pending'::public.account_status;
  if v_count <> 1 then
    raise exception 'student roster entry was not normalized as required';
  end if;

  begin
    perform public.add_student_roster_entry(
      'DUP/EMAIL',
      'Duplicate Email Student',
      ' student@example.invalid ',
      '+23270000991'
    );
    raise exception 'duplicate canonical roster email unexpectedly succeeded';
  exception
    when invalid_parameter_value then
      if sqlerrm <> 'invalid student roster entry' then
        raise exception 'duplicate email exposed a non-generic error: %', sqlerrm;
      end if;
  end;

  begin
    perform public.add_student_roster_entry(
      'DUP/PHONE',
      'Duplicate Phone Student',
      'duplicate-phone@example.invalid',
      '+232 (70) 000-003'
    );
    raise exception 'duplicate canonical roster phone unexpectedly succeeded';
  exception
    when invalid_parameter_value then
      if sqlerrm <> 'invalid student roster entry' then
        raise exception 'duplicate phone exposed a non-generic error: %', sqlerrm;
      end if;
  end;

  select count(*) into v_count
  from public.audit_events
  where actor_user_id = '10000000-0000-4000-8000-000000000001'::uuid
    and action in ('bootstrap_first_admin', 'review_lecturer', 'add_student_roster_entry');
  if v_count <> 3 then
    raise exception 'expected three admin audit events, saw %', v_count;
  end if;

  select pending_lecturers + active_lecturers + active_students + suspended_accounts
    into v_count
  from public.get_admin_access_summary();
  if v_count is null then
    raise exception 'get_admin_access_summary() did not return exactly one aggregate row';
  end if;
end
$verification$;

reset role;

do $verification$
begin
  if not exists (
    select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'student_roster_eligible_email_unique'
  ) or not exists (
    select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'student_roster_eligible_phone_unique'
  ) then
    raise exception 'eligible canonical contact unique indexes are missing';
  end if;
end
$verification$;

drop index public.student_roster_eligible_email_unique;
drop index public.student_roster_eligible_phone_unique;

insert into public.student_roster (student_id, full_name, email, phone_number)
values
  (
    'EMAIL/DUPE',
    'Duplicate Email Control',
    'student@example.invalid',
    '+23270000991'
  ),
  (
    'AMB/001',
    'Ambiguous Student One',
    'ambiguous-student@example.invalid',
    '+23270000004'
  ),
  (
    'AMB/002',
    'Ambiguous Student Two',
    'ambiguous-student@example.invalid',
    '+232 (70) 000-004'
  );

do $verification$
begin
  begin
    perform public.bootstrap_first_admin(
      '10000000-0000-4000-8000-000000000002',
      'Second Admin'
    );
    raise exception 'a second bootstrap_first_admin() unexpectedly succeeded';
  exception
    when insufficient_privilege then null;
  end;
end
$verification$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);

do $verification$
declare
  v_access record;
  v_count bigint;
begin
  begin
    perform public.activate_student_account('NO/MATCH');
    raise exception 'unmatched student activation unexpectedly succeeded';
  exception
    when invalid_parameter_value then null;
  end;

  perform public.activate_student_account(' stu/001 ');

  select * into strict v_access from public.get_my_access();
  if v_access.user_id <> '10000000-0000-4000-8000-000000000003'::uuid
     or v_access.role <> 'student'::public.app_role
     or v_access.status <> 'active'::public.account_status then
    raise exception 'student activation returned incorrect access: %', row_to_json(v_access);
  end if;

  select count(*) into v_count
  from public.student_roster
  where student_id = 'STU/001'
    and user_id = '10000000-0000-4000-8000-000000000003'::uuid
    and status = 'active'::public.account_status;
  if v_count <> 1 then
    raise exception 'student activation did not bind exactly one active roster row';
  end if;

  select count(*) into v_count
  from public.audit_events
  where actor_user_id = '10000000-0000-4000-8000-000000000003'::uuid
    and action = 'activate_student_account'
    and summary ? 'roster_id'
    and not (summary ? 'email')
    and not (summary ? 'phone')
    and not (summary ? 'verification_token');
  if v_count <> 1 then
    raise exception 'student activation audit is missing or records contact/token material';
  end if;

  begin
    perform public.activate_student_account('STU/001');
    raise exception 'replayed student activation unexpectedly succeeded';
  exception
    when invalid_parameter_value then null;
  end;

  select count(*) into v_count
  from public.audit_events
  where actor_user_id = '10000000-0000-4000-8000-000000000003'::uuid
    and action = 'activate_student_account';
  if v_count <> 1 then
    raise exception 'failed student activation retry changed audit count to %', v_count;
  end if;
end
$verification$;

reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', true);

do $verification$
begin
  begin
    perform public.activate_student_account('AMB/001');
    raise exception 'ambiguous canonical contact activation unexpectedly succeeded';
  exception
    when invalid_parameter_value then
      if sqlerrm <> 'student activation unavailable' then
        raise exception 'ambiguous activation exposed a non-generic error: %', sqlerrm;
      end if;
  end;
end
$verification$;

reset role;

do $verification$
declare
  v_count bigint;
begin
  select count(*) into v_count
  from public.profiles p
  join public.user_roles r on r.user_id = p.user_id
  where p.user_id = '10000000-0000-4000-8000-000000000004'::uuid
    and p.status = 'pending'::public.account_status
    and r.role = 'lecturer'::public.app_role;
  if v_count <> 1 then
    raise exception 'ambiguous activation changed the caller profile or role';
  end if;

  select count(*) into v_count
  from public.student_roster
  where student_id in ('AMB/001', 'AMB/002')
    and (user_id is not null or status <> 'pending'::public.account_status);
  if v_count <> 0 then
    raise exception 'ambiguous activation changed an eligible roster row';
  end if;

  select count(*) into v_count
  from public.audit_events
  where actor_user_id = '10000000-0000-4000-8000-000000000004'::uuid
    and action = 'activate_student_account';
  if v_count <> 0 then
    raise exception 'ambiguous activation created an audit success event';
  end if;
end
$verification$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);

do $verification$
declare
  v_count bigint;
begin
  select count(*) into v_count
  from public.create_class_session(
    'Approved Lecturer Class',
    'APP101',
    'Verification Hall',
    8.484,
    -13.234,
    now(),
    now() + interval '1 hour',
    '',
    50
  );
  if v_count <> 1 then
    raise exception 'active lecturer could not create a class';
  end if;

  select count(*) into v_count from public.profiles;
  if v_count <> 1 then
    raise exception 'lecturer should see only their own profile, saw %', v_count;
  end if;

  select count(*) into v_count from public.user_roles;
  if v_count <> 1 then
    raise exception 'lecturer should see only their own role, saw %', v_count;
  end if;

  select count(*) into v_count from public.audit_events;
  if v_count <> 0 then
    raise exception 'lecturer unexpectedly read % audit events', v_count;
  end if;

  begin
    perform public.review_lecturer(
      '10000000-0000-4000-8000-000000000002',
      false,
      'unauthorized self-review'
    );
    raise exception 'non-admin review_lecturer() unexpectedly succeeded';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.get_admin_access_summary();
    raise exception 'non-admin get_admin_access_summary() unexpectedly succeeded';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.bootstrap_first_admin(
      '10000000-0000-4000-8000-000000000002',
      'Unauthorized Admin'
    );
    raise exception 'authenticated bootstrap_first_admin() unexpectedly succeeded';
  exception
    when insufficient_privilege then null;
  end;
end
$verification$;

reset role;

insert into public.attendance (
  course_id,
  matric_no,
  student_name,
  reported_latitude,
  reported_longitude,
  reported_accuracy_m,
  calculated_distance_m
)
select
  c.course_id,
  'VER/001',
  'RLS Verification Student',
  8.484,
  -13.234,
  5,
  0
from public.classes c
where c.course_title = 'Approved Lecturer Class';

update public.profiles
set status = 'suspended'
where user_id = '10000000-0000-4000-8000-000000000002';

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);

do $verification$
declare
  v_count bigint;
begin
  begin
    perform public.create_class_session(
      'Suspended Lecturer Class',
      'SUS101',
      'Verification Hall',
      8.484,
      -13.234,
      now(),
      now() + interval '1 hour',
      '',
      50
    );
    raise exception 'suspended lecturer unexpectedly created a class';
  exception
    when insufficient_privilege then null;
  end;

  select count(*) into v_count from public.classes;
  if v_count <> 0 then
    raise exception 'suspended lecturer unexpectedly read % class rows', v_count;
  end if;

  select count(*) into v_count from public.attendance;
  if v_count <> 0 then
    raise exception 'suspended lecturer unexpectedly read % attendance rows', v_count;
  end if;

  update public.classes
  set is_active = false
  where course_title = 'Approved Lecturer Class';
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'suspended lecturer unexpectedly updated % class rows', v_count;
  end if;
end
$verification$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);

do $verification$
declare
  v_count bigint;
begin
  select count(*) into v_count from public.student_roster;
  if v_count <> 1 then
    raise exception 'student should see only their linked roster row, saw %', v_count;
  end if;

  select count(*) into v_count from public.profiles;
  if v_count <> 1 then
    raise exception 'student should see only their own profile, saw %', v_count;
  end if;
end
$verification$;

reset role;
set local role anon;

do $verification$
begin
  begin
    perform public.get_my_access();
    raise exception 'anonymous get_my_access() unexpectedly succeeded';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.get_admin_access_summary();
    raise exception 'anonymous get_admin_access_summary() unexpectedly succeeded';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.review_lecturer(
      '10000000-0000-4000-8000-000000000002',
      true,
      'anonymous review'
    );
    raise exception 'anonymous review_lecturer() unexpectedly succeeded';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.add_student_roster_entry(
      'ANON/001',
      'Anonymous Student',
      'anonymous@example.invalid',
      null
    );
    raise exception 'anonymous add_student_roster_entry() unexpectedly succeeded';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.activate_student_account('STU/001');
    raise exception 'anonymous activate_student_account() unexpectedly succeeded';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.create_class_session(
      'Anonymous Class',
      'ANO101',
      'Verification Hall',
      8.484,
      -13.234,
      now(),
      now() + interval '1 hour',
      '',
      50
    );
    raise exception 'anonymous create_class_session() unexpectedly succeeded';
  exception
    when insufficient_privilege then null;
  end;

  begin
    perform public.bootstrap_first_admin(
      '10000000-0000-4000-8000-000000000002',
      'Anonymous Admin'
    );
    raise exception 'anonymous bootstrap_first_admin() unexpectedly succeeded';
  exception
    when insufficient_privilege then null;
  end;
end
$verification$;

reset role;
rollback;
