import { readFileSync } from "node:fs";
import { getPublicCharacterAssetFiles, getPublicProjectAssetPath } from "@/lib/db";

export async function GET(_: Request, { params }: { params: Promise<{ projectId: string; file: string }> }) {
  const { projectId, file } = await params;
  if (file === "contact-sheet.svg") return contactSheet(projectId);
  const path = getPublicProjectAssetPath(projectId, file);
  if (!path) return new Response("Not found", { status: 404 });
  return new Response(readFileSync(path));
}

function contactSheet(projectId: string) {
  const base = process.env.APP_BASE_URL || "http://localhost:3000";
  const files = getPublicCharacterAssetFiles(projectId);
  if (!files.length) return new Response("Not found", { status: 404 });
  const images = files.map((file, i) => {
    const x = i * 512;
    const href = new URL(`/api/public-assets/${projectId}/${file}`, base).toString();
    return `<image href="${href}" x="${x}" y="72" width="512" height="682" preserveAspectRatio="xMidYMid slice"/><text x="${x + 256}" y="42" text-anchor="middle" font-family="Arial" font-size="28" fill="#231f20">Reference ${i + 1}</text>`;
  }).join("");
  const width = files.length * 512;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="768" viewBox="0 0 ${width} 768"><rect width="100%" height="100%" fill="#f2eee7"/>${images}</svg>`;
  return new Response(svg, { headers: { "content-type": "image/svg+xml" } });
}
