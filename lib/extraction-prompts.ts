export const extractionPromptDefaults = {
  walls: "Look for wall types, partition types, and assembly details. Preserve the printed partition code. Keep finished wall thickness separate from ordered frame or jamb depth.",
  doorTypes: "Preserve the architect's door type codes. HM means hollow metal, GL means glass, HM with GL is a hollow-metal leaf with a window, and AL means aluminum. Aluminum storefront assemblies are outside the usual scope. Preserve the source description and flag uncertain scope for review.",
  hardware: "Read hardware sets as reusable groups. Do not invent a group or quantity for an opening without a hardware schedule. Preserve model numbers, finishes, and any by-others notes.",
  frames: "Read opening identifiers, dimensions, frame types and documented handing. Use the names and descriptions of workspace options when selecting frame brands and matching choices. Associate walls with the actual opening across aligned views. Leave Mounting Method blank. Use the checked Standard anchor. Use 6 anchors at or below 7 feet and 8 above 7 feet. Use the opening fire rating or the linked door type rating. Follow printed hardware group assignments. Preserve frame-only openings.",
  doors: "Identify the door type and hardware set from the schedule. Distinguish paired leaves and leaf dimensions from overall opening dimensions. Do not assume architect-specific codes have the same meaning across projects.",
} as const;

export type ExtractionPromptTask = keyof typeof extractionPromptDefaults;
export type ExtractionPrompt = { task: ExtractionPromptTask; instructions: string; version: number };

export const extractionPromptLabels: Record<ExtractionPromptTask, string> = {
  walls: "Walls", doorTypes: "Door types", hardware: "Hardware", frames: "Frames", doors: "Doors",
};

export const extractionPromptTasks = Object.keys(extractionPromptDefaults) as ExtractionPromptTask[];

export function extractionPromptContext(kind: string, prompts: readonly Pick<ExtractionPrompt, "task" | "instructions">[]) {
  const tasks: ExtractionPromptTask[] = kind === "walls" ? ["walls"] : kind === "types" ? ["doorTypes"]
    : kind === "hardware" ? ["hardware"] : kind === "doors" ? ["frames", "doors"] : kind === "plan" ? ["frames"] : [];
  return tasks.map((task) => `${extractionPromptLabels[task]}: ${prompts.find((prompt) => prompt.task === task)?.instructions ?? extractionPromptDefaults[task]}`).join("\n");
}
