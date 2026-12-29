import { createHash } from "node:crypto";
import { wallTypeLabel } from "../wall-types";
import type { Kind, PhaseContent, Row } from "../types";
import { mergePhaseCandidateRows, phaseKinds } from "./phase-import";
import { hardwareSetKey } from "./references";
import type { ExtractionWriteMode } from "./start-request";

export type PhaseWritePlan = { mode: "add" } | { mode: "replace"; baseline: Record<Kind, string> };

function fingerprint(rows: Row[]) {
  const entries = rows.map(row => Object.entries(row).sort(([a], [b]) => a.localeCompare(b)));
  return createHash("sha256").update(JSON.stringify(entries)).digest("hex");
}

export function planPhaseWrite(mode: ExtractionWriteMode, phase: PhaseContent): PhaseWritePlan {
  if (mode === "add") return { mode };
  return {
    mode,
    baseline: {
      walls: fingerprint(phase.walls), doorTypes: fingerprint(phase.doorTypes),
      hardware: fingerprint(phase.hardware), openings: fingerprint(phase.openings),
    },
  };
}

const normalized = (value: Row[string]) => String(value ?? "").trim().toLowerCase();

function sameOpening(a: Row, b: Row) {
  return normalized(a.name) === normalized(b.name)
    && (!a.sourceBuilding || !b.sourceBuilding || normalized(a.sourceBuilding) === normalized(b.sourceBuilding));
}

function sameScheduleRow(kind: Kind, a: Row, b: Row) {
  if (a.sourceCandidateKey && a.sourceCandidateKey === b.sourceCandidateKey) return true;
  if (kind === "openings") return sameOpening(a, b);
  if (kind === "walls") {
    return normalized(wallTypeLabel(String(a.name ?? ""), a.sourceBuilding)) === normalized(wallTypeLabel(String(b.name ?? ""), b.sourceBuilding))
      && (!a.sourceBuilding || !b.sourceBuilding || normalized(a.sourceBuilding) === normalized(b.sourceBuilding));
  }
  if (kind !== "hardware") return normalized(a.name) === normalized(b.name);
  if (a.sourceDocumentId && a.sourceDocumentId === b.sourceDocumentId && a.sourcePage === b.sourcePage
      && a.sourceHardwareLine !== undefined && b.sourceHardwareLine !== undefined
      && a.sourceHardwareLine !== b.sourceHardwareLine) return false;
  return hardwareSetKey(normalized(a.group)) === hardwareSetKey(normalized(b.group))
    && ["component", "brand", "qty", "frameMod", "doorMod", "doorPrep"].every(field => normalized(a[field]) === normalized(b[field]));
}

export function applyPhaseWrite(phase: PhaseContent, additions: Partial<Record<Kind, Row[]>>, plan: PhaseWritePlan, jobId: string) {
  const data = { ...phase };
  const skipped: Kind[] = [];
  let changed = false;
  for (const kind of phaseKinds) {
    const incoming = additions[kind];
    if (!incoming?.length) continue;
    const existing = phase[kind];
    const newRows = mergePhaseCandidateRows([], incoming.map(row => ({ ...row, sourceExtractionJobId: jobId })));
    if (plan.mode === "add") {
      const fresh = newRows.filter(row => !existing.some(saved => sameScheduleRow(kind, saved, row)));
      if (!fresh.length) continue;
      data[kind] = [...existing, ...fresh];
    } else {
      // A retry after the project write has already succeeded must keep later edits.
      if (existing.some(row => row.sourceExtractionJobId === jobId)) continue;
      if (fingerprint(existing) !== plan.baseline[kind]) {
        skipped.push(kind);
        continue;
      }
      data[kind] = kind === "openings" ? newRows.filter(row => !existing.some(saved => saved.deleted && sameOpening(saved, row))).map(row => {
        const matches = existing.filter(saved => sameOpening(saved, row));
        if (matches.length !== 1 || newRows.filter(candidate => sameOpening(matches[0], candidate)).length !== 1) return row;
        return { ...row, id: matches[0].id };
      }).concat(existing.filter(saved => saved.deleted)) : newRows;
    }
    changed = true;
  }
  return { data, changed, skipped };
}
