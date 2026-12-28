import { statuses, type Project } from "./types";

export type ProjectStatus = {
  id: string;
  name: string;
  parent_id: string | null;
  enabled: boolean;
};

export const defaultProjectStatuses: ProjectStatus[] = [
  ...[...statuses, "Estimating", "Awarded"].map((name) => ({ id: name, name, parent_id: null, enabled: true })),
  ...[["estimate-in-progress", "In progress"], ["estimate-sent", "Sent"], ["estimate-pending", "Pending"], ["estimate-not-awarded", "Not awarded"]]
    .map(([id, name]) => ({ id, name, parent_id: "Estimating", enabled: true })),
];

export function projectStatusLabel(project: Pick<Project, "status" | "substatus_id">, entries: readonly ProjectStatus[]) {
  const parent = entries.find((entry) => entry.id === project.status);
  const child = entries.find((entry) => entry.id === project.substatus_id && entry.parent_id === project.status);
  return [parent?.name ?? project.status, child?.name].filter(Boolean).join(" / ");
}
