/**
 * Внесение новых событий в паспорт (с сайта, из Telegram-бота, голосом).
 * Каждое событие: проверка прав → запись → журнал изменений → пересчёт каренции и полноты.
 */
import { z } from "zod";
import { sql, eq, and, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { canWrite, EVENT_LABEL, type EventType, type Role } from "./rbac";
import { normGroup, normDiagnosis, addDays, statusFromDisposal, matchBull } from "./normalize";
import { bullCheck } from "./queries";
import { recomputeCompleteness } from "./importer";
import { HttpError } from "./auth";

const d = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "дата в формате ГГГГ-ММ-ДД");

export const eventSchemas = {
  insemination: z.object({ date: d, bullId: z.number().int().optional(), bullRaw: z.string().optional(), sexedSemen: z.boolean().optional(), heatMethod: z.string().optional() }),
  us_check: z.object({ date: d, result: z.enum(["PREGNANT", "OPEN"]) }),
  calving: z.object({ date: d, ease: z.string().optional(), calfSex: z.enum(["F", "M"]).optional(), calfWeight: z.number().positive().max(80).optional(), calfInvNo: z.number().int().optional(), twins: z.boolean().optional(), calfDied: z.boolean().optional(), note: z.string().optional() }),
  milk: z.object({ date: d, milkKg: z.number().min(0).max(80), fatPct: z.number().optional(), protPct: z.number().optional(), scc: z.number().int().optional() }),
  treatment: z.object({ date: d, diagnosis: z.string().min(2), drug: z.string().optional(), dose: z.string().optional(), route: z.string().optional(), courseDays: z.number().int().min(1).max(60).optional(), withdrawalDays: z.number().int().min(0).max(60).default(0) }),
  vet: z.object({ date: d, kind: z.string().min(2), drug: z.string().optional(), batch: z.string().optional(), result: z.enum(["POS", "NEG"]).optional() }),
  movement: z.object({ date: d, to: z.string().min(2), reason: z.string().optional() }),
  disposal: z.object({ date: d, kind: z.string().min(2), reason: z.string().optional(), weightKg: z.number().optional(), actNo: z.string().optional() }),
} satisfies Record<EventType, z.ZodTypeAny>;

export type EventInput = { [K in EventType]: { type: K; data: z.infer<(typeof eventSchemas)[K]> } }[EventType];

export async function addEvent(animalId: number, type: EventType, raw: unknown, user: { uid: number; role: Role; name: string }, source: "web" | "telegram" = "web") {
  if (!canWrite(user.role, type)) throw new HttpError(403, `Роль не может вносить «${EVENT_LABEL[type]}»`);
  const schema = eventSchemas[type];
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const data = parsed.data as Record<string, unknown> & { date: string };

  return db.transaction(async (tx) => {
    const [a] = await tx.select().from(s.animals).where(eq(s.animals.id, animalId));
    if (!a) throw new HttpError(404, "Животное не найдено");
    if (a.status !== "IN_HERD" && type !== "disposal") throw new HttpError(409, "Животное уже выбыло из стада");
    let entityId = 0;
    let summary: string = EVENT_LABEL[type];

    switch (type) {
      case "insemination": {
        if (!data.bullId && data.bullRaw) {
          const bulls = await tx.select({ id: s.bulls.id, code: s.bulls.code, name: s.bulls.name }).from(s.bulls);
          data.bullId = matchBull(data.bullRaw, bulls) ?? undefined;
        }
        if (data.bullId) {
          const chk = await bullCheck(animalId, data.bullId as number);
          if (!chk.ok && !(raw as { force?: boolean }).force) throw new HttpError(409, chk.message);
        }
        const [r] = await tx.insert(s.inseminations).values({ animalId, date: data.date, bullId: (data.bullId as number) ?? null, bullRaw: (data.bullRaw as string) ?? null, sexedSemen: !!data.sexedSemen, heatMethod: (data.heatMethod as string) ?? null, technician: user.name, createdBy: user.uid }).returning();
        entityId = r.id; summary = `Осеменение${data.bullRaw ? `, бык ${data.bullRaw}` : ""}`; break;
      }
      case "us_check": {
        const [last] = await tx.select().from(s.inseminations).where(and(eq(s.inseminations.animalId, animalId), isNull(s.inseminations.usResult))).orderBy(sql`date DESC`).limit(1);
        if (!last) throw new HttpError(409, "Нет осеменения без результата УЗИ");
        await tx.update(s.inseminations).set({ usDate: data.date, usResult: data.result as string }).where(eq(s.inseminations.id, last.id));
        entityId = last.id; summary = `УЗИ: ${data.result === "PREGNANT" ? "стельная" : "яловая"} (осеменение ${last.date})`; break;
      }
      case "calving": {
        const [{ n }] = (await tx.execute<{ n: number }>(sql`SELECT COUNT(*)::int n FROM calvings WHERE cow_id = ${animalId}`)).rows;
        let calfId: number | null = null;
        if (!data.calfDied && data.calfSex) {
          const [calf] = await tx.insert(s.animals).values({ invNo: (data.calfInvNo as number) ?? null, sex: data.calfSex as "F" | "M", breed: a.breed, birthDate: data.date, origin: "собственного воспроизводства", damId: animalId, group: "CALVES", groupRaw: "Телята до 3 мес", status: "IN_HERD" }).returning();
          calfId = calf.id;
          if (data.calfInvNo) await tx.insert(s.inventoryTags).values({ number: data.calfInvNo as number, animalId: calf.id, fromDate: data.date });
        }
        const [r] = await tx.insert(s.calvings).values({ cowId: animalId, date: data.date, lactationNo: n + 1, ease: (data.ease as string) ?? null, calfSex: (data.calfSex as "F" | "M") ?? null, calfWeight: (data.calfWeight as number) ?? null, calfId, calfInvNo: (data.calfInvNo as number) ?? null, twins: !!data.twins, calfDied: !!data.calfDied, note: (data.note as string) ?? null, createdBy: user.uid }).returning();
        await tx.update(s.animals).set({ group: "MILKING", groupRaw: "Новотельные", updatedAt: new Date() }).where(eq(s.animals.id, animalId));
        entityId = r.id; summary = `Отёл, ${data.calfSex === "F" ? "тёлочка" : data.calfSex === "M" ? "бычок" : "телёнок"}${data.calfWeight ? ` ${data.calfWeight} кг` : ""}`; break;
      }
      case "milk": {
        const [r] = await tx.insert(s.milkTests).values({ animalId, date: data.date, milkKg: data.milkKg as number, fatPct: (data.fatPct as number) ?? null, protPct: (data.protPct as number) ?? null, scc: (data.scc as number) ?? null }).onConflictDoUpdate({ target: [s.milkTests.animalId, s.milkTests.date], set: { milkKg: data.milkKg as number } }).returning();
        entityId = r.id; summary = `Контрольная дойка ${data.milkKg} кг`; break;
      }
      case "treatment": {
        const [r] = await tx.insert(s.treatments).values({ animalId, date: data.date, diagnosis: normDiagnosis(data.diagnosis), diagnosisRaw: data.diagnosis as string, drug: (data.drug as string) ?? null, dose: (data.dose as string) ?? null, route: (data.route as string) ?? null, courseDays: (data.courseDays as number) ?? null, withdrawalDays: (data.withdrawalDays as number) ?? 0, vet: user.name, createdBy: user.uid }).returning();
        const w = (data.withdrawalDays as number) ?? 0;
        if (w > 0) {
          const until = addDays(data.date, ((data.courseDays as number) ?? 1) - 1 + w);
          if (!a.milkBanUntil || a.milkBanUntil < until) await tx.update(s.animals).set({ milkBanUntil: until }).where(eq(s.animals.id, animalId));
        }
        entityId = r.id; summary = `Лечение: ${data.diagnosis}${data.drug ? `, ${data.drug}` : ""}${w ? ` (каренция ${w} дн.)` : ""}`; break;
      }
      case "vet": {
        const [r] = await tx.insert(s.vetEvents).values({ animalId, date: data.date, kind: data.kind as string, drug: (data.drug as string) ?? null, batch: (data.batch as string) ?? null, result: (data.result as string) ?? null, createdBy: user.uid }).returning();
        if (data.result === "POS") await tx.insert(s.dataIssues).values({ animalId, sheet: "Сайт", kind: "POSITIVE_TEST", severity: "critical", assignee: "VET", message: `Положительный результат «${data.kind}» от ${data.date}` });
        entityId = r.id; summary = `${data.kind}${data.result ? `: ${data.result === "POS" ? "ПОЛОЖИТЕЛЬНО" : "отрицательно"}` : ""}`; break;
      }
      case "movement": {
        const g = normGroup(data.to);
        if (!g) throw new HttpError(400, `Неизвестная группа «${data.to}»`);
        const [r] = await tx.insert(s.movements).values({ animalId, date: data.date, fromRaw: a.groupRaw, toRaw: data.to as string, toGroup: g, reason: (data.reason as string) ?? null, createdBy: user.uid }).returning();
        await tx.update(s.animals).set({ group: g, groupRaw: data.to as string, updatedAt: new Date() }).where(eq(s.animals.id, animalId));
        entityId = r.id; summary = `Перевод: ${a.groupRaw ?? "?"} → ${data.to}`; break;
      }
      case "disposal": {
        const [r] = await tx.insert(s.disposals).values({ animalId, date: data.date, kind: data.kind as string, reason: (data.reason as string) ?? null, weightKg: (data.weightKg as number) ?? null, actNo: (data.actNo as string) ?? null }).returning();
        await tx.update(s.animals).set({ status: statusFromDisposal(data.kind), group: null, updatedAt: new Date() }).where(eq(s.animals.id, animalId));
        await tx.update(s.inventoryTags).set({ toDate: data.date }).where(and(eq(s.inventoryTags.animalId, animalId), isNull(s.inventoryTags.toDate)));
        entityId = r.id; summary = `Выбытие: ${data.kind}${data.reason ? `, ${data.reason}` : ""}`; break;
      }
    }

    await tx.insert(s.auditLog).values({ userId: user.uid, source, entity: type, entityId, animalId, action: "CREATE", summary, diff: data });
    await recomputeCompleteness(tx);
    return { ok: true, entityId, summary };
  });
}
