/**
 * Чтение данных: стадо, паспорт, задачи дня, потери фермы, замечания.
 * Все функции серверные; используются и страницами, и API, и Telegram-ботом.
 */
import { sql, eq, desc, and } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { canView, type Role } from "./rbac";
import { GROUP_LABEL, type HerdGroup, addDays, daysBetween } from "./normalize";

/** Дата, на которую считаем «сегодня». В демо — AS_OF (данные фермы заканчиваются в октябре 2026). */
export const asOf = () => process.env.AS_OF || new Date().toISOString().slice(0, 10);

const rows = async <T,>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];

/* ------------------------------ Стадо ------------------------------ */

export async function herdSummary() {
  const [groups, statuses, totals, issues] = await Promise.all([
    rows<{ group: HerdGroup; n: number; incomplete: number; avg_completeness: number; on_ban: number }>(sql`
      SELECT "group", COUNT(*)::int n,
             COUNT(*) FILTER (WHERE completeness < 80)::int incomplete,
             ROUND(AVG(completeness))::int avg_completeness,
             COUNT(*) FILTER (WHERE milk_ban_until >= ${asOf()})::int on_ban
      FROM animals WHERE status = 'IN_HERD' GROUP BY "group"`),
    rows<{ status: string; n: number }>(sql`SELECT status, COUNT(*)::int n FROM animals GROUP BY status`),
    rows<{ in_herd: number; incomplete: number; avg_completeness: number }>(sql`
      SELECT COUNT(*)::int in_herd, COUNT(*) FILTER (WHERE completeness < 80)::int incomplete, ROUND(AVG(completeness))::int avg_completeness
      FROM animals WHERE status = 'IN_HERD'`),
    rows<{ severity: string; n: number }>(sql`SELECT severity, COUNT(*)::int n FROM data_issues WHERE NOT resolved GROUP BY severity`),
  ]);
  const order: HerdGroup[] = ["CALVES", "BULLS", "HEIFERS", "DRY", "MILKING", "QUARANTINE"];
  return {
    asOf: asOf(),
    total: totals[0],
    groups: order.map((g) => {
      const r = groups.find((x) => x.group === g);
      return { group: g, label: GROUP_LABEL[g], count: r?.n ?? 0, incomplete: r?.incomplete ?? 0, avgCompleteness: r?.avg_completeness ?? 0, onMilkBan: r?.on_ban ?? 0 };
    }),
    statuses: Object.fromEntries(statuses.map((x) => [x.status, x.n])),
    openIssues: Object.fromEntries(issues.map((x) => [x.severity, x.n])),
  };
}

export async function listAnimals(p: { q?: string; group?: string; status?: string; incomplete?: boolean; ban?: boolean; page?: number; limit?: number }) {
  const limit = Math.min(p.limit ?? 50, 200);
  const offset = ((p.page ?? 1) - 1) * limit;
  const where = [sql`TRUE`];
  if (p.q) {
    const q = p.q.trim();
    const digits = q.replace(/\D/g, "");
    where.push(sql`(a.name ILIKE ${"%" + q + "%"} OR a.inzh ILIKE ${"%" + digits + "%"} OR a.inv_no::text = ${digits || "-"})`);
  }
  if (p.group) where.push(sql`a."group" = ${p.group}`);
  where.push(p.status ? sql`a.status = ${p.status}` : sql`a.status = 'IN_HERD'`);
  if (p.incomplete) where.push(sql`a.completeness < 80`);
  if (p.ban) where.push(sql`a.milk_ban_until >= ${asOf()}`);
  const w = sql.join(where, sql` AND `);
  const [items, total] = await Promise.all([
    rows<Record<string, unknown>>(sql`
      SELECT a.id, a.inzh, a.inv_no, a.name, a.sex, a.breed, a.birth_date, a."group", a.group_raw, a.status, a.completeness, a.milk_ban_until,
        (SELECT m.milk_kg FROM milk_tests m WHERE m.animal_id = a.id ORDER BY m.date DESC LIMIT 1) last_milk,
        (SELECT COUNT(*)::int FROM data_issues i WHERE i.animal_id = a.id AND NOT i.resolved AND i.severity <> 'info') open_issues
      FROM animals a WHERE ${w} ORDER BY a.completeness ASC, a.inv_no ASC LIMIT ${limit} OFFSET ${offset}`),
    rows<{ n: number }>(sql`SELECT COUNT(*)::int n FROM animals a WHERE ${w}`),
  ]);
  return { items, total: total[0].n, page: p.page ?? 1, limit };
}

/* ------------------------------ Паспорт ------------------------------ */

type AnimalRow = typeof s.animals.$inferSelect;

async function brief(id: number | null) {
  if (!id) return null;
  const [a] = await db.select({ id: s.animals.id, inzh: s.animals.inzh, invNo: s.animals.invNo, name: s.animals.name, damId: s.animals.damId, sireId: s.animals.sireId, birthDate: s.animals.birthDate, breed: s.animals.breed }).from(s.animals).where(eq(s.animals.id, id));
  return a ?? null;
}
async function bull(id: number | null) {
  if (!id) return null;
  const [b] = await db.select().from(s.bulls).where(eq(s.bulls.id, id));
  return b ?? null;
}

/** Лактации: удой по контрольным дойкам между отёлами, пик и оценка за 305 дней. */
function lactations(calvs: { date: string; lactationNo: number | null }[], tests: { date: string; milkKg: number | null; suspect: boolean }[]) {
  const sorted = [...calvs].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((c, i) => {
    const end = sorted[i + 1]?.date ?? "9999-12-31";
    const t = tests.filter((x) => x.date >= c.date && x.date < end && x.milkKg != null && !x.suspect).sort((a, b) => a.date.localeCompare(b.date));
    let yield305 = 0;
    for (let k = 0; k < t.length; k++) {
      const from = k === 0 ? c.date : t[k - 1].date;
      const d0 = Math.max(0, daysBetween(c.date, from)), d1 = Math.min(305, daysBetween(c.date, t[k].date));
      if (d1 > d0) yield305 += (k === 0 ? t[k].milkKg! : (t[k].milkKg! + t[k - 1].milkKg!) / 2) * (d1 - d0);
    }
    return {
      no: c.lactationNo ?? i + 1,
      calvingDate: c.date,
      tests: t.length,
      peakKg: t.length ? Math.max(...t.map((x) => x.milkKg!)) : null,
      avgKg: t.length ? Math.round((t.reduce((a, x) => a + x.milkKg!, 0) / t.length) * 10) / 10 : null,
      yieldKg: Math.round(yield305),
      curve: t.map((x) => ({ dim: daysBetween(c.date, x.date), kg: x.milkKg })),
    };
  });
}

export async function passport(id: number, role: Role) {
  const [a] = await db.select().from(s.animals).where(eq(s.animals.id, id));
  if (!a) return null;
  const v = (sec: Parameters<typeof canView>[1]) => canView(role, sec);

  const [tags, ins, calvs, milk, tr, ve, mv, disp, iss, audit, calfOf] = await Promise.all([
    db.select().from(s.inventoryTags).where(eq(s.inventoryTags.animalId, id)),
    v("reproduction") ? db.select().from(s.inseminations).where(eq(s.inseminations.animalId, id)).orderBy(desc(s.inseminations.date)) : [],
    v("reproduction") ? db.select().from(s.calvings).where(eq(s.calvings.cowId, id)).orderBy(desc(s.calvings.date)) : [],
    v("milk") ? db.select().from(s.milkTests).where(eq(s.milkTests.animalId, id)).orderBy(desc(s.milkTests.date)) : [],
    v("health") ? db.select().from(s.treatments).where(eq(s.treatments.animalId, id)).orderBy(desc(s.treatments.date)) : [],
    v("vet") ? db.select().from(s.vetEvents).where(eq(s.vetEvents.animalId, id)).orderBy(desc(s.vetEvents.date)) : [],
    v("movements") ? db.select().from(s.movements).where(eq(s.movements.animalId, id)).orderBy(desc(s.movements.date)) : [],
    v("disposal") ? db.select().from(s.disposals).where(eq(s.disposals.animalId, id)) : [],
    v("issues") ? db.select().from(s.dataIssues).where(and(eq(s.dataIssues.animalId, id), eq(s.dataIssues.resolved, false))) : [],
    v("audit") ? rows<Record<string, unknown>>(sql`SELECT l.at, l.source, l.action, l.summary, u.full_name, u.role FROM audit_log l LEFT JOIN users u ON u.id = l.user_id WHERE l.animal_id = ${id} ORDER BY l.at DESC LIMIT 100`) : [],
    db.select().from(s.calvings).where(eq(s.calvings.calfId, id)),
  ]);

  // Родословная: 3 поколения по материнской линии + отцы
  let pedigree = null;
  if (v("pedigree")) {
    const dam = await brief(a.damId);
    const damDam = await brief(dam?.damId ?? null);
    pedigree = {
      sire: await bull(a.sireId),
      dam: dam && { ...dam, sire: await bull(dam.sireId) },
      damDam: damDam && { ...damDam, sire: await bull(damDam.sireId) },
      offspring: await rows<Record<string, unknown>>(sql`SELECT id, inzh, inv_no, name, sex, birth_date, status FROM animals WHERE dam_id = ${id} ORDER BY birth_date`),
    };
  }

  const timeline = [
    ...(calfOf[0] ? [{ date: calfOf[0].date, type: "birth", title: "Рождение", detail: `${calfOf[0].ease ?? ""}${calfOf[0].calfWeight ? `, ${calfOf[0].calfWeight} кг` : ""}` }] : a.birthDate ? [{ date: a.birthDate, type: "birth", title: "Рождение", detail: a.origin ?? "" }] : []),
    ...(a.arrivalDate ? [{ date: a.arrivalDate, type: "arrival", title: "Поступление на ферму", detail: `${a.origin ?? ""} ${a.foreignId ?? ""}`.trim() }] : []),
    ...ins.map((x) => ({ date: x.date, type: "insemination", title: "Осеменение", detail: `${x.bullRaw ?? ""}${x.sexedSemen ? ", сексированное семя" : ""}${x.usResult ? ` → УЗИ ${x.usDate ?? ""}: ${x.usResult === "PREGNANT" ? "стельная" : "яловая"}` : " → УЗИ не внесено"}`, by: x.technician })),
    ...calvs.map((x) => ({ date: x.date, type: "calving", title: `Отёл (лактация ${x.lactationNo ?? "?"})`, detail: `${x.ease ?? ""}, ${x.calfSex === "F" ? "тёлочка" : x.calfSex === "M" ? "бычок" : "?"}${x.calfWeight ? ` ${x.calfWeight} кг` : ""}${x.twins ? ", двойня" : ""}${x.calfDied ? ", телёнок не выжил" : ""}`, calfId: x.calfId })),
    ...tr.map((x) => ({ date: x.date, type: "treatment", title: x.diagnosis, detail: `${x.drug ?? ""} ${x.dose ?? ""}${x.withdrawalDays ? `, молоко не сдавать ${x.withdrawalDays} дн.` : ""}`, by: x.vet })),
    ...ve.map((x) => ({ date: x.date, type: x.result === "POS" ? "alert" : "vet", title: x.kind, detail: x.result === "POS" ? "ПОЛОЖИТЕЛЬНЫЙ РЕЗУЛЬТАТ" : x.result === "NEG" ? "отрицательно" : (x.drug ?? "") })),
    ...mv.map((x) => ({ date: x.date, type: "movement", title: `Перевод: ${x.toRaw}`, detail: [x.fromRaw && `из «${x.fromRaw}»`, x.reason].filter(Boolean).join(", ") })),
    ...disp.map((x) => ({ date: x.date, type: "disposal", title: `Выбытие: ${x.kind}`, detail: `${x.reason ?? ""}${x.actNo ? `, акт ${x.actNo}` : ""}` })),
  ].sort((p, q) => q.date.localeCompare(p.date));

  const today = asOf();
  const alerts: { level: "critical" | "warn" | "info"; text: string }[] = [];
  if (a.milkBanUntil && a.milkBanUntil >= today) alerts.push({ level: "critical", text: `Каренция: молоко не сдавать до ${a.milkBanUntil}` });
  for (const x of ve) if (x.result === "POS") alerts.push({ level: "critical", text: `Положительный результат «${x.kind}» от ${x.date}` });
  const lastScc = milk.find((m) => m.scc != null);
  if (lastScc && lastScc.scc! > 400 && a.status === "IN_HERD") alerts.push({ level: "warn", text: `Соматические клетки ${lastScc.scc} тыс/мл (${lastScc.date}) — риск скрытого мастита` });

  return {
    animal: a as AnimalRow,
    role,
    sections: (["identity", "pedigree", "reproduction", "milk", "health", "vet", "movements", "disposal", "audit", "issues"] as const).filter(v),
    invHistory: tags,
    pedigree,
    alerts,
    lactations: v("milk") && v("reproduction") ? lactations(calvs, milk) : [],
    inseminations: ins, calvings: calvs, milkTests: milk, treatments: tr, vetEvents: ve, movements: mv, disposal: disp[0] ?? null,
    issues: iss, audit, timeline,
    reproStatus: v("reproduction") ? reproStatus(ins, calvs, today) : null,
  };
}

/** Текущий репродуктивный статус коровы. */
function reproStatus(ins: (typeof s.inseminations.$inferSelect)[], calvs: (typeof s.calvings.$inferSelect)[], today: string) {
  const lastCalving = calvs[0]?.date ?? null;
  const since = ins.filter((x) => !lastCalving || x.date > lastCalving);
  const preg = since.find((x) => x.usResult === "PREGNANT");
  const expectedCalving = preg ? addDays(preg.date, 280) : null;
  return {
    lastCalving,
    daysInMilk: lastCalving ? daysBetween(lastCalving, today) : null,
    inseminationsThisLactation: since.length,
    pregnant: !!preg,
    conceptionDate: preg?.date ?? null,
    expectedCalving,
    dryOffDate: expectedCalving ? addDays(expectedCalving, -60) : null,
    daysOpen: preg && lastCalving ? daysBetween(lastCalving, preg.date) : null,
  };
}

/* ------------------------------ Задачи дня ------------------------------ */

export interface Task { kind: string; role: Role; priority: 1 | 2 | 3; title: string; animalId: number; label: string; due?: string }

export async function tasks(role?: Role) {
  const t = asOf();
  const out: Task[] = [];
  const lbl = (r: { inv_no: number | null; inzh: string | null; name: string | null }) => `№${r.inv_no ?? "?"}${r.name ? ` ${r.name}` : ""}`;
  type R = { id: number; inv_no: number | null; inzh: string | null; name: string | null; d: string | null; x: number | null };

  // ЧП: положительный анализ, животное в стаде
  for (const r of await rows<R>(sql`SELECT DISTINCT ON (a.id) a.id, a.inv_no, a.inzh, a.name, v.date::text d, NULL::int x FROM vet_events v JOIN animals a ON a.id = v.animal_id WHERE v.result = 'POS' AND a.status = 'IN_HERD' ORDER BY a.id, v.date DESC`))
    out.push({ kind: "POSITIVE_IN_HERD", role: "VET", priority: 1, animalId: r.id, label: lbl(r), title: `Положительный анализ от ${r.d}, животное в стаде — изолировать и решить вопрос` });

  // Каренция: молоко не сдавать
  for (const r of await rows<R>(sql`SELECT id, inv_no, inzh, name, milk_ban_until::text d, NULL::int x FROM animals WHERE status = 'IN_HERD' AND milk_ban_until >= ${t}`))
    out.push({ kind: "MILK_BAN", role: "OPERATOR", priority: 1, animalId: r.id, label: lbl(r), title: `Молоко не сдавать до ${r.d} (каренция после лечения)`, due: r.d! });

  // УЗИ на стельность: 28–45 дней после осеменения, результата нет
  for (const r of await rows<R>(sql`SELECT a.id, a.inv_no, a.inzh, a.name, i.date::text d, NULL::int x FROM inseminations i JOIN animals a ON a.id = i.animal_id
      WHERE a.status = 'IN_HERD' AND i.us_result IS NULL AND i.date BETWEEN ${addDays(t, -60)} AND ${addDays(t, -28)}`))
    out.push({ kind: "US_DUE", role: "VET", priority: 2, animalId: r.id, label: lbl(r), title: `УЗИ на стельность (осеменена ${r.d})`, due: t });

  // Ожидаемые отёлы в ближайшие 21 день и запуск за 60 дней до отёла
  const preg = await rows<R & { grp: string }>(sql`
    SELECT a.id, a.inv_no, a.inzh, a.name, (i.date + 280)::text d, NULL::int x, a."group"::text grp
    FROM animals a JOIN LATERAL (
      SELECT i.date FROM inseminations i WHERE i.animal_id = a.id AND i.us_result = 'PREGNANT'
        AND i.date > COALESCE((SELECT MAX(c.date) FROM calvings c WHERE c.cow_id = a.id), '1900-01-01')
      ORDER BY i.date DESC LIMIT 1) i ON TRUE
    WHERE a.status = 'IN_HERD'`);
  for (const r of preg) {
    const days = daysBetween(t, r.d!);
    if (days >= -7 && days <= 21) out.push({ kind: "CALVING_SOON", role: "ZOOTECH", priority: days <= 7 ? 1 : 2, animalId: r.id, label: lbl(r), title: `Ожидаемый отёл ${r.d}${r.grp !== "DRY" ? " — перевести в профилакторий" : ""}`, due: r.d! });
    if (r.grp === "MILKING" && days <= 60 && days > 21) out.push({ kind: "DRY_OFF", role: "ZOOTECH", priority: 2, animalId: r.id, label: lbl(r), title: `Запуск (отёл ${r.d}) — перевести в сухостой`, due: addDays(r.d!, -60) });
  }

  // Повторные неудачные осеменения в этой лактации (3+)
  for (const r of await rows<R>(sql`
    SELECT a.id, a.inv_no, a.inzh, a.name, NULL d, COUNT(*)::int x FROM animals a JOIN inseminations i ON i.animal_id = a.id
    WHERE a.status = 'IN_HERD' AND a."group" = 'MILKING'
      AND i.date > COALESCE((SELECT MAX(c.date) FROM calvings c WHERE c.cow_id = a.id), '1900-01-01')
      AND NOT EXISTS (SELECT 1 FROM inseminations j WHERE j.animal_id = a.id AND j.us_result = 'PREGNANT' AND j.date > COALESCE((SELECT MAX(c.date) FROM calvings c WHERE c.cow_id = a.id), '1900-01-01'))
    GROUP BY a.id HAVING COUNT(*) >= 3`))
    out.push({ kind: "REPEAT_BREEDER", role: "ZOOTECH", priority: 2, animalId: r.id, label: lbl(r), title: `${r.x} осеменений без стельности — осмотр ветврача, решить о выбраковке` });

  // Высокие соматические клетки на последней дойке — скрытый мастит
  for (const r of await rows<R>(sql`
    SELECT a.id, a.inv_no, a.inzh, a.name, m.date::text d, m.scc x FROM animals a JOIN LATERAL (
      SELECT date, scc FROM milk_tests WHERE animal_id = a.id AND scc IS NOT NULL ORDER BY date DESC LIMIT 1) m ON TRUE
    WHERE a.status = 'IN_HERD' AND a."group" = 'MILKING' AND m.scc > 400
      AND NOT EXISTS (SELECT 1 FROM treatments t WHERE t.animal_id = a.id AND t.date >= m.date)`))
    out.push({ kind: "HIGH_SCC", role: "VET", priority: 2, animalId: r.id, label: lbl(r), title: `Соматические клетки ${r.x} тыс/мл (${r.d}) — проверить на скрытый мастит` });

  // Нет контрольной дойки
  for (const r of await rows<R>(sql`SELECT a.id, a.inv_no, a.inzh, a.name, NULL d, NULL::int x FROM data_issues i JOIN animals a ON a.id = i.animal_id WHERE i.kind = 'MISSING_TEST' AND NOT i.resolved`))
    out.push({ kind: "MISSING_TEST", role: "OPERATOR", priority: 3, animalId: r.id, label: lbl(r), title: "Нет контрольной дойки за прошлый месяц" });

  const filtered = role && role !== "MANAGER" ? out.filter((x) => x.role === role) : out;
  return filtered.sort((a, b) => a.priority - b.priority);
}

/* ------------------------------ Потери фермы ------------------------------ */

/**
 * «Что ферма теряла из-за разрозненных данных» — посчитано на истории самой фермы.
 */
export async function insights() {
  const [mastitis, positives, repro, withdrawal, issuesBySheet] = await Promise.all([
    rows<{ culled: number; with_signal: number; median_lead: number }>(sql`
      WITH culls AS (
        SELECT d.animal_id, d.date FROM disposals d WHERE d.reason ILIKE '%мастит%'
      ), sig AS (
        SELECT c.animal_id, c.date, MIN(m.date) first_high, COUNT(*) n
        FROM culls c JOIN milk_tests m ON m.animal_id = c.animal_id
        WHERE m.scc > 400 AND m.date < c.date AND m.date > c.date - 200
        GROUP BY c.animal_id, c.date
      )
      SELECT (SELECT COUNT(*) FROM culls)::int culled,
             COUNT(*) FILTER (WHERE n >= 2)::int with_signal,
             COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY date - first_high) FILTER (WHERE n >= 2), 0)::int median_lead
      FROM sig`),
    rows<{ positive: number; in_herd: number; kind: string }>(sql`
      SELECT v.kind, COUNT(DISTINCT v.animal_id)::int positive, COUNT(DISTINCT v.animal_id) FILTER (WHERE a.status = 'IN_HERD')::int in_herd
      FROM vet_events v JOIN animals a ON a.id = v.animal_id WHERE v.result = 'POS' GROUP BY v.kind`),
    rows<{ cows: number; avg_days_open: number; over150: number }>(sql`
      WITH c AS (
        SELECT c.cow_id, c.date calved, (SELECT MIN(i.date) FROM inseminations i WHERE i.animal_id = c.cow_id AND i.us_result = 'PREGNANT' AND i.date > c.date) conceived
        FROM calvings c
      )
      SELECT COUNT(*)::int cows, ROUND(AVG(conceived - calved))::int avg_days_open, COUNT(*) FILTER (WHERE conceived - calved > 150)::int over150
      FROM c WHERE conceived IS NOT NULL`),
    rows<{ treatments: number; ban_days: number; milk_kg: number }>(sql`
      SELECT COUNT(*)::int treatments, SUM(t.withdrawal_days + COALESCE(t.course_days,1) - 1)::int ban_days,
             ROUND(SUM((t.withdrawal_days + COALESCE(t.course_days,1) - 1) * COALESCE(
               (SELECT m.milk_kg FROM milk_tests m WHERE m.animal_id = t.animal_id AND m.date <= t.date AND NOT m.suspect ORDER BY m.date DESC LIMIT 1), 0)))::int milk_kg
      FROM treatments t WHERE t.withdrawal_days > 0`),
    rows<{ sheet: string; kind: string; severity: string; n: number }>(sql`SELECT sheet, kind, severity, COUNT(*)::int n FROM data_issues GROUP BY 1,2,3 ORDER BY n DESC`),
  ]);
  return {
    mastitis: mastitis[0],
    positives,
    reproduction: repro[0],
    withdrawal: withdrawal[0],
    dataQuality: issuesBySheet,
  };
}

/* ------------------------------ Замечания ------------------------------ */

export async function listIssues(p: { kind?: string; severity?: string; assignee?: Role; resolved?: boolean; page?: number }) {
  const limit = 100, offset = ((p.page ?? 1) - 1) * limit;
  const w = [sql`i.resolved = ${p.resolved ?? false}`];
  if (p.kind) w.push(sql`i.kind = ${p.kind}`);
  if (p.severity) w.push(sql`i.severity = ${p.severity}`);
  if (p.assignee) w.push(sql`(i.assignee = ${p.assignee} OR i.assignee IS NULL)`);
  const where = sql.join(w, sql` AND `);
  const [items, kinds] = await Promise.all([
    rows<Record<string, unknown>>(sql`SELECT i.*, a.inv_no, a.inzh, a.name FROM data_issues i LEFT JOIN animals a ON a.id = i.animal_id WHERE ${where}
      ORDER BY CASE i.severity WHEN 'critical' THEN 0 WHEN 'warn' THEN 1 ELSE 2 END, i.id LIMIT ${limit} OFFSET ${offset}`),
    rows<{ kind: string; severity: string; n: number }>(sql`SELECT kind, severity, COUNT(*)::int n FROM data_issues i WHERE ${where} GROUP BY 1,2 ORDER BY n DESC`),
  ]);
  return { items, kinds };
}

/** Проверка быка перед осеменением: не родственник ли он корове (отец, дед по матери, прадед). */
export async function bullCheck(animalId: number, bullId: number) {
  const chain = await rows<{ depth: number; sire_id: number | null; name: string | null }>(sql`
    WITH RECURSIVE up AS (
      SELECT id, dam_id, sire_id, name, 0 depth FROM animals WHERE id = ${animalId}
      UNION ALL
      SELECT a.id, a.dam_id, a.sire_id, a.name, up.depth + 1 FROM animals a JOIN up ON a.id = up.dam_id WHERE up.depth < 4
    ) SELECT depth, sire_id, name FROM up`);
  const hit = chain.find((c) => c.sire_id === bullId);
  const relation = ["отец", "дед по матери", "прадед по матери", "прапрадед по матери", "предок"];
  return hit
    ? { ok: false, message: `Нельзя: этот бык — ${relation[hit.depth]} коровы. Риск близкородственного скрещивания.` }
    : { ok: true, message: "Родства по известной родословной не найдено." };
}
