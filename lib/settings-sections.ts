const categories = [
  "Door brands",
  "Door materials",
  "Door cutsheets",
  "Windows",
  "Handing",
  "Fire ratings",
  "Frame brands",
  "Frame types",
  "Frame cutsheets",
  "Anchors",
  "Mounting Methods",
  "Hardware brands",
  "Hardware components",
  "Hardware Groups",
  "Standard Hardware Groups",
  "Standard Hardware Group Categories",
  "Frame modifications",
  "Door modifications",
  "Material reference",
  "Project statuses",
  "AI Prompts",
] as const;

export type SettingsCategory = (typeof categories)[number];

export const settingsCategories: readonly SettingsCategory[] = [...categories].sort(
  (a, b) => a.localeCompare(b, "en", { sensitivity: "base" }),
);

const categoryBySlug = new Map<string, SettingsCategory>(
  settingsCategories.map((category) => [
    category.toLowerCase().replaceAll(" ", "-"),
    category,
  ]),
);

export function settingsCategoryFromSearch(search: string): SettingsCategory {
  const section = new URLSearchParams(search).get("section")?.toLowerCase();
  return (section && categoryBySlug.get(section)) || "Door brands";
}

export function settingsSectionUrl(search: string, category: SettingsCategory): string {
  const params = new URLSearchParams(search);
  params.set("section", category.toLowerCase().replaceAll(" ", "-"));
  return `/settings?${params.toString()}`;
}

export const standardHardwareGroupCategories: SettingsCategory = "Standard Hardware Group Categories";
