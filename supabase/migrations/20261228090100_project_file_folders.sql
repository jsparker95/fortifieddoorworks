alter table public.project_documents
  add column folder text check (
    folder in ('Plans and Specs', 'Quotes', 'POs and Order Forms', 'Photos', 'Project Compliance', 'Labels')
  ),
  add column archived_at timestamptz;

-- Extraction targets live on extraction jobs. Shared PDFs outlive any one phase.
update public.project_documents set phase_id = null
  where split_part(storage_path, '/', 2) = 'project' and phase_id is not null;

create function access_private.check_project_file_archive() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.archived_at is distinct from old.archived_at then
    perform access_private.require_global_admin();
  end if;
  return new;
end;
$$;
revoke all on function access_private.check_project_file_archive() from public, anon, authenticated;
create trigger check_project_file_archive before update of archived_at on public.project_documents
  for each row execute function access_private.check_project_file_archive();

-- The source PDF remains available to extraction evidence and existing references.
create function access_private.archive_project_file(p_project_id uuid, p_document_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform access_private.require_global_admin();
  if not exists (
    select 1 from public.project_documents
    where id = p_document_id and project_id = p_project_id and archived_at is null
    for update
  ) then
    raise exception 'This file is no longer available in the project library.';
  end if;
  if exists (
    select 1 from public.document_extraction_jobs where document_id = p_document_id
      and status in ('queued', 'indexing', 'locating', 'extracting')
  ) then
    raise exception 'Wait for the current extraction to finish before removing this file.';
  end if;
  update public.project_documents set archived_at = statement_timestamp()
    where project_id = p_project_id and id = p_document_id;
end;
$$;
create function public.archive_project_file(p_project_id uuid, p_document_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select access_private.archive_project_file(p_project_id, p_document_id);
$$;
revoke all on function access_private.archive_project_file(uuid,uuid), public.archive_project_file(uuid,uuid)
  from public,anon,authenticated;
grant execute on function access_private.archive_project_file(uuid,uuid), public.archive_project_file(uuid,uuid)
  to authenticated;

create or replace function public.validate_hardware_component_catalog() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare brand_category text; match_category text;
begin
 -- Older app clients replace paths without sending a new content hash.
 if TG_OP='UPDATE' and new.document_path is distinct from old.document_path
   and new.document_sha256 is not distinct from old.document_sha256 then
  new.document_sha256 := null;
 end if;
 brand_category := case new.category when 'Hardware components' then 'Hardware brands'
   when 'Door cutsheets' then 'Door brands' when 'Door materials' then 'Door brands' when 'Frame cutsheets' then 'Frame brands' end;
 if brand_category is not null then
  if new.brand_id is null then
   if new.category = 'Door materials' then null;
   elsif TG_OP='INSERT' then raise exception 'Choose a brand from % in Settings.',brand_category;
   elsif old.category<>new.category or old.brand_id is not null then raise exception 'Choose a brand from % in Settings.',brand_category; end if;
  elsif not exists(select 1 from public.catalogs where id=new.brand_id and category=brand_category) then
   raise exception 'Choose a brand from % in Settings.',brand_category;
  end if;
 elsif new.brand_id is not null then raise exception 'This category cannot have a brand.';
 end if;
 if TG_OP='UPDATE' and old.category<>new.category and exists(select 1 from public.catalogs where brand_id=old.id) then
  raise exception 'This brand is used by components or cutsheets. Reassign their brands first.';
 end if;
 if new.match_value is not null then
  match_category := case new.category when 'Door cutsheets' then 'Door materials' when 'Frame cutsheets' then 'Frame types' end;
  if match_category is null or not exists(select 1 from public.catalogs where category=match_category and value=new.match_value) then
   raise exception 'Choose an automatic match from the corresponding Settings list.';
  end if;
 end if;
 return new;
end;
$$;
revoke all on function public.validate_hardware_component_catalog() from public,anon,authenticated;
