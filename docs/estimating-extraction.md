# Estimating worksheets and extraction

The archived spreadsheet exports in the local discovery directory show this order: Walls, Door Sch, Hardware, Frames, Doors, Takeoff, and Build Sheet. The app uses Door types for Door Sch and Production for Build Sheet. The same formulas appeared in the sampled exports.

| Worksheet | Source or editable input | Calculated result |
| --- | --- | --- |
| Walls | Printed wall or partition mark, construction, finished thickness, reviewed jamb depth | Frame-depth lookup by wall mark |
| Door types | Printed architectural type, manufacturer, material, window, fire rating, special requirements | Product references used by each opening assigned to that type |
| Hardware | Group ID, brand, component, quantity per opening, alternate selection, frame/door modifications and prep | Selected product follows the alternate flag. Component count equals approved assignments multiplied by entered per-opening quantity |
| Frames | Opening mark, width, height, wall and frame types, handing, anchor, door type and hardware group | Wall lookup gives jamb depth. Assigned hardware lines provide modifications. Dimensions, jamb depth, handing and modifications build the frame part name |
| Doors | Reviewed opening-to-door type and hardware group assignment, with explicit opening overrides where applicable | Copies mark, width, height and handing. Joins the door type and hardware group to obtain material, glazing, fire rating, modifications and prep. Frame-only openings with no leaf stay out of door quantities |
| Takeoff | Reviewed records and the user’s export selection | Aggregate frame and door part names independently, then sum hardware counts by selected brand and component |

Start with the raw drawing evidence. Extract Walls, Door types, Hardware, then the opening schedule used by Frames and Doors. Publish these as drafts in the selected phase. Calculated fields update through the existing estimators once the referenced rows are reviewed. Drawing-only fields, ambiguous wall associations, missing hardware groups and handing remain review tasks. The PDF parser keeps reliable native values, while the AI Prompts section supplies configurable guidance to model-assisted tasks. The worker reads the current guidance before each model-assisted extraction section. Saved edits apply to sections that have yet to call the model, including sections processed after a resume.

Verify each rollout against the source drawings and the legacy worksheet. Include an opening with shared hardware, a pair, a cased opening or window frame, an explicit no-hardware case, a missing hardware schedule, and a plan with wall references on a separate sheet. Review mismatches in the referenced input rows and recheck the resulting takeoff before issuing it.
