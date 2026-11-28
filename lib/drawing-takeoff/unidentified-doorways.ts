import type {VectorDoor} from './vector-geometry';
export type UnidentifiedDoorway={page:number;boundingBox:{x:number;y:number;width:number;height:number};paired:boolean;ambiguous?:boolean;evidence:string};

/** Retain visible swing geometry even when identity matching fails. These are
 * review locations, never a verified physical opening count or schedule match. */
export function unidentifiedDoorways(doors:VectorDoor[],represented:ReadonlySet<VectorDoor>,page:number,width:number,height:number):UnidentifiedDoorway[]{
 if(!Number.isInteger(page)||page<1||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return [];
 return doors.filter(door=>!represented.has(door)).flatMap(door=>{
  const points=[door.hinge,door.jamb,door.leaf];
  const x=Math.max(0,Math.min(...points.map(p=>p.x))-1),y=Math.max(0,Math.min(...points.map(p=>p.y))-1);
  const right=Math.min(width,Math.max(...points.map(p=>p.x))+1),bottom=Math.min(height,Math.max(...points.map(p=>p.y))+1);
  if(![x,y,right,bottom].every(Number.isFinite)||right<=x||bottom<=y)return [];
  return [{page,boundingBox:{x:x/width,y:y/height,width:(right-x)/width,height:(bottom-y)/height},paired:door.paired,...(door.ambiguous?{ambiguous:true}:{}),
   evidence:`Visible swing arc and straight leaf on PDF page ${page}, near (${door.hinge.x.toFixed(1)}, ${door.hinge.y.toFixed(1)}) in displayed PDF points, have no attached extracted identifier or retained style tag. Review the source to establish whether this is an in-scope opening, an existing opening, a repeated view, or a non-door symbol.${door.ambiguous?' Both arc endpoints have radial lines, so this may be a closed-position line or a diagram; it is not a confirmed door detection.':''}${door.paired?' Paired leaves may belong to one opening.':''}`}];
 });
}

export function unidentifiedDoorwayCandidates(values:unknown[]){
 const unique=new Map<string,Record<string,unknown>>();
 for(const value of values){
  const row=value as UnidentifiedDoorway,b=row?.boundingBox;
  if(!Number.isInteger(row?.page)||row.page<1||!b||![b.x,b.y,b.width,b.height].every(Number.isFinite)||b.x<0||b.y<0||b.width<=0||b.height<=0||b.x+b.width>1||b.y+b.height>1||typeof row.evidence!=='string')continue;
  const key=`swing:${row.page}:${b.x.toFixed(5)}:${b.y.toFixed(5)}:${b.width.toFixed(5)}:${b.height.toFixed(5)}`;
  unique.set(key,{mark:`Unnumbered p${row.page} (${Math.round(b.x*100)}%, ${Math.round(b.y*100)}%)`,sourceUnidentifiedDoorway:true,sourceLocationKey:key,sourcePage:row.page,sourceLabelBounds:JSON.stringify([{page:row.page,...b,coordinateSystem:'normalized'}]),sourceLabelPages:String(row.page),sourceOverlapReviewRequired:true,sourcePossibleDuplicates:'[]',autoImportEligible:false,associationStatus:'unmatched',associationEvidence:row.evidence,evidence:row.evidence,handing:'',width:'',height:'',doorType:'',frameType:'',wallType:'',hardwareGroup:'',quantity:'1',confidence:.3});
 }
 return [...unique.values()];
}
