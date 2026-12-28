/** Uploads and read-only previews must never implicitly start paid processing. */
export function hasExplicitExtractionRequest(value: unknown): boolean {
  return typeof value === "object" && value !== null
    && (value as Record<string, unknown>).startRequested === true;
}

export type ExtractionWriteMode = "add" | "replace";

export function isExtractionWriteMode(value: unknown): value is ExtractionWriteMode {
  return value === "add" || value === "replace";
}
