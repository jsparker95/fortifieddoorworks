import type { ProjectData } from "./types";

export const fulfillmentModes = ["Deliver", "Install", "Will Call"] as const;
export type FulfillmentMode = (typeof fulfillmentModes)[number];

export function isFulfillmentMode(value: unknown): value is FulfillmentMode {
  return fulfillmentModes.some((mode) => mode === value);
}

export function projectFulfillment(data: Pick<ProjectData, "fulfillmentMode" | "installing" | "delivering">) {
  if (isFulfillmentMode(data.fulfillmentMode)) return data.fulfillmentMode;
  if (data.delivering && !data.installing) return "Deliver";
  if (data.installing && !data.delivering) return "Install";
  return undefined;
}

export function fulfillmentFields(data: ProjectData) {
  const fulfillmentMode = projectFulfillment(data);
  return {
    fulfillmentMode,
    delivering: fulfillmentMode ? fulfillmentMode === "Deliver" : data.delivering === true,
    installing: fulfillmentMode ? fulfillmentMode === "Install" : data.installing === true,
  };
}
