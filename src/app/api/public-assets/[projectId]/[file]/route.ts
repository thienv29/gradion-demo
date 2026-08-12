import { readFileSync } from "node:fs";
import { getPublicProjectAssetPath } from "@/lib/db";

export async function GET(_: Request, { params }: { params: Promise<{ projectId: string; file: string }> }) {
  const { projectId, file } = await params;
  const path = getPublicProjectAssetPath(projectId, file);
  if (!path) return new Response("Not found", { status: 404 });
  return new Response(readFileSync(path));
}
