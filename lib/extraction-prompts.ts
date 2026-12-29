export const extractionPromptDefaults = {
  walls: "Look for wall types, partition types, and assembly details. Preserve the printed partition code. Keep finished wall thickness separate from ordered frame or jamb depth.",
  doorTypes: "Preserve the architect's door type codes. HM means hollow metal, GL means glass, HM with GL is a hollow-metal leaf with a window, and AL means aluminum. Aluminum storefront assemblies are outside the usual scope. Preserve the source description and flag uncertain scope for review.",
  hardware: "Read hardware sets as reusable groups. Do not invent a group or quantity for an opening without a hardware schedule. Preserve model numbers, finishes, and any by-others notes.",
  frames: "Read the opening mark, opening dimensions, wall reference and frame type from printed evidence. Preserve cased openings and window frames as frame-only when explicitly identified. Flag uncertain wall associations.",
  doors: "Identify the door type and hardware set from the schedule. Distinguish paired leaves and leaf dimensions from overall opening dimensions. Do not assume architect-specific codes have the same meaning across projects.",
} as const;

export type ExtractionPromptTask = keyof typeof extractionPromptDefaults;
export type ExtractionPrompt = { task: ExtractionPromptTask; instructions: string; version: number };

export const extractionPromptLabels: Record<ExtractionPromptTask, string> = {
  walls: "Walls", doorTypes: "Door types", hardware: "Hardware", frames: "Frames", doors: "Doors",
};

export const extractionPromptTasks = Object.keys(extractionPromptDefaults) as ExtractionPromptTask[];

const planTypeNamingRules: Partial<Record<ExtractionPromptTask, string>> = {
  walls: "Use the printed wall type label or number. Omit project and building names and drawing detail bubbles.",
  doorTypes: "Use the printed door type code (e.g. DT-2). Omit project and building names.",
};

export function extractionPromptContext(kind: string, prompts: readonly Pick<ExtractionPrompt, "task" | "instructions">[]) {
  const tasks: ExtractionPromptTask[] = kind === "walls" ? ["walls"] : kind === "types" ? ["doorTypes"]
    : kind === "hardware" ? ["hardware"] : kind === "doors" ? ["frames", "doors"] : kind === "plan" ? ["frames"] : [];
  return tasks.map((task) => {
    const instructions = prompts.find((prompt) => prompt.task === task)?.instructions ?? extractionPromptDefaults[task];
    const rule = planTypeNamingRules[task];
    return `${extractionPromptLabels[task]}: ${instructions}${rule && !instructions.includes(rule) ? `\n${rule}` : ""}`;
  }).join("\n");
}
