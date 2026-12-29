alter table public.catalogs
  add column accessory text not null default '',
  add column type text not null default '',
  add column prep text not null default '',
  add constraint catalogs_id_category_key unique (id, category);

-- Unique green section headings from the Standard Hardware Groups workbook.
insert into public.catalogs (category, value)
select 'Standard Hardware Group Categories', title
from unnest(array[
  'Lever Only', 'Closers and Levers', 'Exterior', 'Fire Wall',
  'Double Doors Interior (HM)', 'Double Doors Interior (WD)',
  'Double Doors Exterior', 'Electric Strike (Lever)', 'Deadbolt (Lever)', 'Indicator Deadbolt',
  'Panic Passage', 'Panic Entry', 'Double Doors Interior', 'Electric Strike',
  'Vertical Rod Interior', 'Vertical Rod Exterior', 'Vertical Rod Fire'
]) as headings(title)
on conflict (category, value) do nothing;

create table public.standard_hardware_groups (
  id uuid primary key,
  name text not null check (length(btrim(name)) between 1 and 160),
  category_id uuid not null,
  catalog_category text generated always as ('Standard Hardware Group Categories'::text) stored,
  foreign key (category_id, catalog_category) references public.catalogs (id, category),
  unique (category_id, name)
);

create table public.standard_hardware_group_components (
  group_id uuid not null references public.standard_hardware_groups (id) on delete cascade,
  component_id uuid not null,
  catalog_category text generated always as ('Hardware components'::text) stored,
  quantity integer not null check (quantity > 0),
  primary key (group_id, component_id),
  foreign key (component_id, catalog_category) references public.catalogs (id, category)
);

create index standard_hardware_group_components_component_idx
  on public.standard_hardware_group_components (component_id);

alter table public.standard_hardware_groups enable row level security;
alter table public.standard_hardware_group_components enable row level security;
revoke all on public.standard_hardware_groups, public.standard_hardware_group_components
  from public, anon, authenticated;
grant select, insert, update on public.standard_hardware_groups to authenticated;
grant select, insert, delete on public.standard_hardware_group_components to authenticated;

create policy "Members read standard hardware groups" on public.standard_hardware_groups
  for select to authenticated using (exists (select 1 from public.workspace_members));

create policy "Members read standard hardware group components" on public.standard_hardware_group_components
  for select to authenticated using (exists (select 1 from public.workspace_members));

create policy "Managers write standard hardware groups" on public.standard_hardware_groups
  for all to authenticated using (exists (
    select 1 from public.workspace_members
    where active and role in ('global_admin', 'manager') and email = lower((select auth.jwt())->>'email')
  ));

create policy "Managers write standard hardware group components" on public.standard_hardware_group_components
  for all to authenticated using (exists (
    select 1 from public.workspace_members
    where active and role in ('global_admin', 'manager') and email = lower((select auth.jwt())->>'email')
  ));

-- Saving the group row first serializes concurrent edits to the same group.
create function public.save_standard_hardware_group(
  group_id uuid, group_name text, group_category_id uuid, group_components jsonb
) returns void language plpgsql set search_path = '' as $$
begin
  insert into public.standard_hardware_groups (id, name, category_id)
    values (group_id, btrim(group_name), group_category_id)
    on conflict (id) do update set name = excluded.name, category_id = excluded.category_id;

  delete from public.standard_hardware_group_components as line where line.group_id = $1;
  insert into public.standard_hardware_group_components (group_id, component_id, quantity)
    select $1, line.component_id, line.quantity
    from jsonb_to_recordset(group_components) as line(component_id uuid, quantity integer);
end;
$$;

revoke all on function public.save_standard_hardware_group(uuid, text, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.save_standard_hardware_group(uuid, text, uuid, jsonb)
  to authenticated;
