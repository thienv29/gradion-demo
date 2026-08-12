import { readFileSync } from "node:fs";
import { getProjectAssetPath } from "@/lib/db";
import { currentUser } from "@/lib/auth";

export async function GET(_: Request, { params }: { params: Promise<{ projectId: string; file: string }> }) {
  const user = await currentUser();
  const { projectId, file } = await params;
  if (!user) return new Response("Not found", { status: 404 });
  const path = getProjectAssetPath(user.id, projectId, file);
  if (!path) return new Response("Not found", { status: 404 });
  return new Response(readFileSync(path));
}
