import { cookies } from "next/headers";
import { createSessionToken, verifyToken, SESSION_COOKIE as COOKIE, type Session } from "./token";
export { verifyToken, type Session };

export async function getSession(): Promise<Session | null> {
  const c = await cookies();
  return verifyToken(c.get(COOKIE)?.value);
}

export async function setSession(s: Session) {
  const c = await cookies();
  c.set(COOKIE, await createSessionToken(s), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 7 * 86400 });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}

export const SESSION_COOKIE = COOKIE;

/** Для API: сессия или ошибка 401. */
export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) throw new HttpError(401, "Нужно войти");
  return s;
}
