import test from 'node:test';import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';import {createRequire} from 'node:module';import path from 'node:path';import vm from 'node:vm';import ts from 'typescript';
import {VECTOR_VERSION} from '../lib/drawing-takeoff/vector-pdf';
import {unidentifiedDoorways} from '../lib/drawing-takeoff/unidentified-doorways';
const appRequire=createRequire(import.meta.url);
async function moduleWithStore(file:string,store:Record<string,unknown>){
 const code=ts.transpileModule(await readFile(`lib/drawing-takeoff/${file}.ts`,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,exports:Record<string,any>={};
 vm.runInNewContext(code,{exports,console,TextDecoder,Date,require:(name:string)=>name==='./job-store'?store:appRequire(name.startsWith('.')?path.resolve('lib/drawing-takeoff',name):name)});return exports;
}
test('native unmatched location survives worker and publisher, is held for review, and never changes phase rows',async()=>{
 const evidence=unidentifiedDoorways([{hinge:{x:50,y:50},jamb:{x:70,y:50},leaf:{x:50,y:70},radius:20,paired:false,ambiguous:true}],new Set(),7,200,200);
 let task:any={id:'task',job_id:'job',kind:'plan',status:'pending',attempts:0,input:{pages:[7],vectorArtifact:'vector.json'}};
 let publication:any;const project={version:1,data:{phases:[{id:'phase',data:{openings:[],walls:[],doorTypes:[],hardware:[]}}]}};
 const job:any={id:'job',phase_id:'phase',project_id:'project',import_enabled:true,index_path:'',progress:{},analysis:{openings:[],relevantPages:[{page:7,section:'plan'}]}};
 const db={from:(table:string)=>table==='document_extraction_tasks'?{select:()=>({eq:()=>({single:async()=>({data:task,error:null})})}),update:(values:any)=>({eq:async()=>{task={...task,...values};return {error:null};}})}:table==='projects'?{select:()=>({eq:()=>({single:async()=>({data:project,error:null})})}),update:(values:any)=>({eq:()=>({eq:()=>({select:()=>({maybeSingle:async()=>{Object.assign(project,values);return {data:{id:'project'},error:null};}})})})})}:{update:()=>({eq:async()=>({error:null})})}};
 const store={workerClient:()=>db,loadJob:async()=>({db,job,document:{id:'doc'}}),getArtifact:async()=>new TextEncoder().encode(JSON.stringify({version:VECTOR_VERSION,supported:false,observations:[],geometryCount:0,unidentifiedDoorways:evidence})),listExtractionTasks:async()=>[task],readIndex:async()=>[],updateJob:async(_id:string,value:any)=>{publication=value;},PUBLICATION_VERSION:'test'};
 const worker=await moduleWithStore('job-extract',store);await worker.extractTask('task');
 assert.equal(task.status,'complete');assert.equal(task.result.unidentifiedDoorways.length,1);assert.equal(task.result.doorwayObservations.length,0);assert.equal(task.metrics.aiCallsThisAttempt,0);
 const publisher=await moduleWithStore('job-publish',store);await publisher.publishProgress('job',true);
 assert.equal(publication.analysis.annotationOpeningCandidates.length,1);assert.equal(publication.analysis.annotationOpeningCandidates[0].autoImportEligible,false);assert.equal(publication.analysis.completeness.unidentifiedSwingLocations,1);assert.equal(project.data.phases[0].data.openings.length,0);
});
