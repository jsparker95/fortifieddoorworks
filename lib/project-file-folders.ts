export const projectFileFolders = [
  "Plans and Specs", "Quotes", "POs and Order Forms", "Photos", "Project Compliance", "Labels",
] as const;

export type ProjectFileFolder = (typeof projectFileFolders)[number];

export type InstallerPlanPage = {
  documentId: string;
  page: number;
  sheet: string;
  revision: string;
};
