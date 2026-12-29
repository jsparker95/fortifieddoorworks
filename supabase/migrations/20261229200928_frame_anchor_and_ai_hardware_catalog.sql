alter table public.catalogs
  add column is_standard boolean not null default false check (not is_standard or category = 'Anchors'),
  add column ai_generated boolean not null default false check (not ai_generated or category = 'Hardware components');

grant select, insert on public.catalogs to service_role;

create unique index catalogs_one_standard_anchor on public.catalogs (is_standard) where is_standard;

update public.catalogs set is_standard = true where category = 'Anchors' and value = 'STD';

create function public.set_standard_anchor(anchor_id uuid, enabled boolean)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(72940, 2);
  if not exists (select 1 from public.catalogs where id = anchor_id and category = 'Anchors') then
    raise exception 'Anchor not found.';
  end if;
  if enabled then
    update public.catalogs set is_standard = false where is_standard and id <> anchor_id;
  end if;
  update public.catalogs set is_standard = enabled where id = anchor_id and category = 'Anchors';
end;
$$;
revoke all on function public.set_standard_anchor(uuid, boolean) from public, anon;
grant execute on function public.set_standard_anchor(uuid, boolean) to authenticated;

insert into public.catalogs (category, value, description)
values ('Hardware brands', 'Unknown', 'Manufacturer was not identified in the hardware schedule.')
on conflict (category, value) do nothing;

update public.extraction_prompts
set instructions = replace(instructions, E'\n\nFrame anchor rules: Use the linked Wall Type to identify the substrate and ordered jamb depth. STD uses a STD anchor sized to that jamb depth. PD uses SLV in concrete and LAG in stud walls. CPD gets caps. Use 6 anchors for 6/8 or 7/0 frames and 8 anchors for 8/0 frames. Flag unclear wall construction, missing STD jamb depth, other heights, and cap quantities for review. BLT and SLF are catalog options and require explicit evidence.', '')
  || E'\n\nUse the names and descriptions of workspace choices and the plan evidence to populate frame columns. Preserve printed opening identifiers and dimensions. Use a matching catalog brand when the plans or workspace rules support it. Match wall tags to the actual opening, including across aligned views. Leave Mounting Method blank. Use the checked Standard anchor and count 6 at or below 7 feet or 8 above 7 feet. Prefer the opening fire rating, then the rating of its door type. Follow the printed hardware group assignment.'
where task = 'frames';
