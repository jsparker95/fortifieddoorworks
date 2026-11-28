/** A cached page-wide native result needs one task, including a manual-review outcome. */
export function useSingleNativePlanTask(vector:{supported:boolean;observations:unknown[];printedTagReviewEvidence?:unknown[];unidentifiedDoorways?:unknown[]},knownMarks:string[]){
  return vector.supported||knownMarks.length>0||!!vector.printedTagReviewEvidence?.length||!!vector.unidentifiedDoorways?.length;
}

/** Reapply improved page classification to cached tasks without repurchasing their results. */
export function taskMatchesFindings(task:{kind:string;input:{pages:number[];matrixArtifact?:string}},findings?:Array<{page:number;section:string}>){
 if(!findings?.length)return true;
 const wanted=task.kind==='doors'?'door':task.kind==='hardware'&&task.input.matrixArtifact?'door':task.kind;
 return task.input.pages.some(page=>findings.some(f=>f.page===page&&f.section.split(/\s*,\s*/).includes(wanted)));
}

/** Schedule OCR completes after initial planning; floor-plan work must use those saved marks. */
export function currentPlanMarks(stored:string[],analysis?:{openings?:Array<Record<string,unknown>>;openingCatalog?:Array<Record<string,unknown>>;annotationOpeningCandidates?:Array<Record<string,unknown>>}){
 const rows=[...(analysis?.openings||[]),...(analysis?.openingCatalog||[])];
 const excluded=new Set(rows.filter(r=>r.autoImportEligible===false||r.scheduleRole==='catalog').map(r=>String(r.mark||'').trim().toUpperCase()));
 const labels=(analysis?.annotationOpeningCandidates||[]).filter(r=>r.sourcePrintedTag!==true&&r.sourceUnidentifiedDoorway!==true).map(r=>String(r.mark||'').trim());
 const labelIds=new Set(labels.map(mark=>mark.toUpperCase()));
 return [...new Set([...stored,...(analysis?.openings||[]).filter(r=>r.autoImportEligible!==false&&r.scheduleRole!=='catalog').map(r=>String(r.mark||'')),...labels].map(mark=>mark.trim()).filter(mark=>mark&&(!excluded.has(mark.toUpperCase())||labelIds.has(mark.toUpperCase()))))].sort();
}
