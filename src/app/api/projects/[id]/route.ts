import { bad, json } from "@/lib/api";
import { currentUser } from "@/lib/auth";
import { getProject } from "@/lib/db";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return bad("Unauthorized", 401);
  const { id } = await params;
  const project = getProject(user.id, id);
  return project ? json({ project }) : bad("Not found", 404);
}
