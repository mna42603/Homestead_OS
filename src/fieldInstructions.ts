import type { Task } from "./taskDomain";
export function fieldInstructions(task: Task): string {
  const instructions = task.workInstructions || task.description;
  if (task.source !== "garden" || task.userOverriddenFields.some(field => field === "description" || field === "workInstructions")) return instructions || "No additional instructions.";
  if (!instructions.includes(" for Garden plan ")) return instructions || "No additional instructions.";
  const placement = /placement [^()]*\(([^)]+)\)/.exec(instructions)?.[1];
  return `${task.title}${placement ? ` in ${placement}` : ""}. Planned for ${task.dueDate}.`;
}
