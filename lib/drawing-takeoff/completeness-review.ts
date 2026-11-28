import {hardwareSetKey} from './references';
type SourceRow=Record<string,unknown>;
export type CompletenessIssue={key:string;label:string;count:number;pages:number[]};
const rows=(value:unknown):SourceRow[]=>Array.isArray(value)?value.filter(row=>row&&typeof row==='object'):[];
const text=(value:unknown)=>typeof value==='string'?value.trim():'';
/** Known gaps are distinct from successful processing. This is not a guarantee
 * of full source coverage, nor permission to invent missing schedule facts. */
export function completenessReview(analysis:{openings?:unknown;hardwareGroups?:unknown;annotationOpeningCandidates?:unknown;progress?:unknown}){
 const openings=rows(analysis.openings),hardware=rows(analysis.hardwareGroups),issues:CompletenessIssue[]=[];
 const add=(key:string,label:string,items:SourceRow[])=>{if(items.length)issues.push({key,label,count:items.length,pages:[...new Set(items.map(row=>Number(row.sourcePage)).filter(p=>Number.isInteger(p)&&p>0))].sort((a,b)=>a-b)});};
 add('opening-dimensions','Openings missing width or height',openings.filter(row=>!text(row.width)||!text(row.height)));
 add('opening-wall','Openings without a confirmed wall assignment',openings.filter(row=>!text(row.wallType)));
 add('opening-hardware-blank','Openings without a hardware set assignment',openings.filter(row=>!hardwareSetKey(text(row.hardwareGroup))));
 const sets=new Set(hardware.map(row=>hardwareSetKey(text(row.group))).filter(Boolean));
 add('opening-hardware-unresolved','Opening hardware sets without extracted components',openings.filter(row=>hardwareSetKey(text(row.hardwareGroup))&&!sets.has(hardwareSetKey(text(row.hardwareGroup)))));
 add('hardware-quantity','Hardware lines without a confirmed positive quantity',hardware.filter(row=>row.quantityKnown===false||typeof row.quantity!=='number'||!Number.isFinite(row.quantity)||row.quantity<=0));
 add('hardware-requirement','Hardware requirements that still need product selection',hardware.filter(row=>row.sourceRequirement===true));
 return {version:1,issues,openingRows:openings.length,reviewLocations:rows(analysis.annotationOpeningCandidates).length,unidentifiedSwingLocations:rows(analysis.annotationOpeningCandidates).filter(row=>row.sourceUnidentifiedDoorway===true).length,scope:'Checks cover extracted data only. Blank fields may be not applicable; verify the source. Processing completion does not establish a complete takeoff.'};
}
