import { NextResponse } from "next/server";
import { HttpError, requireSession, type Session } from "./auth";

/** Обёртка для API: сессия, ошибки в едином формате {error}. */
export function api<C = unknown>(handler: (req: Request, ctx: C, session: Session) => Promise<unknown>, opts: { public?: boolean } = {}) {
  return async (req: Request, ctx: C) => {
    try {
      const session = opts.public ? (null as unknown as Session) : await requireSession();
      const out = await handler(req, ctx, session);
      return out instanceof Response ? out : NextResponse.json(out);
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      console.error(e);
      return NextResponse.json({ error: "Внутренняя ошибка сервера" }, { status: 500 });
    }
  };
}
export type Ctx<P> = { params: Promise<P> };
