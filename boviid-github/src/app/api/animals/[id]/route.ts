import { api, type Ctx } from "@/lib/api";
import { HttpError } from "@/lib/auth";
import { passport } from "@/lib/queries";
export const GET = api<Ctx<{ id: string }>>(async (_r, ctx, s) => {
  const p = await passport(Number((await ctx.params).id), s.role);
  if (!p) throw new HttpError(404, "Животное не найдено");
  return p;
});
