create table public.extraction_prompts (
  task text primary key check (task in ('walls','doorTypes','hardware','frames','doors')),
  instructions text not null check (length(trim(instructions)) between 1 and 6000),
  version integer not null default 1 check (version > 0)
);

insert into public.extraction_prompts(task, instructions) values
  ('walls', 'Look for wall types, partition types, and assembly details. Preserve the printed partition code. Keep finished wall thickness separate from ordered frame or jamb depth.'),
  ('doorTypes', 'Preserve the architect''s door type codes. HM means hollow metal, GL means glass, HM with GL is a hollow-metal leaf with a window, and AL means aluminum. Aluminum storefront assemblies are outside the usual scope. Preserve the source description and flag uncertain scope for review.'),
  ('hardware', 'Read hardware sets as reusable groups. Do not invent a group or quantity for an opening without a hardware schedule. Preserve model numbers, finishes, and any by-others notes.'),
  ('frames', 'Read the opening mark, opening dimensions, wall reference and frame type from printed evidence. Preserve cased openings and window frames as frame-only when explicitly identified. Flag uncertain wall associations.'),
  ('doors', 'Identify the door type and hardware set from the schedule. Distinguish paired leaves and leaf dimensions from overall opening dimensions. Do not assume architect-specific codes have the same meaning across projects.');


alter table public.document_extraction_jobs
  add column prompt_snapshot jsonb not null default '{}'::jsonb
  check (jsonb_typeof(prompt_snapshot) = 'object');
alter table public.extraction_prompts enable row level security;
revoke all on public.extraction_prompts from public, anon, authenticated;
grant select, update (instructions) on public.extraction_prompts to authenticated;
grant select on public.extraction_prompts to service_role;
create policy "Members read extraction prompts" on public.extraction_prompts for select to authenticated
  using (exists (select 1 from public.workspace_members));
create policy "Managers edit extraction prompts" on public.extraction_prompts for update to authenticated
  using (exists (select 1 from public.workspace_members where active and role in ('manager','global_admin')
    and email=lower((select auth.jwt())->>'email')));

create function public.version_extraction_prompt() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.instructions := btrim(new.instructions);
  new.version := old.version + (new.instructions is distinct from old.instructions)::integer;
  return new;
end;
$$;
revoke all on function public.version_extraction_prompt() from public, anon, authenticated;
create trigger version_extraction_prompt before update on public.extraction_prompts
  for each row execute function public.version_extraction_prompt();
