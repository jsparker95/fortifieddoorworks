-- Standard Hardware Groups workbook export, covering both finishes across all three tabs.
-- Keep the catalog's existing brands, documents and prep settings where a matching part exists.
do $reconcile$
declare
  workbook_parts constant jsonb :=
    '[
      {"brand":"Arrow","component":"APL02 Privacy Occ Ind Lever, 26D"},
      {"brand":"Arrow","component":"APL02 Privacy Occ Ind Lever, BSP"},
      {"brand":"Arrow","component":"APL02 Privacy Occ Lever, 26D"},
      {"brand":"Arrow","component":"APL02 Privacy Occ Lever, BSP"},
      {"brand":"Arrow","component":"DCN516 Closer, 689"},
      {"brand":"Arrow","component":"DCN516 Closer, 693"},
      {"brand":"Arrow","component":"QL01 Passage Lever, 26D"},
      {"brand":"Arrow","component":"QL01 Passage Lever, BSP"},
      {"brand":"Arrow","component":"QL02 Privacy Lever, 26D"},
      {"brand":"Arrow","component":"QL02 Privacy Lever, BSP"},
      {"brand":"Arrow","component":"QL81 Entry Lever, 26D"},
      {"brand":"Arrow","component":"QL81 Entry Lever, BSP"},
      {"brand":"Arrow","component":"QL82 Storeroom Lever, 26D"},
      {"brand":"Arrow","component":"QL82 Storeroom Lever, BSP"},
      {"brand":"Arrow","component":"QL87 Classroom Lever, 26D"},
      {"brand":"Arrow","component":"QL87 Classroom Lever, BSP"},
      {"brand":"Don Jo","component":"1608 Silencer"},
      {"brand":"Falcon","component":"D271 Occ Ind Deadbolt, 626"},
      {"brand":"Falcon","component":"D271 Occ Ind Deadbolt, BSP"},
      {"brand":"GL","component":"D160 Single Deadbolt, 26D"},
      {"brand":"GL","component":"D160 Single Deadbolt, US19"},
      {"brand":"GL","component":"ED23T LEV Classroom Trim, 630"},
      {"brand":"GL","component":"ED23T LEV Entry Trim, 630"},
      {"brand":"GL","component":"ED23T LEV Entry Trim, BSP"},
      {"brand":"GL","component":"ED23T LEV Passage Trim, 630"},
      {"brand":"GL","component":"ED23T LEV Passage Trim, BSP"},
      {"brand":"GL","component":"ED90T ESC Entry Trim, 630"},
      {"brand":"GL","component":"ED90T ESC Entry Trim, BSP"},
      {"brand":"GL","component":"ED90T ESC Passage Trim, 630"},
      {"brand":"GL","component":"ED90T ESC Passage Trim, BSP"},
      {"brand":"GL","component":"ED90T-ESC Entry Trim, 630"},
      {"brand":"GMS","component":"118 Dummy Cylinder, 26D"},
      {"brand":"GMS","component":"118 Dummy Cylinder, BSP"},
      {"brand":"GMS","component":"M118 SC Mortise Cylinder, 26D"},
      {"brand":"GMS","component":"M118 SC Mortise Cylinder, BSP"},
      {"brand":"HES","component":"5200C Electric Strike, 630"},
      {"brand":"HES","component":"9800 Electric Strike, 630"},
      {"brand":"LCN","component":"4040XP RW/PA Closer, 622"},
      {"brand":"LCN","component":"4040XP RW/PA Closer, AL"},
      {"brand":"Marks","component":"M9900 Exit Device, 32D"},
      {"brand":"Marks","component":"M9900 Panic Device, 32D"},
      {"brand":"Marks","component":"M9900 Panic Device, US19"},
      {"brand":"Marks","component":"M9900 Strike Adapter"},
      {"brand":"Marks","component":"M9900 VR Panic Device, 32D"},
      {"brand":"Marks","component":"M9900 VR Panic Device, BSP"},
      {"brand":"Marks","component":"M9900F Fire Panic Device, 32D"},
      {"brand":"Marks","component":"M9900F Fire Panic Device, US19"},
      {"brand":"Marks","component":"M9900F VR Fire Panic Device, BSP"},
      {"brand":"McKinney","component":"MPB79 4.5x4.5 Hinge, 26D"},
      {"brand":"McKinney","component":"MPB79 4.5x4.5 Hinge, BSP"},
      {"brand":"McKinney","component":"MPB79 4.5x4.5 NRP Hinge, 26D"},
      {"brand":"McKinney","component":"MPB79 4.5x4.5 NRP Hinge, BSP"},
      {"brand":"McKinney","component":"TA2714 4.5x4.5 Hinge, 26D"},
      {"brand":"McKinney","component":"TA2714 4.5x4.5 Hinge, BSP"},
      {"brand":"Precision","component":"PHGRM0811 2x2x96 Mullion, 600"},
      {"brand":"Reese","component":"797B-17 Smoke Seal"},
      {"brand":"Reese","component":"797B-21 Smoke Seal"},
      {"brand":"Reese","component":"959C-36 Brush Sweep, AL"},
      {"brand":"Reese","component":"959C-36 Brush Sweep, BLK"},
      {"brand":"Reese","component":"959C-84 Stile Seal, AL"},
      {"brand":"Reese","component":"F323A-36 Neo Sweep, AL"},
      {"brand":"Reese","component":"F323BA-36 Neo Sweep, BLK"},
      {"brand":"Reese","component":"F807A-3070 Weather Set, AL"},
      {"brand":"Reese","component":"F807A-6070 Weather Set, AL"},
      {"brand":"Reese","component":"F807A-84 Stile Seal, AL"},
      {"brand":"Reese","component":"F807BA-3070 Weather Set, BLK"},
      {"brand":"Reese","component":"F807BA-6070 Weather Set, BLK"},
      {"brand":"Reese","component":"FM35A-84 Seal"},
      {"brand":"Reese","component":"FS205A-36 Threshold, AL"},
      {"brand":"Reese","component":"FS205A-72 Threshold, AL"},
      {"brand":"Reese","component":"FS205BA-36 Threshold, BLK"},
      {"brand":"Reese","component":"FS205BA-72 Threshold, BLK"},
      {"brand":"Reese","component":"FS405A-36 Threshold, AL"},
      {"brand":"Reese","component":"FS405A-72 Threshold, AL"},
      {"brand":"Reese","component":"FS405BA-36 Threshold, BLK"},
      {"brand":"Rockwood","component":"105x70C 4x16 Pull Plate, 32D"},
      {"brand":"Rockwood","component":"105x70C 4x16 Pull Plate, BSP"},
      {"brand":"Rockwood","component":"409 Wall Stop, 32D"},
      {"brand":"Rockwood","component":"409 Wall Stop, BSP"},
      {"brand":"Rockwood","component":"483 GN Stop, 26D"},
      {"brand":"Rockwood","component":"483 GN Stop, BSP"},
      {"brand":"Rockwood","component":"555 Flush Bolt Set, 26D"},
      {"brand":"Rockwood","component":"555 Flush Bolt Set, BSP"},
      {"brand":"Rockwood","component":"557 Flush Bolt, 26D"},
      {"brand":"Rockwood","component":"70C 4x16 Push Plate, 32D"},
      {"brand":"Rockwood","component":"70C 4x16 Push Plate, BSP"},
      {"brand":"Schlage","component":"ND01 RHO Passage Lever, 622"},
      {"brand":"Schlage","component":"ND01 RHO Passage, 626"},
      {"brand":"Schlage","component":"ND40 RHO OCC Privacy, 622"},
      {"brand":"Schlage","component":"ND40 RHO OCC Privacy, 626"},
      {"brand":"Schlage","component":"ND40 RHO Privacy, 622"},
      {"brand":"Schlage","component":"ND40 RHO Privacy, 626"},
      {"brand":"Schlage","component":"ND50PD RHO Office, 622"},
      {"brand":"Schlage","component":"ND50PD RHO Office, 626"},
      {"brand":"Schlage","component":"ND53PD RHO Entry, 622"},
      {"brand":"Schlage","component":"ND53PD RHO Entry, 626"},
      {"brand":"Schlage","component":"ND70PD RHO Classroom, 622"},
      {"brand":"Schlage","component":"ND70PD RHO Classroom, 626"},
      {"brand":"Schlage","component":"ND80PD RHO Storeroom, 622"},
      {"brand":"Schlage","component":"ND80PD RHO Storeroom, 626"}
    ]'::jsonb;
  old_privacy constant jsonb := '[{"qty":3,"brand":"McKinney","component":"MPB79 4.5x4.5 Hinge, 26D"},{"qty":1,"brand":"Arrow","doorMod":"C","component":"QL87 Classroom Lever, 26D"},{"qty":1,"brand":"Rockwood","component":"409 Wall Stop, 32D"},{"qty":3,"brand":"Don Jo","component":"1608 Silencer"}]'::jsonb;
  corrected_privacy constant jsonb := '[{"brand":"McKinney","component":"MPB79 4.5x4.5 Hinge, 26D","qty":3},{"brand":"Arrow","component":"QL02 Privacy Lever, 26D","qty":1,"doorMod":"C"},{"brand":"Rockwood","component":"409 Wall Stop, 32D","qty":1},{"brand":"Don Jo","component":"1608 Silencer","qty":3}]'::jsonb;
begin
  insert into public.catalogs (category, value)
  select distinct 'Hardware brands', part.brand
  from jsonb_to_recordset(workbook_parts) as part(brand text, component text)
  where not exists (
    select 1 from public.catalogs brand
    where brand.category = 'Hardware brands' and lower(btrim(brand.value)) = lower(part.brand)
  )
  on conflict (category, value) do nothing;

  -- Workbook descriptions include finish and configuration; keep them as catalog part numbers.
  insert into public.catalogs (category, value, brand_id)
  select 'Hardware components', part.component, brand.id
  from jsonb_to_recordset(workbook_parts) as part(brand text, component text)
  cross join lateral (
    select id from public.catalogs
    where category = 'Hardware brands' and lower(btrim(value)) = lower(part.brand)
    order by (value = part.brand) desc, value, id limit 1
  ) brand
  where not exists (
    select 1 from public.catalogs item
    where item.category = 'Hardware components'
      and lower(regexp_replace(btrim(item.value), '[[:space:]]+', ' ', 'g')) =
          lower(regexp_replace(btrim(part.component), '[[:space:]]+', ' ', 'g'))
  )
  on conflict (category, value) do nothing;

  -- The existing satin chrome privacy lever is a legacy catalog entry without a brand.
  update public.catalogs item
  set brand_id = brand.id
  from public.catalogs brand
  where item.category = 'Hardware components'
    and item.value = 'QL02 Privacy Lever, 26D'
    and item.brand_id is null
    and brand.category = 'Hardware brands' and brand.value = 'Arrow';

  if exists (
    select 1 from jsonb_to_recordset(workbook_parts) as part(brand text, component text)
    where not exists (
      select 1 from public.catalogs item
      join public.catalogs brand on brand.id = item.brand_id
      where item.category = 'Hardware components' and brand.category = 'Hardware brands'
        and lower(btrim(brand.value)) = lower(part.brand)
        and lower(regexp_replace(btrim(item.value), '[[:space:]]+', ' ', 'g')) =
            lower(regexp_replace(btrim(part.component), '[[:space:]]+', ' ', 'g'))
    )
  ) then
    raise exception 'A Standard Hardware Groups component is missing or its catalog brand differs from the workbook.';
  end if;

  update public.hardware_group_templates
  set components = corrected_privacy
  where family = 'STD Levers'
    and name = 'Lever Only · Privacy'
    and finish = '26D/32D/626/630/689 Satin Chrome'
    and source_url = 'https://docs.google.com/spreadsheets/d/1d_7_ekJtPCIf-qnwP3PvDDXcUU481UufJsVqOdZjXyQ/edit#gid=0&range=A23'
    and components = old_privacy;

  if not exists (
    select 1 from public.hardware_group_templates
    where family = 'STD Levers'
      and name = 'Lever Only · Privacy'
      and finish = '26D/32D/626/630/689 Satin Chrome'
      and source_url = 'https://docs.google.com/spreadsheets/d/1d_7_ekJtPCIf-qnwP3PvDDXcUU481UufJsVqOdZjXyQ/edit#gid=0&range=A23'
      and components = corrected_privacy
  ) then
    raise exception 'The imported satin chrome Privacy group differs from the expected template.';
  end if;
end;
$reconcile$;
