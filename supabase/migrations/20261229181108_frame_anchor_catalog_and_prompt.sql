insert into public.catalogs (category, value, description)
values
  ('Anchors', 'STD', 'Sized to the ordered jamb depth on the linked wall type.'),
  ('Anchors', 'SLV', 'PD frames in concrete walls.'),
  ('Anchors', 'LAG', 'PD frames in stud walls.'),
  ('Anchors', 'BLT', ''),
  ('Anchors', 'SLF', ''),
  ('Anchors', 'Caps', 'CPD frames.'),
  ('Frame types', 'STD', ''),
  ('Frame types', 'PD', ''),
  ('Frame types', 'CPD', '')
on conflict (category, value) do nothing;

update public.extraction_prompts
set instructions = instructions || E'\n\n' ||
  $rules$Frame anchor rules: Use the linked Wall Type to identify the substrate and ordered jamb depth. STD uses a STD anchor sized to that jamb depth. PD uses SLV in concrete and LAG in stud walls. CPD gets caps. Use 6 anchors for 6/8 or 7/0 frames and 8 anchors for 8/0 frames. Flag unclear wall construction, missing STD jamb depth, other heights, and cap quantities for review. BLT and SLF are catalog options and require explicit evidence.$rules$
where task = 'frames' and position('Frame anchor rules:' in instructions) = 0;
