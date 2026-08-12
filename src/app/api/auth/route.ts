import { bad, json } from "@/lib/api";
import { clearUserCookie, currentUser, setUserCookie } from "@/lib/auth";
import { upsertUser } from "@/lib/db";

export async function GET() {
  return json({ user: await currentUser() });
}

export async function POST(req: Request) {
  const { name, email } = await req.json();
  if (!name?.trim() || !email?.includes("@")) return bad("Enter your name and a valid email.");
  const user = upsertUser(name, email);
  await setUserCookie(user.id);
  return json({ user });
}

export async function DELETE() {
  await clearUserCookie();
  return json({ ok: true });
}
