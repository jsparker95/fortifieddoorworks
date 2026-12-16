create table public.installation_scans (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  phase_id uuid not null,
  opening_id uuid not null,
  work_kind text not null check (work_kind in ('frame', 'door', 'hardware')),
  worker_email text not null default lower(auth.jwt() ->> 'email'),
  recorded_at timestamptz not null default statement_timestamp()
);
alter table public.installation_scans enable row level security;
revoke all on public.installation_scans from public, anon, authenticated;
grant select on public.installation_scans to authenticated;
create policy "Read own installation scans or manage team" on public.installation_scans
  for select to authenticated using (exists (
    select 1 from public.workspace_members m
    where m.email = lower((select auth.jwt()) ->> 'email') and m.active
      and (worker_email = m.email or m.role in ('manager','global_admin'))
  ));
-- Preserve the board's legacy mirror of the currently selected phase.
create function public.field_milestone_data(
  p_data jsonb, p_phase_index integer, p_opening_id uuid, p_stage text, p_date date
) returns jsonb language plpgsql immutable security invoker set search_path = '' as $$
declare
  phase_path text[] := array['phases', p_phase_index::text, 'data', 'milestones'];
  milestones jsonb := coalesce(p_data #> phase_path, '{}'::jsonb);
  opening_milestones jsonb := coalesce(milestones -> p_opening_id::text, '{}'::jsonb);
begin
  milestones := jsonb_set(milestones, array[p_opening_id::text],
    opening_milestones || jsonb_build_object(p_stage, p_date));
  p_data := jsonb_set(p_data, phase_path, milestones);
  if p_data ->> 'activePhaseId' = p_data #>> array['phases', p_phase_index::text, 'id'] then
    p_data := jsonb_set(p_data, array['milestones'], milestones);
  end if;
  return p_data;
end;
$$;

create function access_private.record_field_installation(
  p_project_id uuid, p_phase_id uuid, p_opening_id uuid, p_kind text, p_timezone text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor_email text;
  project_data jsonb;
  phase_index integer;
  stage text;
  installed_date date := (statement_timestamp() at time zone p_timezone)::date;
  existing_date text;
begin
  select m.email into actor_email from auth.users u
    join public.workspace_members m on m.email = lower(u.email)
    where u.id = auth.uid() and m.active
      and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false;
  if actor_email is null then raise exception 'Workspace membership is required.' using errcode = '42501'; end if;

  stage := case p_kind when 'frame' then 'Frames installed'
    when 'door' then 'Doors installed' when 'hardware' then 'Hardware installed' end;
  if stage is null then raise exception 'Choose a frame, door or hardware label.'; end if;

  select p.data into project_data from public.projects p
    where p.id = p_project_id and p.status <> 'Archived' for update;
  if project_data is null or project_data -> 'installing' is distinct from 'true'::jsonb then
    raise exception 'This project is unavailable or is not marked for installation.';
  end if;

  select (ph.ordinality - 1)::integer into phase_index
    from jsonb_array_elements(project_data -> 'phases') with ordinality ph(value, ordinality)
    cross join lateral jsonb_array_elements(ph.value -> 'data' -> 'openings') o(value)
    where ph.value ->> 'id' = p_phase_id::text and o.value ->> 'id' = p_opening_id::text
      and o.value -> 'deleted' is distinct from 'true'::jsonb
      and coalesce(o.value ->> 'reviewState', '') <> 'ai-draft'
      and btrim(coalesce(o.value ->> 'name', '')) <> '';
  if phase_index is null then raise exception 'This opening moved or is unavailable. Scan the label again.'; end if;

  existing_date := project_data #>> array['phases',phase_index::text,'data','milestones',p_opening_id::text,stage];
  if coalesce(existing_date, '') <> '' then
    return jsonb_build_object('date', existing_date, 'alreadyRecorded', true);
  end if;

  insert into public.installation_scans(project_id, phase_id, opening_id, work_kind, worker_email)
    values (p_project_id, p_phase_id, p_opening_id, p_kind, actor_email);
  update public.projects
    set data = public.field_milestone_data(project_data, phase_index, p_opening_id, stage, installed_date)
    where id = p_project_id;
  return jsonb_build_object('date', installed_date, 'alreadyRecorded', false);
end;
$$;

create function public.record_field_installation(
  p_project_id uuid, p_phase_id uuid, p_opening_id uuid, p_kind text, p_timezone text
) returns jsonb language sql security invoker set search_path = '' as $$
  select access_private.record_field_installation(p_project_id, p_phase_id, p_opening_id, p_kind, p_timezone);
$$;

create function public.finish_field_timer(p_session_id uuid, p_timezone text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  timer public.production_work_sessions%rowtype;
  project_data jsonb;
  phase_index integer;
  stage text;
  finished_at timestamptz := statement_timestamp();
  finished_date date := (finished_at at time zone p_timezone)::date;
begin
  select * into timer from public.production_work_sessions
    where id = p_session_id and worker_email = lower(auth.jwt() ->> 'email');
  if not found then raise exception 'This timer is unavailable.'; end if;
  if timer.status <> 'running' then
    return jsonb_build_object('endedAt', timer.ended_at, 'alreadyFinished', true);
  end if;

  stage := case timer.work_kind when 'frame' then 'Frames produced'
    when 'door' then 'Doors produced' when 'hardware' then 'Hardware packaged' end;
  if stage is not null then
    select p.data into project_data from public.projects p where p.id = timer.project_id for update;
    select (ph.ordinality - 1)::integer into phase_index
      from jsonb_array_elements(project_data -> 'phases') with ordinality ph(value, ordinality)
      cross join lateral jsonb_array_elements(ph.value -> 'data' -> 'openings') o(value)
      where o.value ->> 'id' = timer.opening_id::text
        and o.value -> 'deleted' is distinct from 'true'::jsonb
        and coalesce(o.value ->> 'reviewState', '') <> 'ai-draft'
      order by (ph.value ->> 'id' = timer.phase_id::text) desc
      limit 1;
  end if;

  if timer.work_kind = 'shift' and exists (
    select 1 from public.production_work_sessions
    where worker_email = timer.worker_email and work_kind <> 'shift' and status = 'running'
  ) then raise exception 'Finish the active task before ending your shift.'; end if;

  update public.production_work_sessions
    set ended_at = greatest(finished_at, timer.started_at),
      status = case when timer.work_kind = 'coded' then 'pending_approval' else 'completed' end
    where id = p_session_id and status = 'running'
    returning * into timer;
  if not found then return jsonb_build_object('alreadyFinished', true); end if;

  if phase_index is not null and coalesce(project_data #>> array[
     'phases',phase_index::text,'data','milestones',timer.opening_id::text,stage], '') = '' then
    update public.projects
      set data = public.field_milestone_data(project_data, phase_index, timer.opening_id, stage, finished_date)
      where id = timer.project_id;
  end if;
  return jsonb_build_object('endedAt', timer.ended_at, 'milestoneSaved', phase_index is not null);
end;
$$;

revoke execute on function public.field_milestone_data(jsonb, integer, uuid, text, date) from public, anon;
revoke execute on function access_private.record_field_installation(uuid, uuid, uuid, text, text) from public, anon;
grant execute on function access_private.record_field_installation(uuid, uuid, uuid, text, text) to authenticated;
revoke execute on function public.record_field_installation(uuid, uuid, uuid, text, text) from public, anon;
revoke execute on function public.finish_field_timer(uuid, text) from public, anon;
grant execute on function public.field_milestone_data(jsonb, integer, uuid, text, date) to authenticated;
grant execute on function public.record_field_installation(uuid, uuid, uuid, text, text) to authenticated;
grant execute on function public.finish_field_timer(uuid, text) to authenticated;
