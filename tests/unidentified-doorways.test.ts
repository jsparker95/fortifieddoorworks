import test from 'node:test';import assert from 'node:assert/strict';
import {unidentifiedDoorways,unidentifiedDoorwayCandidates} from '../lib/drawing-takeoff/unidentified-doorways';
import {mapAnalysisToPhaseRows} from '../lib/drawing-takeoff/phase-import';
import {reviewedCandidateRows,reviewCandidateKey} from '../lib/drawing-takeoff/reviewed-candidates';
import {useSingleNativePlanTask} from '../lib/drawing-takeoff/plan-task-policy';
import {completenessReview} from '../lib/drawing-takeoff/completeness-review';
const door={hinge:{x:50,y:50},jamb:{x:70,y:50},leaf:{x:50,y:70},radius:20,paired:false};
test('unmatched visible geometry is retained separately, without inventing IDs, catalog matches or counts',()=>{
 const labelled={...door,hinge:{x:100,y:100}},items=unidentifiedDoorways([door,labelled],new Set([labelled]),7,200,200);
 assert.equal(items.length,1);assert.equal(items[0].page,7);assert.ok(items[0].boundingBox.width>0);assert.match(items[0].evidence,/no attached extracted identifier/);
 const rows=unidentifiedDoorwayCandidates([...items,...items]);assert.equal(rows.length,1);assert.equal(rows[0].autoImportEligible,false);assert.equal(rows[0].doorType,'');assert.equal(rows[0].handing,'');
 assert.equal(mapAnalysisToPhaseRows('doc',{openings:rows}).openings?.length||0,0);
 assert.equal(useSingleNativePlanTask({supported:false,observations:[],unidentifiedDoorways:items},[]),true);
 assert.equal(unidentifiedDoorwayCandidates([{...items[0],boundingBox:{x:-1,y:0,width:.1,height:.1}}]).length,0);
});
test('explicit review requires identifier and repeated-view decision; source location remains stable when named',()=>{
 const row=unidentifiedDoorwayCandidates(unidentifiedDoorways([door],new Set(),7,200,200))[0];
 const selected=(r:Record<string,unknown>)=>[{kind:'openings' as const,row:r,index:0}];
 assert.throws(()=>reviewedCandidateRows('doc',selected(row)),/opening name or number/);
 assert.throws(()=>reviewedCandidateRows('doc',selected({...row,mark:'M1'})),/possible repeated view/);
 const named={...row,mark:'M1',sourceDuplicateDecision:'primary-view'};
 const saved=reviewedCandidateRows('doc',selected(named)).openings![0];
 assert.equal(saved.name,'M1');assert.equal(saved.reviewState,'human-reviewed');assert.equal(saved.sourceUnidentifiedDoorway,true);assert.equal(saved.handing,undefined);
 assert.equal(reviewCandidateKey('doc','openings',row,0),saved.sourceCandidateKey);
});
test('completeness checks distinguish processing from missing fields and unresolved building-scoped sets',()=>{
 const summary=completenessReview({openings:[{sourcePage:2,width:'3/0',height:'7/0',wallType:'',hardwareGroup:'East / 01'},{sourcePage:3,width:'',height:'7/0',wallType:'W1',hardwareGroup:'West / 01'}],hardwareGroups:[{sourcePage:4,group:'East / 1',quantity:1},{sourcePage:4,group:'East / 2',quantity:0,quantityKnown:false,sourceRequirement:true}],annotationOpeningCandidates:[{sourceUnidentifiedDoorway:true}]});
 const issue=(key:string)=>summary.issues.find(r=>r.key===key)!;
 assert.equal(issue('opening-wall').count,1);assert.equal(issue('opening-dimensions').count,1);assert.deepEqual(issue('opening-hardware-unresolved').pages,[3]);assert.equal(issue('hardware-quantity').count,1);assert.equal(issue('hardware-requirement').count,1);assert.equal(summary.unidentifiedSwingLocations,1);
 assert.equal(completenessReview({openings:[],hardwareGroups:[]}).issues.length,0);
});

test('held printed/style and unidentified locations never become printed target identifiers on reanalysis',async()=>{
 const {currentPlanMarks}=await import('../lib/drawing-takeoff/plan-task-policy');
 const before=currentPlanMarks(['101'],{openings:[{mark:'101'}],annotationOpeningCandidates:[{mark:'G101',sourceAnnotation:true}]});
 const after=currentPlanMarks(['101'],{openings:[{mark:'101'}],annotationOpeningCandidates:[{mark:'G101',sourceAnnotation:true},{mark:'Unnumbered p10 (19%, 50%)',sourceUnidentifiedDoorway:true},{mark:'Unnumbered p39 (15)',sourcePrintedTag:true}]});
 assert.deepEqual(after,before);assert.deepEqual(after,['101','G101']);
});
