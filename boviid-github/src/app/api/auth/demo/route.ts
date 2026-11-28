import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema as s } from "@/db";
import { api } from "@/lib/api";
import { HttpError, setSession } from "@/lib/auth";

/** Вход в один клик для жюри: /api/auth/demo?role=VET. Отключается DEMO_MODE=0. */
export const GET = api(async (req) => {
  if (process.env.DEMO_MODE === "0") throw new HttpError(403, "Демо-вход отключён");
  const url = new URL(req.url);
  const role = url.searchParams.get("role") ?? "MANAGER";
  const [u] = await db.select().from(s.users).where(eq(s.users.login, `demo_${role.toLowerCase()}`));
  if (!u) throw new HttpError(404, "Нет демо-пользователя — запустите npm run seed");
  await setSession({ uid: u.id, role: u.role, name: u.fullName, login: u.login });
  return NextResponse.redirect(new URL(url.searchParams.get("next") ?? "/", url));
}, { public: true });
