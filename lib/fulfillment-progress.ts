import { eligible, str } from "./production";
import type { FulfillmentMode } from "./project-fulfillment";
import type { PhaseContent, ProjectPhase, Row } from "./types";

export const fulfillmentStage = {
  Deliver: { frame: "Frames delivered", door: "Doors delivered", hardware: "Hardware delivered" },
  Install: { frame: "Frames installed", door: "Doors installed", hardware: "Hardware installed" },
  "Will Call": { frame: "Frames picked up", door: "Doors picked up", hardware: "Hardware picked up" },
} as const;

export type FulfillmentItem = keyof (typeof fulfillmentStage)["Deliver"];
export type FulfillmentStage = (typeof fulfillmentStage)[FulfillmentMode][FulfillmentItem];
const items = ["frame", "door", "hardware"] as const;
const workStages: Record<FulfillmentItem, string[]> = {
  frame: ["Frames produced"], door: ["Doors produced"], hardware: ["Hardware received", "Hardware packaged"],
};
const absent = /^(?:n\/?a|none|no (?:door|frame|hardware))$/i;

export function fulfillmentApplies(opening: Row, item: FulfillmentItem) {
  if (!eligible(opening)) return false;
  if (item === "frame") return !absent.test(str(opening.wall).trim());
  if (item === "hardware") return !!str(opening.group).trim() && !absent.test(str(opening.group).trim());
  const type = str(opening.doorType).trim();
  return !!type && !absent.test(type) && !(str(opening.leafCount) !== "" && Number(opening.leafCount) === 0);
}

export function fulfillmentItemForStage(stage: string): FulfillmentItem {
  return stage.startsWith("Frames") ? "frame" : stage.startsWith("Doors") ? "door" : "hardware";
}

export function visibleFulfillmentStages(mode: FulfillmentMode) {
  return items.flatMap((item) => [...workStages[item], fulfillmentStage[mode][item]]);
}

export function fulfillmentProgress(phases: readonly ProjectPhase[], mode: FulfillmentMode) {
  return visibleFulfillmentStages(mode).map((stage) => {
    const item = fulfillmentItemForStage(stage);
    let count = 0;
    let total = 0;
    for (const phase of phases) {
      for (const row of phase.data.openings) {
        if (!fulfillmentApplies(row, item)) continue;
        total++;
        if (phase.data.milestones[row.id]?.[stage]) count++;
      }
    }
    return { stage, count, total };
  });
}

export function phaseInvoiceState(content: PhaseContent, mode?: FulfillmentMode) {
  if (content.invoicedAt) return "Invoiced";
  if (!mode || content.openings.some((row) => !row.deleted && row.reviewState === "ai-draft")) return "Pending fulfillment";
  const sample = fulfillmentProgress([{ id: "", name: "", createdAt: "", data: content }], mode);
  return sample.some((row) => row.total > 0) && sample.every((row) => row.count === row.total)
    ? "Ready to invoice" : "Pending fulfillment";
}
