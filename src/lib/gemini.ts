import type { Project, PromptItem, Step } from "./types";

const MAX_CHARACTERS = 2;
const MAX_CHAPTERS = 1;

type ImageOut = { data: string; mimeType: string; interactionId: string };
export type StepOut =
  | { style: string; bookInteractionId: string; textInteractionId: string }
  | { characters: PromptItem[]; textInteractionId: string }
  | { chapters: PromptItem[]; textInteractionId: string }
  | { images: ImageOut[]; imageInteractionId: string };

export type Progress = (message: string) => void;
export type ImageProgress = (kind: "characters" | "chapters", id: string, image: ImageOut) => void;
export type GeminiRunner = (project: Project, step: Step, customStyle?: string, onImage?: ImageProgress, onLog?: Progress) => Promise<StepOut>;

let injected: GeminiRunner | null = null;
export function setGeminiRunnerForTests(runner: GeminiRunner | null) {
  injected = runner;
}

export async function runGeminiStep(project: Project, step: Step, customStyle?: string, onImage?: ImageProgress, onLog?: Progress) {
  return (injected || realGeminiStep)(project, step, customStyle, onImage, onLog);
}

async function realGeminiStep(project: Project, step: Step, customStyle?: string, onImage?: ImageProgress, onLog?: Progress): Promise<StepOut> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is missing");

  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: key } as any);
  const textModel = process.env.GEMINI_TEXT_MODEL || "gemini-3.6-flash";
  const imageModel = process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-lite-image";
  const service_tier = "standard";

  if (step === "STYLE") {
    onLog?.("Uploading book text to Gemini Files API.");
    const bookFile = await ai.files.upload({
      file: new Blob([project.book_text], { type: "text/plain" }),
      config: { mimeType: "text/plain", displayName: `${project.title}.txt` }
    } as any);
    onLog?.("Starting book context interaction.");
    const bookInteraction = await ai.interactions.create({
      model: textModel,
      input: [
        { type: "text", text: "Here's a book, to illustrate using Nano Banana. Don't say anything for now, instructions will follow." },
        { type: "document", uri: bookFile.uri }
      ],
      service_tier
    } as any);
    const previous_interaction_id = bookInteraction.id;
    onLog?.(customStyle ? "Registering user-supplied style." : "Asking Gemini to propose an art style.");
    const styleInteraction = customStyle
      ? await ai.interactions.create({
          model: textModel,
          input: `The art style will be:"${customStyle}". Keep that in mind when generating future prompts. Keep quiet for now, instructions will follow.`,
          previous_interaction_id,
          service_tier
        } as any)
      : await ai.interactions.create({
          model: textModel,
          input: "Can you define an art style that would fit the story but with a twist? Just give us the prompt for the art style that will be added to the future prompts.",
          previous_interaction_id,
          service_tier
        } as any);
    return {
      style: customStyle || outputText(styleInteraction),
      bookInteractionId: bookInteraction.id || "",
      textInteractionId: styleInteraction.id
    };
  }

  if (step === "CHARACTERS") {
    onLog?.("Asking Gemini for adult character prompts as JSON.");
    const interaction = await ai.interactions.create({
      model: textModel,
      input: "Identify the main adult characters only. Exclude all children and minors, even if they are protagonists. Return image-safe visual reference prompts for up to two adult characters who can later appear in illustrations. Each prompt should be at least 50 words and must describe only that adult character.",
      previous_interaction_id: project.text_interaction_id || project.book_interaction_id || undefined,
      response_format: jsonArrayFormat(),
      service_tier
    } as any);
    return { characters: parseItems(outputText(interaction)).slice(0, MAX_CHARACTERS), textInteractionId: interaction.id };
  }

  if (step === "CHAPTERS") {
    onLog?.("Asking Gemini for chapter illustration prompts as JSON.");
    const interaction = await ai.interactions.create({
      model: textModel,
      input: "Create one image-safe chapter illustration prompt. It must be a single wide scene, not a multi-tiled page. It must reuse the adult character references already generated when they appear. Do not depict children or minors; if the source chapter centers on a child, choose an adult-led moment, a clue/object/environment scene, or an aftermath scene instead. Return JSON with name and prompt.",
      previous_interaction_id: project.text_interaction_id || project.book_interaction_id || undefined,
      response_format: jsonArrayFormat(),
      service_tier
    } as any);
    return { chapters: parseItems(outputText(interaction)).slice(0, MAX_CHAPTERS), textInteractionId: interaction.id };
  }

  if (step === "PORTRAITS") {
    if (process.env.IMAGE_PROVIDER === "openai") return runOpenAiImages(project, "PORTRAITS", onImage, onLog);
    onLog?.("Starting image-generation context for portraits.");
    let last = await ai.interactions.create({
      model: imageModel,
      input: `Generate portrait images for this book. Follow this style: "${project.style}". Keep characters consistent. No text, no captions.`,
      service_tier
    } as any);
    const images: ImageOut[] = [];
    for (const character of project.characters) {
      onLog?.(`Generating portrait for ${character.name}.`);
      last = await ai.interactions.create({
        model: imageModel,
        input: `Create a 9:16 portrait illustration for ${character.name}: ${character.prompt}`,
        previous_interaction_id: last.id,
        service_tier
      } as any);
      images.push({ ...extractImage(last), interactionId: last.id });
      onImage?.("characters", character.id, images.at(-1)!);
    }
    return { images, imageInteractionId: last.id };
  }

  if (process.env.IMAGE_PROVIDER === "openai") return runOpenAiImages(project, "ILLUSTRATIONS", onImage, onLog);
  let last: any = { id: project.image_interaction_id };
  const images: ImageOut[] = [];
  for (const chapter of project.chapters) {
    onLog?.(`Generating chapter illustration for ${chapter.name}.`);
    last = await ai.interactions.create({
      model: imageModel,
      input: `Create a 16:10 chapter illustration using the previously generated characters: ${chapter.name}. ${chapter.prompt}`,
      previous_interaction_id: last.id,
      service_tier
    } as any);
    images.push({ ...extractImage(last), interactionId: last.id });
    onImage?.("chapters", chapter.id, images.at(-1)!);
  }
  return { images, imageInteractionId: last.id };
}

async function runOpenAiImages(project: Project, step: "PORTRAITS" | "ILLUSTRATIONS", onImage?: ImageProgress, onLog?: Progress): Promise<StepOut> {
  const base = process.env.OPENAI_IMAGE_BASE_URL || "http://localhost:20128/v1";
  const key = process.env.OPENAI_IMAGE_API_KEY;
  const model = process.env.OPENAI_IMAGE_MODEL || "cx/gpt-5.5-image";
  const quality = process.env.OPENAI_IMAGE_QUALITY || "low";
  const detail = process.env.OPENAI_IMAGE_DETAIL || "low";
  const size = process.env.OPENAI_IMAGE_SIZE || "1024x1024";
  if (!key) throw new Error("OPENAI_IMAGE_API_KEY is missing");
  const items = step === "PORTRAITS" ? project.characters : project.chapters;
  const images: ImageOut[] = [];
  for (const item of items) {
    onLog?.(`Calling ${model} for ${item.name}.`);
    const image = await openAiImage(`${project.style || ""}\n\n${item.prompt}`, base, key, model, quality, detail, size);
    const out = { ...image, interactionId: `openai-${Date.now()}` };
    images.push(out);
    onImage?.(step === "PORTRAITS" ? "characters" : "chapters", item.id, out);
  }
  return { images, imageInteractionId: images.at(-1)?.interactionId || `openai-${Date.now()}` };
}

async function openAiImage(prompt: string, base: string, key: string, model: string, quality: string, detail: string, size: string) {
  const res = await fetch(`${base}/images/generations`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${key}`,
      accept: "text/event-stream"
    },
    body: JSON.stringify({ model, prompt, n: 1, size, quality, background: "auto", image_detail: detail, output_format: "png" })
  });
  if (!res.ok) throw new Error(`Image provider failed: ${res.status} ${await res.text()}`);
  const text = await res.text();
  const matches = [...text.matchAll(/data: (\{.*\})/g)];
  for (const m of matches.reverse()) {
    const json = JSON.parse(m[1]);
    const data = json.b64_json || json.data?.[0]?.b64_json;
    if (data) return { data, mimeType: "image/png" };
  }
  throw new Error("Image provider returned no b64_json");
}

function jsonArrayFormat() {
  return {
    type: "text",
    mime_type: "application/json",
    schema: {
      type: "array",
      items: {
        type: "object",
        properties: { name: { type: "string" }, prompt: { type: "string" } },
        required: ["name", "prompt"]
      }
    }
  };
}

function outputText(interaction: any) {
  return interaction.output_text || interaction.outputText || interaction.steps?.at(-1)?.content?.[0]?.text || "";
}

function parseItems(text: string): PromptItem[] {
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) throw new Error("Gemini returned non-array JSON");
  return parsed.filter((x) => x && typeof x.name === "string" && typeof x.prompt === "string");
}

function extractImage(interaction: any) {
  const direct = interaction.output_image || interaction.outputImage;
  if (direct?.data) return { data: direct.data, mimeType: direct.mime_type || direct.mimeType || "image/png" };
  for (const step of [...(interaction.steps || [])].reverse()) {
    for (const c of [...(step.content || [])].reverse()) {
      if (c.type === "image" && c.data) return { data: c.data, mimeType: c.mime_type || c.mimeType || "image/png" };
    }
  }
  throw new Error("Gemini returned no image");
}
