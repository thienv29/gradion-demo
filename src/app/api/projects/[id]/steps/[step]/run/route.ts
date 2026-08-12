import { bad, json } from "@/lib/api";
import { currentUser } from "@/lib/auth";
import { beginRun, failRun, finishRun, getProject, getProjectById, logStep, resetStaleRun, saveEntityImage } from "@/lib/db";
import { runGeminiStep } from "@/lib/gemini";
import { STEPS, type Step } from "@/lib/types";

export async function POST(req: Request, { params }: { params: Promise<{ id: string; step: string }> }) {
  const user = await currentUser();
  if (!user) return bad("Unauthorized", 401);
  const { id, step: rawStep } = await params;
  if (!STEPS.includes(rawStep as Step)) return bad("Unknown step", 404);
  const step = rawStep as Step;
  if (!getProject(user.id, id)) return bad("Not found", 404);

  const { customStyle } = await req.json().catch(() => ({}));
  const existing = getProject(user.id, id);
  if (existing?.step_state === "STALE") resetStaleRun(id);
  const run = beginRun(id, step);
  if (!run.started) return json({ project: getProject(user.id, id), duplicate: true });

  logStep(id, step, "Queued Gemini work in the background.");
  void processRun(id, step, customStyle);
  return json({ project: getProject(user.id, id) });
}

async function processRun(id: string, step: Step, customStyle?: string) {
  try {
    const before = getProjectById(id)!;
    logStep(id, step, "Preparing Gemini request.");
    const out = await runGeminiStep(
      before,
      step,
      customStyle,
      (kind, entityId, img) => {
        saveEntityImage(kind, entityId, id, img.data, img.mimeType, img.interactionId);
        logStep(id, step, `Saved ${kind === "characters" ? "portrait" : "illustration"} ${entityId.slice(0, 8)}.`);
      },
      (message) => logStep(id, step, message)
    );
    logStep(id, step, "Persisting Gemini results.");
    finishRun(id, step, out);
  } catch (e) {
    failRun(id, step, e);
  }
}
