import test from 'node:test';import assert from 'node:assert/strict';import {keepExtractionNote} from '../lib/drawing-takeoff/extraction-notes';
test('retiring automatic handing never hides unreadable or unprocessed source coverage',()=>{
 for(const note of ['Dense path geometry exceeds the safe point budget. Door handing requires manual review; schedules continue.','PDF page 9: 2 drawing regions exceeded the geometry budget. Coverage is incomplete and handing is withheld.','Unsupported image codec; handing could not be read.','Handing failed on a page that could not be rendered.','No wall assignments were found.'])assert.equal(keepExtractionNote(note),true,note);
 for(const note of ['18 scheduled openings do not yet have a supported swing hand.','Vision-only handing proposals require manual verification.','2 doorway hands were corrected because the reference side did not support the model.'])assert.equal(keepExtractionNote(note),false,note);
});
