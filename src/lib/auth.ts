import { cookies } from "next/headers";
import { getUser } from "./db";

const COOKIE = "gradion_user";

export async function currentUser() {
  const id = (await cookies()).get(COOKIE)?.value;
  return id ? getUser(id) || null : null;
}

export async function setUserCookie(id: string) {
  (await cookies()).set(COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/" });
}

export async function clearUserCookie() {
  (await cookies()).delete(COOKIE);
}
