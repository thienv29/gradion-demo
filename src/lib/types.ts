export const STEPS = ["STYLE", "CHARACTERS", "PORTRAITS", "CHAPTERS", "ILLUSTRATIONS"] as const;
export const STATUSES = ["CREATED", "STYLE_SET", "CHARACTERS_GENERATED", "PORTRAITS_GENERATED", "CHAPTERS_GENERATED", "DONE"] as const;

export type Step = (typeof STEPS)[number];
export type ProjectStatus = (typeof STATUSES)[number];
export type StepState = "IDLE" | "RUNNING" | "FAILED" | "STALE";

export type PromptItem = { name: string; prompt: string };

export type Project = {
  id: string;
  user_id: string;
  title: string;
  book_text: string;
  status: ProjectStatus;
  current_step: Step | null;
  step_state: StepState;
  step_started_at: number | null;
  step_error: string | null;
  book_interaction_id: string | null;
  text_interaction_id: string | null;
  image_interaction_id: string | null;
  style: string | null;
  created_at: number;
  updated_at: number;
  activity: StepEvent[];
  characters: Character[];
  chapters: Chapter[];
};

export type StepEvent = {
  id: string;
  step: Step | "SYSTEM";
  message: string;
  created_at: number;
};

export type Character = {
  id: string;
  name: string;
  prompt: string;
  sort_order: number;
  image_url: string | null;
  image_mime: string | null;
};

export type Chapter = Character;

export type User = {
  id: string;
  email: string;
  name: string;
};
