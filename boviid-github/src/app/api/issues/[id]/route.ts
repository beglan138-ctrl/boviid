import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { api, type Ctx } from "@/lib/api";
import { HttpError } from "@/lib/auth";
import { canResolveIssue } from "@/lib/rbac";
/** PATCH {resolved: true, animalId?: number} — разобрать замечание (для «уточните номер» можно указать животное). */
export const PATCH = api<Ctx<{ id: string }>>(async (req, ctx, sess) => {
  const id = Number((await ctx.params).id);
  const body = (await req.json()) as { resolved?: boolean };
  const [i] = await db.select().from(s.dataIssues).where(eq(s.dataIssues.id, id));
  if (!i) throw new HttpError(404, "Замечание не найдено");
  if (!canResolveIssue(sess.role, i.assignee)) throw new HttpError(403, "Это замечание разбирает другая служба");
  await db.update(s.dataIssues).set({ resolved: body.resolved ?? true }).where(eq(s.dataIssues.id, id));
  await db.insert(s.auditLog).values({ userId: sess.uid, entity: "Issue", entityId: id, animalId: i.animalId, action: "RESOLVE", summary: `Разобрано замечание: ${i.message}` });
  return { ok: true };
});
