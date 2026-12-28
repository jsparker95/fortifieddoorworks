create table public.pickup_scans (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  phase_id uuid not null,
  opening_id uuid not null,
  work_kind text not null check (work_kind in ('frame','door','hardware')),
  worker_email text not null,
  recorded_at timestamptz not null default statement_timestamp()
);
alter table public.pickup_scans enable row level security;
revoke all on public.pickup_scans from public, anon, authenticated;
grant select on public.pickup_scans to authenticated;
create policy "Read own pickup scans or manage team" on public.pickup_scans for select to authenticated using (exists (
  select 1 from public.workspace_members m
  where m.email = lower((select auth.jwt())->>'email') and m.active
    and (m.email = worker_email or m.role in ('manager','global_admin'))
));

create function access_private.record_field_pickup(
  p_project_id uuid, p_phase_id uuid, p_opening_id uuid, p_kind text, p_timezone text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor_email text;
  project_data jsonb;
  phase_index integer;
  opening jsonb;
  stage text;
  existing_date text;
  pickup_date date := (statement_timestamp() at time zone p_timezone)::date;
begin
  select m.email into actor_email from auth.users u
    join public.workspace_members m on m.email = lower(u.email)
    where u.id = auth.uid() and m.active
      and coalesce((auth.jwt()->>'is_anonymous')::boolean,false) = false;
  if actor_email is null then raise exception 'Workspace membership is required.' using errcode='42501'; end if;

  stage := case p_kind when 'frame' then 'Frames picked up'
    when 'door' then 'Doors picked up' when 'hardware' then 'Hardware picked up' end;
  if stage is null then raise exception 'Choose a frame, door or hardware label.'; end if;

  select p.data into project_data from public.projects p where p.id=p_project_id and p.status<>'Archived' for update;
  if project_data is null or project_data->>'fulfillmentMode' is distinct from 'Will Call' then
    raise exception 'This project is unavailable or is not set to Will Call.';
  end if;

  select (ph.ordinality-1)::integer, o.value into phase_index, opening
  from jsonb_array_elements(project_data->'phases') with ordinality ph(value, ordinality)
  cross join lateral jsonb_array_elements(ph.value->'data'->'openings') o(value)
  where ph.value->>'id'=p_phase_id::text and o.value->>'id'=p_opening_id::text
    and o.value->'deleted' is distinct from 'true'::jsonb
    and coalesce(o.value->>'reviewState','')<>'ai-draft' and btrim(coalesce(o.value->>'name',''))<>'';
  if phase_index is null then raise exception 'This opening moved or is unavailable. Scan the label again.'; end if;
  if (p_kind='frame' and btrim(coalesce(opening->>'wall','')) ~* '^(n/?a|none|no frame)$')
    or (p_kind='door' and (btrim(coalesce(opening->>'doorType','')) ~* '^(n/?a|none|no door)?$' or opening->>'leafCount' = '0'))
    or (p_kind='hardware' and btrim(coalesce(opening->>'group','')) ~* '^(n/?a|none|no hardware)?$') then
    raise exception 'This opening has no applicable item of that kind.';
  end if;

  existing_date := project_data #>> array['phases',phase_index::text,'data','milestones',p_opening_id::text,stage];
  if coalesce(existing_date,'')<>'' then
    return jsonb_build_object('date',existing_date,'alreadyRecorded',true);
  end if;
  insert into public.pickup_scans(project_id,phase_id,opening_id,work_kind,worker_email)
    values(p_project_id,p_phase_id,p_opening_id,p_kind,actor_email);
  update public.projects set data=public.field_milestone_data(project_data,phase_index,p_opening_id,stage,pickup_date)
    where id=p_project_id;
  return jsonb_build_object('date',pickup_date,'alreadyRecorded',false);
end;
$$;

create function public.record_field_pickup(p_project_id uuid,p_phase_id uuid,p_opening_id uuid,p_kind text,p_timezone text)
returns jsonb language sql security invoker set search_path = '' as $$
  select access_private.record_field_pickup(p_project_id,p_phase_id,p_opening_id,p_kind,p_timezone);
$$;
revoke all on function access_private.record_field_pickup(uuid,uuid,uuid,text,text),
  public.record_field_pickup(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function access_private.record_field_pickup(uuid,uuid,uuid,text,text),
  public.record_field_pickup(uuid,uuid,uuid,text,text) to authenticated;
