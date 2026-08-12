import { bad, json } from "@/lib/api";
import { currentUser } from "@/lib/auth";
import { createProject, listProjects } from "@/lib/db";

export async function GET() {
  const user = await currentUser();
  if (!user) return bad("Unauthorized", 401);
  return json({ projects: listProjects(user.id) });
}

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return bad("Unauthorized", 401);
  const form = await req.formData();
  const title = String(form.get("title") || "").trim();
  let text = String(form.get("bookText") || "").trim();
  const file = form.get("file");
  if (file instanceof File && file.size) {
    if (!file.name.endsWith(".txt") && file.type && !file.type.startsWith("text/")) return bad("Only .txt files are supported.");
    text = (await file.text()).trim();
  }
  if (!title || !text) return bad("Give the project a title and provide book text.");
  return json({ project: createProject(user.id, title, text) });
}
