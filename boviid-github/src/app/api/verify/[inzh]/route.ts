import { api, type Ctx } from "@/lib/api";
import { HttpError } from "@/lib/auth";
import { verifyPassport } from "@/lib/verify";
/** Публичная проверка паспорта по QR (для покупателя и ветконтроля): только то, что нужно для подтверждения. */
export const GET = api<Ctx<{ inzh: string }>>(async (_r, ctx) => {
  const v = await verifyPassport((await ctx.params).inzh);
  if (!v) throw new HttpError(404, "Паспорт с таким ИНЖ не найден");
  return v;
}, { public: true });
