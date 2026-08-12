import type { Project } from "./types";

export const STEP_LABELS = ["Style", "Characters", "Portraits", "Chapters", "Illustrations"] as const;
export const STATUS_ORDER = ["CREATED", "STYLE_SET", "CHARACTERS_GENERATED", "PORTRAITS_GENERATED", "CHAPTERS_GENERATED", "DONE"] as const;

export function projectPill(project: Pick<Project, "status">) {
  if (project.status === "DONE") return "Done";
  if (project.status === "CREATED") return "Draft";
  return "In progress";
}

export function projectSubtitle(project: Pick<Project, "status">) {
  if (project.status === "CREATED") return "Book text saved · style not yet generated";
  if (project.status === "DONE") return "All 5 steps complete";
  return "In progress";
}

export function completedStepCount(project: Pick<Project, "status">) {
  return STATUS_ORDER.indexOf(project.status);
}
