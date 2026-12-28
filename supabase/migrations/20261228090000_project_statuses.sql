create table public.project_statuses (
  id text primary key default gen_random_uuid()::text,
  name text not null check (length(name) between 1 and 80 and name = btrim(name)),
  parent_id text references public.project_statuses(id),
  enabled boolean not null default true,
  unique (id, parent_id),
  check (id is distinct from parent_id)
);

create unique index project_status_unique_name
  on public.project_statuses (coalesce(parent_id, ''), lower(name));

insert into public.project_statuses (id, name) values
  ('Planning', 'Planning'), ('Estimating', 'Estimating'), ('Awarded', 'Awarded'),
  ('Submittal', 'Submittal'), ('Approved', 'Approved'), ('In production', 'In production'),
  ('Ready to ship', 'Ready to ship'), ('Complete', 'Complete'), ('On hold', 'On hold'),
  ('Archived', 'Archived');
insert into public.project_statuses (id, name, parent_id) values
  ('estimate-in-progress', 'In progress', 'Estimating'),
  ('estimate-sent', 'Sent', 'Estimating'), ('estimate-pending', 'Pending', 'Estimating'),
  ('estimate-not-awarded', 'Not awarded', 'Estimating');

alter table public.projects
  drop constraint projects_status_check,
  add column substatus_id text,
  add foreign key (status) references public.project_statuses(id),
  add foreign key (substatus_id, status) references public.project_statuses(id, parent_id);

alter table public.project_statuses enable row level security;
revoke all on public.project_statuses from public, anon, authenticated;
grant select, insert, update (name, enabled) on public.project_statuses to authenticated;

create policy "Workspace members read project statuses" on public.project_statuses
  for select to authenticated using (exists (select 1 from public.workspace_members));
create policy "Managers create project statuses" on public.project_statuses
  for insert to authenticated with check (exists (
    select 1 from public.workspace_members m
    where m.active and m.email = lower((select auth.jwt()) ->> 'email')
      and m.role in ('manager', 'global_admin')
  ));
create policy "Managers update project statuses" on public.project_statuses
  for update to authenticated using (exists (
    select 1 from public.workspace_members m
    where m.active and m.email = lower((select auth.jwt()) ->> 'email')
      and m.role in ('manager', 'global_admin')
  ));

create function public.validate_project_status_parent() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.parent_id is not null and not exists (
    select 1 from public.project_statuses where id = new.parent_id and parent_id is null
  ) then
    raise exception 'A substatus must belong to a top-level status.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger validate_project_status_parent before insert on public.project_statuses
  for each row execute function public.validate_project_status_parent();

create function access_private.validate_project_status_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.status is not distinct from old.status and new.substatus_id is not distinct from old.substatus_id then
      return new;
    end if;
  end if;
  perform 1 from public.project_statuses
    where id = new.status and parent_id is null and enabled for share;
  if not found then
    raise exception 'Choose an enabled project status.' using errcode = '23514';
  end if;
  if new.substatus_id is not null then
    perform 1 from public.project_statuses
      where id = new.substatus_id and parent_id = new.status and enabled for share;
    if not found then
      raise exception 'Choose an enabled substatus for the selected status.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger validate_project_status_assignment before insert or update of status, substatus_id on public.projects
  for each row execute function access_private.validate_project_status_assignment();
revoke all on function access_private.validate_project_status_assignment() from public, anon, authenticated;
