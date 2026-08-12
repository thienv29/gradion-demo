import { readFileSync } from "node:fs";
import { join } from "node:path";
import { assetRoot, getProject } from "@/lib/db";
import { currentUser } from "@/lib/auth";

export async function GET(_: Request, { params }: { params: Promise<{ projectId: string; file: string }> }) {
  const user = await currentUser();
  const { projectId, file } = await params;
  if (!user || !getProject(user.id, projectId)) return new Response("Not found", { status: 404 });
  const path = join(assetRoot, projectId, file);
  return new Response(readFileSync(path));
}
