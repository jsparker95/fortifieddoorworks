import type { TaskInput } from "./job-store";

export function usesExtractionModel(task: { kind: string; input: TaskInput }) {
  const { kind, input } = task;
  return !(
    (kind === "walls" && input.wallTableArtifact)
    || (kind === "hardware" && (input.matrixArtifact || input.hardwareTableArtifact))
    || (kind === "plan" && input.vectorArtifact)
  );
}

/** Native sections use no model budget. */
export function taskIdsWithinBudget(tasks: Array<{ task_key: string; kind: string; input: TaskInput }>, pendingByKey: Map<string,string>, paidLimit: number) {
  let paid=0;
  return tasks.flatMap(task=>{
    const id=pendingByKey.get(task.task_key);
    if(!id)return [];
    if (!usesExtractionModel(task)) return [id];
    return paid++<paidLimit?[id]:[];
  });
}
