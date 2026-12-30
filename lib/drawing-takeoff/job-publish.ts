import { wallTypeLabel } from "../wall-types";
import { openingLocationKey, readFrameWallAssociations } from "./frame-wall-associations";
import { readTradeCatalog, resolveHardwareCatalog } from "./workspace-catalog";
import {keepExtractionNote} from './extraction-notes';
import {completenessReview} from './completeness-review';
import {unidentifiedDoorwayCandidates} from './unidentified-doorways';
import {withoutAutomaticHanding} from './handing-pages';
import {pairSizeReviewNotes} from './schedule-fields';
import { taskMatchesFindings } from "./plan-task-policy";
import { mergeHardwareImageReads } from "./hardware-sections";
import { reconcileHardwareContinuation } from "./hardware-continuation";
import { doorTypeDefinitionSupported, scheduleTypeReferences, wallDefinitionSupported } from "./definition-evidence";
import { mergeVisualScheduleRows } from "./visual-schedule";
import { combineExtractionOutputs } from "./extraction-schema";
import { hardwareSetIdentifier, hardwareSetKey } from "./references";
import { inventoryHardwareRows, reconcileHardwareRows, preserveHardwareIdentity } from "./hardware-evidence";
import { inventoryWallNotes, reconcileWallNotes, wallCaptionAliases } from "./wall-evidence";
import { VECTOR_VERSION } from "./vector-pdf";
import { canonicalBuilding, referencedDoorTypes, reconcileInventoriedRows,currentTaskInventory, isOpeningRowTypeEvidence, type Opening } from "./indexing";
import { deduplicateDoors, normalizeMark } from "./geometry";
import { applyPhaseWrite, type PhaseWritePlan } from "./phase-write";
import { mapAnalysisToPhaseRows, mergePhaseCandidateRows, phaseCandidateKey } from "./phase-import";
import { getArtifact, loadJob, listExtractionTasks, readIndex, updateJob, PUBLICATION_VERSION } from "./job-store";
import type { Kind, ProjectPhase } from "../types";
import { applyHardwareGroupAliases, withUniqueHardwareGroups } from "../project-hardware-groups";
import {catalogOpeningKey} from './annotation-candidates';
import {printedReviewCandidates} from './printed-review-candidates';

export async function publishProgress(jobId: string, final = false) {
  const { db, job, document } = await loadJob(jobId);
  const recordedTasks=await listExtractionTasks(db,jobId);
  const excludedTasks=recordedTasks.filter(task=>!taskMatchesFindings(task,job.analysis?.relevantPages));
  const obsoletePages=new Set(excludedTasks.flatMap(task=>task.input.pages.map(page=>`${task.kind}:${page}`)));
  const tasks = recordedTasks.filter(task=>!task.result?.supersededBy&&taskMatchesFindings(task,job.analysis?.relevantPages));
  const wallPages = job.index_path && tasks.some(task => task.kind === "walls" && task.result) ? await readIndex(job.index_path) : [];
  const output = combineExtractionOutputs(null, null);
  const currentNativePages=new Set(tasks.filter(task=>task.kind==='plan'&&task.status==='complete'&&task.result?.vectorVersion===VECTOR_VERSION).flatMap(task=>task.input.pages));
  const printedEvidence=tasks.filter(task=>task.kind==='plan'&&task.status==='complete'&&task.result?.vectorVersion===VECTOR_VERSION).flatMap(task=>Array.isArray(task.result?.printedTagReviewEvidence)?task.result.printedTagReviewEvidence.filter(item=>item&&typeof item==='object'&&task.input.pages.includes(Number((item as {page?:unknown}).page))):[]);
  const reviewPages=printedEvidence.length&&job.index_path?(wallPages.length?wallPages:await readIndex(job.index_path)):[];
  const printedCandidates=printedReviewCandidates(printedEvidence,job.analysis?.catalogDoorTypeCandidates||[],reviewPages,job.analysis?.annotationOpeningCandidates||[]);
  const unidentifiedCandidates=unidentifiedDoorwayCandidates(tasks.filter(task=>task.kind==='plan'&&task.status==='complete'&&task.result?.vectorVersion===VECTOR_VERSION).flatMap(task=>(Array.isArray(task.result?.unidentifiedDoorways)?task.result.unidentifiedDoorways:[]).filter(item=>item&&task.input.pages.includes(Number(item.page)))));
  const reviewLabels=[...(job.analysis?.annotationOpeningCandidates||[]).filter((row:{sourcePrintedTag?:boolean;sourceUnidentifiedDoorway?:boolean})=>!row.sourcePrintedTag&&!row.sourceUnidentifiedDoorway),...printedCandidates,...unidentifiedCandidates];
  output.uncertainties.push(...(job.analysis?.indexWarnings||[]));
  const catalogKeys=new Set<string>((job.analysis?.openingCatalog||[]).map((row:{mark:string;sourcePage:number})=>catalogOpeningKey(row.sourcePage,row.mark)));
  const catalogPages=new Set<number>((job.analysis?.openingCatalog||[]).map((row:{sourcePage:number})=>row.sourcePage));
  if(catalogKeys.size)output.uncertainties.push('Reusable schedule entries are definitions, not a verified physical door count. Review drawing labels below; additional unlabeled doorways may still be missing.');
  type ScopedOpening = typeof output.openings[number] & { sourceBuilding?: string; handingEvidence?: string };
  const openings = new Map<string, ScopedOpening>((job.analysis?.openings || []).filter((row:ScopedOpening)=>!catalogKeys.has(catalogOpeningKey(row.sourcePage,row.mark))).map((row: ScopedOpening) => [`${row.sourcePage}:${normalizeMark(row.mark)}`, row]));
  const scoped = <T extends object>(rows: T[], building: string) => rows.map(row => ({ ...row, sourceBuilding: building }));
  const currentNativeObservations=new Set<object>();
  const freshInventory=[...(job.analysis?.openings||[]),...(job.analysis?.openingCatalog||[])] as Array<Opening&{sourceBuilding?:string}>;
  const observations: Array<typeof output.doorwayObservations[number] & { sourceBuilding?: string }> = [];
  const incompleteHardwareGroups=new Map<string,{page:number;group:string}>();
  const hardwareImageReads: typeof output.hardwareGroups[] = [];
  const hardwareContinuations: typeof output.hardwareGroups[] = [];
  const matrixOpeningGroups: Array<{mark:string;sourcePage:number;group:string}> = [];
  const visualScheduleRows: ScopedOpening[] = [];
  const groundedHardwareSets = new Set<string>();
  const obsoleteWallCaptions = new Set<string>();
  const wallCaptionKey = (page: unknown, label: string, building: unknown) =>
    `${page}:${building ? `${building} / ` : ""}${wallTypeLabel(label, building)}`.toUpperCase();
  const obsoleteDefinitionKeys = new Set<string>();
  const definitionKey = (kind:'doorTypes'|'walls',row:{code:string;sourcePage:number},building:string) => phaseCandidateKey(document.id,kind,
    {...row,code:row.code&&building&&!row.code.startsWith(`${building} / `)?`${building} / ${row.code}`:row.code},0);
  const imageTypeReferences = new Map<string,string[]>();
  for (const task of tasks) {
    if (!task.result || task.status!=="complete") continue;
    const result = task.result as unknown as typeof output;
    if(task.input.hardwareSection&&Array.isArray(task.result.incompleteHardwareGroups))for(const group of task.result.incompleteHardwareGroups)incompleteHardwareGroups.set(`${task.input.pages[0]}:${group}`,{page:task.input.pages[0],group:String(group)});
    if(task.input.hardwareSection?.continuationGroup&&Array.isArray(task.result.incompleteHardwareGroups)&&task.result.incompleteHardwareGroups.length)output.uncertainties.push(`PDF page ${task.input.pages[0]}: the column continuation for hardware group ${task.input.hardwareSection.continuationGroup} could not be confirmed. Its saved component list may be incomplete; review the source.`);
    if (task.input.matrixArtifact && Array.isArray(task.result.matrixOpeningGroups)) matrixOpeningGroups.push(...task.result.matrixOpeningGroups);
    const building = canonicalBuilding(task.input.building || "", [...openings.values()].map(row => row.sourceBuilding || ""));
    const taskOpenings = task.input.inventory?.length ? reconcileInventoriedRows(currentTaskInventory(task.input.inventory as Opening[],freshInventory,task.input.building||""), result.openings || []) : result.openings || [];
    for (const row of scoped(taskOpenings, building)) {
      if(catalogKeys.has(catalogOpeningKey(row.sourcePage,row.mark)))continue;
      if (task.input.scheduleSection) visualScheduleRows.push(row);
      else openings.set(`${row.sourcePage}:${normalizeMark(row.mark)}`, row);
    }
    const inventory = tasks.filter(candidate => candidate.kind === "doors" && candidate.input.building === task.input.building)
      .flatMap(candidate => candidate.input.inventory as Opening[] || []);
    const referenceBuilding = task.input.building || '';
    if(!imageTypeReferences.has(referenceBuilding))imageTypeReferences.set(referenceBuilding,scheduleTypeReferences(tasks,referenceBuilding));
    const imageReferences = imageTypeReferences.get(referenceBuilding)!;
    const definitions = (result.doorTypes || []).filter(type => {
      if (!isOpeningRowTypeEvidence(type, inventory) && doorTypeDefinitionSupported(type,inventory,imageReferences)) return true;
      obsoleteDefinitionKeys.add(definitionKey('doorTypes',type,building));
      output.uncertainties.push(`PDF page ${type.sourcePage}: door-type definition ${type.code || '(unmarked)'} was withheld because it conflicts with the opening schedule or describes a detail. Review the source diagram before adding it.`);
      return false;
    });
    output.doorTypes.push(...scoped(definitions, building));
    const printedHardware = task.kind === "hardware" && task.input.text ? inventoryHardwareRows(task.input.text, task.input.pages[0]) : [];
    for (const row of printedHardware) groundedHardwareSets.add(`${row.sourcePage}:${hardwareSetKey(building ? `${building} / ${row.group}` : row.group)}`);
    const taskHardware = (printedHardware.length ? reconcileHardwareRows(task.input.text!, task.input.pages[0], result.hardwareGroups || []) : result.hardwareGroups || []).map(preserveHardwareIdentity);
    if(task.input.hardwareSection?.continuationGroup)hardwareContinuations.push(scoped(taskHardware,building));
    else if(task.input.hardwareSection)hardwareImageReads.push(scoped(taskHardware,building));
    else output.hardwareGroups.push(...scoped(taskHardware, building));
    const wallPage = task.kind === "walls" ? wallPages.find(page => page.page === task.input.pages[0]) : undefined;
    if (wallPage) for (const caption of wallCaptionAliases(inventoryWallNotes(wallPage))) {
      obsoleteWallCaptions.add(wallCaptionKey(wallPage.page, caption, building));
    }
    const wallCandidates=wallPage ? reconcileWallNotes(wallPage,result.walls||[]) : result.walls||[];
    const definitionsOfWalls=wallCandidates.filter(row=>{
      if(!wallPage||wallDefinitionSupported(wallPage,row))return true;
      obsoleteWallCaptions.add(wallCaptionKey(row.sourcePage, row.code, building));
      obsoleteDefinitionKeys.add(definitionKey('walls',row,building));
      return false;
    });
    output.walls.push(...scoped(definitionsOfWalls.map(row => ({ ...row, code: wallTypeLabel(row.code, building) })), building));
    const replacedNative=task.kind==='plan'&&typeof task.result.vectorVersion==='number'&&task.result.vectorVersion!==VECTOR_VERSION&&task.input.pages.length>0&&task.input.pages.every(page=>currentNativePages.has(page));
    if(!replacedNative)output.uncertainties.push(...(result.uncertainties || []).filter(keepExtractionNote));
    const taskObservations=task.kind==="plan"&&task.result.vectorVersion!==VECTOR_VERSION
      ? (result.doorwayObservations||[]).map(row=>({...row,handing:"" as const,hingeSide:"unknown" as const,swingDirection:"unclear" as const,
        handingEvidence:"Vision-only hand was withheld pending independent geometry or manual verification."}))
      :result.doorwayObservations||[];
    const scopedObservations=scoped(taskObservations,building);
    if(task.kind==='plan'&&task.result.vectorVersion===VECTOR_VERSION)scopedObservations.forEach(row=>currentNativeObservations.add(row));
    observations.push(...scopedObservations);
  }
  const baseImageRows=mergeHardwareImageReads(hardwareImageReads);
  for(const continuation of hardwareContinuations){
    const reconciled=reconcileHardwareContinuation(baseImageRows,continuation);
    hardwareImageReads.push(reconciled.rows);
    output.uncertainties.push(...reconciled.uncertainties);
  }
  output.hardwareGroups.push(...mergeHardwareImageReads(hardwareImageReads));
  for(const missing of incompleteHardwareGroups.values())if(!output.hardwareGroups.some(row=>row.sourcePage===missing.page&&row.group===missing.group))output.uncertainties.push(`PDF page ${missing.page}: hardware group ${missing.group} was only partly visible in the saved image sections and needs review.`);
  for (const row of mergeVisualScheduleRows(visualScheduleRows)) openings.set(`${row.sourcePage}:${normalizeMark(row.mark)}`, row);
  for (const link of matrixOpeningGroups) {
    const key=`${link.sourcePage}:${normalizeMark(link.mark)}`,row=openings.get(key);
    if(row&&(!(row as Opening).hardwareGroupInventoried||!row.hardwareGroup))openings.set(key,{...row,hardwareGroup:link.group});
  }
  const detected = deduplicateDoors(observations.map((row, i) => ({ id: String(i), page: row.sourcePage, box: row.boundingBox,
    mark: row.mark,sourcePriority:currentNativeObservations.has(row)?1:0, confidence: row.confidence, evidence: row.symbolEvidence, tileId: `crop:${i}` })), 0.4);
  const conflictingIds = new Set(detected.conflicts.flat());
  const conflictedObservations = new Set<object>();
  const kept = detected.doors.map(row => {
    const observation = observations[Number(row.id)];
    if (!conflictingIds.has(row.id)) return observation;
    const held = { ...observation, handing: "" as const,
      hingeSide: "unknown" as const, swingDirection: "unclear" as const,
      handingEvidence: "Different opening labels overlap the same door symbol. Confirm the physical opening identifier before assigning a hand." };
    conflictedObservations.add(held);
    return held;
  });
  for (const [left, right] of detected.conflicts) {
    const a = observations[Number(left)], b = observations[Number(right)];
    output.uncertainties.push(`PDF page ${a.sourcePage}: opening labels ${a.mark || '(unmarked)'} and ${b.mark || '(unmarked)'} overlap the same door symbol. Confirm their identifiers against the source before adding openings.`);
  }
  const rows = [...openings.values()];
  output.uncertainties.push(...pairSizeReviewNotes([...rows,...(job.analysis?.openingCatalog||[])]));
  output.doorTypes = output.doorTypes.map(type => {
    if (type.fireRating) return type;
    const ratings = new Set(rows.filter(row => row.doorType === type.code &&
      (row.sourceBuilding || "") === ((type as { sourceBuilding?: string }).sourceBuilding || ""))
      .map(row => row.fireRating?.trim()).filter(Boolean));
    return ratings.size === 1 ? { ...type, fireRating: [...ratings][0] } : type;
  });
  output.doorTypes.push(...referencedDoorTypes(rows, output.doorTypes));
  const matchedDoorways = kept.map(door => {
    const matches = rows.filter(row => normalizeMark(row.mark) === normalizeMark(door.mark)
      && (!door.sourceBuilding || !row.sourceBuilding || door.sourceBuilding === row.sourceBuilding));
    const row = matches.length === 1 ? matches[0] : null;
    const identityConflict = conflictedObservations.has(door);

    return { ...door, evidence: door.symbolEvidence, schedulePage: row?.sourcePage ?? null, scheduleMatches: matches.length,
      scheduleEvidence: row?.evidence || "", width: row?.width || "", height: row?.height || "",
      handing: "", handingEvidence: "", identityConflict,
      reviewReasons: [...(!row ? ["Door tag is unreadable, unmatched, or ambiguous across schedules."] : []), ...(identityConflict ? ["Different opening labels overlap the same symbol; check the source identifier."] : [])] };
  });
  output.openings = rows.map(row => {
    const locations = kept.filter(door => normalizeMark(door.mark) === normalizeMark(row.mark) && (door.sourceBuilding || "") === (row.sourceBuilding || "") && currentNativeObservations.has(door) && !conflictedObservations.has(door));
    const printed = row.handing?.trim().toUpperCase();
    const direct = /^(LH|RH|LHR|RHR)$/.test(printed) && new RegExp(`\\b${printed}\\b`, "i").test(row.evidence) ? printed : "";
    const handed = locations.length === 1 ? locations[0] : undefined;
    return { ...row, handing: direct || handed?.handing || "", handingVerified: Boolean(direct || handed?.handing), handingEvidence: direct ? row.evidence : handed?.handingEvidence || "", countSource:"schedule" };
  });
  // A drawing-only upload still produces reviewable opening drafts. When a
  // schedule exists, unmatched symbols stay observations to avoid double counting.
  if (!output.openings.length&&!catalogKeys.size&&!printedCandidates.length) output.openings = kept.map(door => ({
    mark: door.mark || `Unmarked p${door.sourcePage} ${Math.round(door.boundingBox.x * 1000)}-${Math.round(door.boundingBox.y * 1000)}`,
    room: "", width: "", height: "", doorType: "", frameType: "", wallType: "", hardwareGroup: "", fireRating: "", quantity: "1",
    handing: door.handing, sourcePage: door.sourcePage, evidence: door.symbolEvidence, confidence: door.confidence,
    sourceBuilding: door.sourceBuilding, handingVerified: currentNativeObservations.has(door) && Boolean(door.handing), handingEvidence: door.handingEvidence, countSource: "plan-symbol",
  }));
  if (final && output.walls.length && job.index_path && output.openings.some(row => !row.wallType)) {
    const unresolved = new Set(output.openings.filter(row => !row.wallType).map(openingLocationKey));
    const locations = kept.filter(door => door.mark && currentNativeObservations.has(door)
      && !conflictedObservations.has(door) && unresolved.has(openingLocationKey(door)));
    if (locations.length) {
      try {
        const pages = wallPages.length ? wallPages : await readIndex(job.index_path);
        const { data: prompt } = await db.from("extraction_prompts").select("instructions").eq("task", "frames").maybeSingle();
        const planArtifacts = new Map(tasks.filter(task => task.kind === "plan" && task.input.artifact)
          .map(task => [task.input.pages[0], { page: task.input.pages[0], artifact: task.input.artifact!, building: task.input.building }]));
        const { result, incomplete } = await readFrameWallAssociations(
          page => getArtifact(planArtifacts.get(page)!.artifact), pages, [...planArtifacts.values()], locations, output.walls, prompt?.instructions || "");
        output.openings = output.openings.map(row => row.wallType ? row : { ...row, ...result.get(openingLocationKey(row)) });
        if (incomplete) output.uncertainties.push("Some wall-tag views could not be checked. Review any missing wall assignments against the plans.");
      } catch {
        output.uncertainties.push("Wall-tag alignment could not be completed. Review missing wall assignments against the plans.");
      }
    }
  }
  const completed = tasks.filter(task => task.status === "complete").length;
  const failed = tasks.filter(task => task.status === "failed").length;
  const pending = tasks.length - completed - failed;
  const uncertainties: string[] = [...output.uncertainties];
  if (job.progress?.uncheckedPages) uncertainties.push(`${job.progress.uncheckedPages} pages still need visual screening. Resume incomplete sections to continue.`);
  if (pending) uncertainties.push(`${pending} extraction sections are saved and waiting for processing.`);
  for (const task of tasks.filter(task => task.status === "failed")) uncertainties.push(`PDF page ${task.input.pages.join(", ")}, ${task.kind}: ${task.error?.message || "section failed"}. Other results have been retained.`);
  const handedReviewLabels=reviewLabels.map(withoutAutomaticHanding);
  const { phaseWrite, ...previousAnalysis } = job.analysis || {};
  const plan = phaseWrite as PhaseWritePlan | undefined;
  const analysis = { ...previousAnalysis, ...output, publicationVersion: PUBLICATION_VERSION, handingMode:"page-references", doorwayObservations: kept, matchedDoorways,
    annotationOpeningCandidates:handedReviewLabels,
    relevantPages: job.analysis?.relevantPages || [],
    uncertainties: [...new Set(uncertainties)], suppressedDuplicateDoorSymbols: detected.suppressed.length,
    serverImported: !plan && job.import_enabled, extractionProgress: { completed, failed, pending, total: tasks.length },
  };
  // Keep wall labels printed as-is. Door type and hardware references retain their scoped labels.
  const scopedReference = (building: string, value: string) => building && value && !value.startsWith(`${building} / `) ? `${building} / ${value}` : value;
  const rawReference = (building: string, value: string) => building && value.startsWith(`${building} / `) ? value.slice(building.length + 3) : value;
  const hardwareReference = (building: string, value: string) => {
    const identifier = rawReference(building, value);
    const match = output.hardwareGroups.find(group => ((group as typeof group & {sourceBuilding?:string}).sourceBuilding || "") === building && hardwareSetKey(group.group) === hardwareSetKey(identifier));
    return scopedReference(building, hardwareSetIdentifier(match?.group || identifier));
  };
  const validFrameBrands = final && output.openings.some(row => row.frameBrand)
    ? new Set((await readTradeCatalog(db, ["Frame brands"])).map(row => row.value)) : new Set<string>();
  const hardwareCatalogRows = final && output.hardwareGroups.length
    ? await resolveHardwareCatalog(db, output.hardwareGroups, job.import_enabled || Boolean(plan))
    : output.hardwareGroups;
  const phaseAnalysis = { ...analysis,
    openings: output.openings.map(row => { const building = (row as ScopedOpening).sourceBuilding || ""; return { ...row,
      frameBrand: validFrameBrands.has(row.frameBrand || "") ? row.frameBrand : "",
      wallType: wallTypeLabel(row.wallType || "", building), doorType: scopedReference(building, row.doorType), hardwareGroup: hardwareReference(building, row.hardwareGroup) }; }),
    doorTypes: output.doorTypes.map(row => ({ ...row, code: scopedReference((row as typeof row & { sourceBuilding?: string }).sourceBuilding || "", row.code) })),
    hardwareGroups: hardwareCatalogRows.map(row => ({ ...row, group: scopedReference((row as typeof row & { sourceBuilding?: string }).sourceBuilding || "", hardwareSetIdentifier(row.group)) })),
  };
  const completeness=completenessReview({...phaseAnalysis,annotationOpeningCandidates:handedReviewLabels});
  Object.assign(phaseAnalysis,{completeness});
  const partial = failed > 0 || pending > 0 || job.progress?.uncheckedPages > 0 || job.progress?.skippedTasks > 0;
  let writeNote = "";
  if (plan && final && (plan.mode === "add" || !partial)) {
    const additions = mapAnalysisToPhaseRows(document.id, phaseAnalysis);
    let saved = false;
    for (let attempt = 0; attempt < 4 && !saved; attempt++) {
      const { data: project, error: readError } = await db.from("projects").select("name,building,data,version").eq("id", job.project_id).single();
      if (readError || !project) throw new Error("The project was removed before draft rows could be saved.");
      const phases = project.data.phases as ProjectPhase[];
      const phase = phases?.find(row => row.id === job.phase_id);
      if (!phase) throw new Error("The target phase was removed before draft rows could be saved.");
      const result = applyPhaseWrite(phase.data, applyHardwareGroupAliases(phase.data, additions), plan, jobId);
      if (result.changed) {
        const next = withUniqueHardwareGroups({ ...project.data, phases: phases.map(row => row.id === phase.id ? { ...row, data: result.data } : row),
          ...(project.data.activePhaseId === phase.id ? result.data : {}) },
          { projectName: project.name, projectBuilding: project.building, editedPhaseId: phase.id });
        const { data: written, error: writeError } = await db.from("projects").update({ data: next }).eq("id", job.project_id).eq("version", project.version).select("id").maybeSingle();
        if (writeError) throw writeError;
        if (!written) continue;
      }
      phaseAnalysis.serverImported = true;
      const labels = { walls: "Wall Types", doorTypes: "Door Types", hardware: "Hardware", openings: "Frames and Doors" };
      const kept = result.skipped.map(kind => labels[kind]);
      writeNote = kept.length
        ? ` Kept edits made during extraction in ${kept.join(", ")}. Run extraction again to replace those rows.`
        : result.changed
          ? " Results were saved in the phase tabs as AI drafts."
          : " No additional schedule changes were needed.";
      if (kept.length) phaseAnalysis.uncertainties.push(writeNote.trim());
      saved = true;
    }
    if (!saved) throw new Error("The project is being edited concurrently. Resume extraction to retry applying the results.");
  } else if (plan?.mode === "replace") {
    writeNote = " Existing rows will be replaced only after extraction completes.";
  } else if (plan) {
    writeNote = " New rows will be added when this extraction run finishes.";
  } else if (job.import_enabled) {
    const additions = mapAnalysisToPhaseRows(document.id, phaseAnalysis);
    let saved = false;
    for (let attempt = 0; attempt < 4 && !saved; attempt++) {
      const { data: project, error: readError } = await db.from("projects").select("name,building,data,version").eq("id", job.project_id).single();
      if (readError || !project) throw new Error("The project was removed before draft rows could be saved.");
      const phases = project.data.phases as ProjectPhase[];
      const phase = phases?.find(row => row.id === job.phase_id);
      if (!phase) throw new Error("The target phase was removed before draft rows could be saved.");
      const updated = { ...phase, data: { ...phase.data } };
      for (const [kind, incoming] of Object.entries(applyHardwareGroupAliases(phase.data, additions))) {
        const names = new Set((incoming || []).map(row => row.name));
        const existing = (phase.data[kind as Kind] || []).filter(row => !(!row.deleted && row.sourceDocumentId === document.id && row.reviewState === "ai-draft" && (
          (kind === "openings" && obsoletePages.has(`${row.countSource === "plan-symbol" ? "plan" : "doors"}:${row.sourcePage}`))
          || (kind === "openings" && catalogPages.has(Number(row.sourcePage)))
          || (kind === "doorTypes" && !row.sourceCatalogDefinition && obsoletePages.has(`types:${row.sourcePage}`))
          || (kind === "walls" && obsoletePages.has(`walls:${row.sourcePage}`))
          || (kind === "hardware" && obsoletePages.has(`hardware:${row.sourcePage}`))
          || (kind === "doorTypes" && row.sourcePlaceholder === true && !names.has(row.name))
          || ((kind === "doorTypes" || kind === "walls") && !row.sourceCatalogDefinition && row.sourcePlaceholder !== true && obsoleteDefinitionKeys.has(String(row.sourceCandidateKey)))
          || (kind === "walls" && obsoleteWallCaptions.has(wallCaptionKey(row.sourcePage, String(row.name ?? ""), row.sourceBuilding)))
        )));
        const incomingKeys = new Set((incoming || []).map(row => row.sourceCandidateKey));
        updated.data[kind as Kind] = mergePhaseCandidateRows(existing, incoming || []).filter(row => !(kind === "hardware"
          && row.sourceDocumentId === document.id && row.reviewState === "ai-draft"
          && groundedHardwareSets.has(`${row.sourcePage}:${hardwareSetKey(String(row.sourceHardwareGroup ?? row.group ?? ""))}`)
          && !incomingKeys.has(row.sourceCandidateKey)));
      }
      const next = withUniqueHardwareGroups({ ...project.data, phases: phases.map(row => row.id === phase.id ? updated : row),
        ...(project.data.activePhaseId === phase.id ? updated.data : {}) },
        { projectName: project.name, projectBuilding: project.building, editedPhaseId: phase.id });
      const { data: written, error: writeError } = await db.from("projects").update({ data: next }).eq("id", job.project_id).eq("version", project.version).select("id").maybeSingle();
      if (writeError) throw writeError;
      saved = !!written;
    }
    if (!saved) throw new Error("The project is being edited concurrently; draft candidates are saved and importing will retry.");
  }
  const status = final ? partial ? "partial" : "complete" : "extracting";
  const progress = { ...job.progress, completedTasks: completed, failedTasks: failed, totalTasks: tasks.length,
    reviewOpeningCount:reviewLabels.length,
    openingCount: output.openings.length, hardwareCount: output.hardwareGroups.length,
    handedCount: output.openings.filter(row => row.handing).length,
    message: `${completed} of ${tasks.length} sections processed. ${output.openings.length} opening drafts, ${output.hardwareGroups.length} hardware components. Unconfirmed handing stays available for manual review.${reviewLabels.length ? ` ${reviewLabels.length} drawing locations need review before they are added to Openings.` : ""}${plan ? writeNote : job.import_enabled ? " Saved to the phase as AI drafts." : " Review and select candidates below to add them."}` };
  await updateJob(jobId, { status, analysis: { ...phaseAnalysis, phaseWrite }, progress });
  const { error: saveError } = await db.from("project_documents").update({ analysis: phaseAnalysis, description: job.description, status: final ? "needs_review" : "indexed" }).eq("id", document.id);
  if (saveError) throw saveError;
  return progress;
}
