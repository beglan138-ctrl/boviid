import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { api } from "@/lib/api";
import { HttpError, setSession } from "@/lib/auth";

export const POST = api(async (req) => {
  const { login, password } = (await req.json()) as { login?: string; password?: string };
  const [u] = await db.select().from(s.users).where(eq(s.users.login, String(login ?? "")));
  if (!u || !(await bcrypt.compare(String(password ?? ""), u.passwordHash))) throw new HttpError(401, "Неверный логин или пароль");
  await setSession({ uid: u.id, role: u.role, name: u.fullName, login: u.login });
  return { ok: true, role: u.role, name: u.fullName };
}, { public: true });
