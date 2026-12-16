export type ProductionWorkKind = "frame" | "door" | "hardware";

export function productionWorkKindForLabel(value: string | null): ProductionWorkKind | null {
  switch (value?.toLowerCase()) {
    case "frame": case "frames": return "frame";
    case "door": case "doors": return "door";
    case "hardware": return "hardware";
    default: return null;
  }
}

export function readProductionLabel(value: string, origin: string) {
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin || !["/", "/production", "/production/"].includes(url.pathname)) return null;
    const params = url.searchParams;
    const projectId = params.get("project") || params.get("projectId");
    const phaseId = params.get("phase") || params.get("phaseId");
    const openingId = params.get("item") || params.get("openingId");
    const kind = productionWorkKindForLabel(params.get("kind"));
    return projectId && phaseId && openingId && kind ? { projectId, phaseId, openingId, kind } : null;
  } catch {
    return null;
  }
}
