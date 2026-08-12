import type { Project, PromptItem, Step } from "./types";

const MAX_CHARACTERS = 2;
const MAX_CHAPTERS = 1;
const ART_DIRECTION = [
  "You are the art director for a polished children's book illustration pipeline.",
  "Output concise production-ready prompts, not analysis.",
  "Keep visual continuity: same art style, lighting language, palette, camera vocabulary, and character descriptions across steps.",
  "Image safety rule: do not create visual prompts depicting children or minors. If the story centers on a child, shift the scene to adult characters, objects, locations, clues, or aftermath.",
  "Never ask for text, captions, labels, speech bubbles, watermarks, logos, split panels, collage pages, or multi-tile layouts."
].join(" ");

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
          input: `${ART_DIRECTION}\n\nThe user-selected art style is: "${customStyle}". Keep it as the visual style for all future character and scene prompts. Reply with the exact style prompt only, no markdown.`,
          previous_interaction_id,
          service_tier
        } as any)
      : await ai.interactions.create({
          model: textModel,
          input: `${ART_DIRECTION}\n\nCreate one art style prompt for this book. Requirements: 45-80 words, concrete medium, palette, lighting, camera/depth, texture, mood. Fit the story while adding one memorable visual twist. Return only the style prompt as plain text, no markdown, no heading.`,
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
      input: `${ART_DIRECTION}\n\nUsing the established style, identify up to two visually important ADULT characters only. Exclude all children and minors, even if they are protagonists. Prefer adults who can plausibly anchor later scene illustrations. For each item return: name, and a 70-110 word full-body portrait prompt. Each prompt must include age range, ethnicity/cultural cues if present in the book, face/hair, outfit, props, posture, mood, lighting, and the established art style. Describe only that adult. No markdown.`,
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
      input: `${ART_DIRECTION}\n\nCreate exactly one image-safe chapter scene prompt for a final 16:10 illustration. It must be one coherent cinematic scene, not a montage. Reuse the generated adult character references by name when they appear. Do not depict children or minors; if the chapter centers on a child, choose an adult-led moment, an important object, a location, clue discovery, or aftermath scene instead. The prompt should be 90-140 words and include setting, composition, foreground/midground/background, lighting, mood, palette, and style continuity. Return JSON with name and prompt only.`,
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
      input: imageSystem(project.style || ""),
      service_tier
    } as any);
    const images: ImageOut[] = [];
    for (const character of project.characters) {
      onLog?.(`Generating portrait for ${character.name}.`);
      last = await ai.interactions.create({
        model: imageModel,
        input: portraitPrompt(character.name, character.prompt, project.style || ""),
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
      input: scenePrompt(chapter.name, chapter.prompt, project.style || ""),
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
    const prompt = step === "PORTRAITS" ? portraitPrompt(item.name, item.prompt, project.style || "") : scenePrompt(item.name, item.prompt, project.style || "");
    const refImage = step === "ILLUSTRATIONS" ? firstReferenceImage(project) : undefined;
    if (refImage) onLog?.("Using portrait reference image for scene consistency.");
    const image = await openAiImage(prompt, base, key, model, quality, detail, size, refImage);
    const out = { ...image, interactionId: `openai-${Date.now()}` };
    images.push(out);
    onImage?.(step === "PORTRAITS" ? "characters" : "chapters", item.id, out);
  }
  return { images, imageInteractionId: images.at(-1)?.interactionId || `openai-${Date.now()}` };
}

function imageSystem(style: string) {
  return `You are generating final artwork for a book illustration app. Style: ${style}. Keep visual continuity. No text, no captions, no watermarks, no logos, no speech bubbles, no child/minor depictions.`;
}

function portraitPrompt(name: string, prompt: string, style: string) {
  return [
    `Create one full-body adult character portrait of ${name}.`,
    prompt,
    `Style: ${style}.`,
    "Clean single-character composition, 3/4 view, centered pose, visible face, outfit, and key props, coherent lighting, plain atmospheric background, no other people, no text, no watermark."
  ].join("\n");
}

function scenePrompt(name: string, prompt: string, style: string) {
  return [
    `Create one final 16:10 wide book illustration for "${name}".`,
    prompt,
    `Style: ${style}.`,
    "One coherent scene with clear foreground, midground, and background. Preserve adult character consistency if references exist. No children, no split panels, no captions, no visible text, no watermark."
  ].join("\n");
}

async function openAiImage(prompt: string, base: string, key: string, model: string, quality: string, detail: string, size: string, image?: string) {
  const res = await fetch(`${base}/images/generations`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${key}`,
      accept: "text/event-stream"
    },
    body: JSON.stringify({ model, prompt, n: 1, size, quality, background: "auto", image_detail: detail, output_format: "png", ...(image ? { image } : {}) })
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

function firstReferenceImage(project: Project) {
  const base = process.env.APP_BASE_URL || "http://localhost:3000";
  if (process.env.OPENAI_REF_IMAGE_MODE !== "single" && project.characters.filter((character) => character.image_url).length > 1) {
    return new URL(`/api/public-assets/${project.id}/contact-sheet.svg`, base).toString();
  }
  const first = project.characters.find((character) => character.image_url);
  const publicPath = first?.image_url?.replace("/api/assets/", "/api/public-assets/");
  return publicPath ? new URL(publicPath, base).toString() : undefined;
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
