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
  v_note text;
  v_status public.account_status := case
    when p_approved then 'active'::public.account_status
    else 'rejected'::public.account_status
  end;
begin
  if not private.has_active_role('admin'::public.app_role) then
    raise exception 'active administrator access required' using errcode = '42501';
  end if;

  v_note := trim(coalesce(p_note, ''));
  if char_length(v_note) > 500 then
    raise exception 'lecturer review note is too long' using errcode = '22023';
  end if;

  update public.profiles p
  set status = v_status,
      updated_at = now()
  from public.user_roles r
  where p.user_id = p_lecturer_id
    and r.user_id = p.user_id
    and r.role = 'lecturer'::public.app_role
    and p.status = 'pending'::public.account_status;

  if not found then
    raise exception 'lecturer review state conflict' using errcode = '22023';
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
      'note', v_note,
      'status', v_status
    )
  );

  return v_status;
end;
$$;

revoke all on function public.review_lecturer(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.review_lecturer(uuid, boolean, text) to authenticated;
