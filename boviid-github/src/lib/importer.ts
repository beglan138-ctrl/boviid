/**
 * Импорт 9 листов Excel фермы в единую модель.
 *
 * Порядок:
 *  1. Быки → справочник.
 *  2. Реестр → животные. Дубли ИНЖ склеиваются, кривые ИНЖ чинятся.
 *  3. Телята из «Отёлов», которых нет в реестре, заводятся как животные с пометкой.
 *  4. Строится история инвентарных номеров (кто носил номер и когда).
 *  5. Журналы с инв. № привязываются к животному по номеру И дате события.
 *  6. Пост-обработка: каренция, тревоги, полнота паспорта, задачи.
 * Всё, что не удалось сопоставить, попадает в data_issues — это отчёт о качестве данных.
 */
import * as XLSX from "xlsx";
import { sql } from "drizzle-orm";
import { db, schema as s } from "@/db";
import {
  parseDate, normInzh, isCanonicalInzh, normBreed, normGroup, normSubgroup, normSex,
  statusFromRegistry, statusFromDisposal, normDiagnosis, normVetResult, normUsResult,
  parseNum, matchBull, addDays, daysBetween, type HerdGroup, type Status,
} from "./normalize";

type Row = Record<string, unknown>;
type Issue = typeof s.dataIssues.$inferInsert;
type Role = "ZOOTECH" | "VET" | "OPERATOR" | "MANAGER";

interface DraftAnimal {
  key: number; // временный ключ до вставки
  inzh: string | null;
  invNos: number[];
  name: string | null;
  sex: "F" | "M";
  breed: string;
  breedRaw: string | null;
  birthDate: string | null;
  origin: string | null;
  foreignId: string | null;
  arrivalDate: string | null;
  damInv: number | null;
  sireRaw: string | null;
  sireId: number | null;
  group: HerdGroup | null;
  groupRaw: string | null;
  status: Status;
  note: string | null;
  disposalDate: string | null;
  fromRegistry: boolean;
  id?: number;
}

export interface ImportReport {
  sheets: Record<string, { rows: number; imported: number; skipped: number }>;
  animals: number;
  issues: Record<string, number>;
  ms: number;
}

const chunk = <T,>(arr: T[], n = 1000) => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

function readSheet(wb: XLSX.WorkBook, name: string): Row[] {
  const ws = wb.Sheets[name];
  if (!ws) throw new Error(`В файле нет листа «${name}»`);
  return XLSX.utils.sheet_to_json<Row>(ws, { defval: null, raw: true });
}

export async function importWorkbook(buf: ArrayBuffer | Buffer, opts: { userId?: number; today?: string } = {}): Promise<ImportReport> {
  const t0 = Date.now();
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const wb = XLSX.read(buf, { cellDates: true });
  const issues: Issue[] = [];
  const report: ImportReport = { sheets: {}, animals: 0, issues: {}, ms: 0 };
  const issue = (sheet: string, row: number | null, kind: string, message: string, severity: "info" | "warn" | "critical" = "warn", assignee: Role | null = "ZOOTECH", animalKey?: number) =>
    issues.push({ sheet, row, kind, message, severity, assignee, animalId: animalKey as unknown as number });
  const stat = (name: string, rows: number) => (report.sheets[name] = { rows, imported: 0, skipped: 0 });

  // ---------- 1. Быки ----------
  const bullRows = readSheet(wb, "Быки");
  stat("Быки", bullRows.length);
  const bullDrafts = bullRows
    .filter((r) => r["Код"])
    .map((r) => ({ code: String(r["Код"]).trim(), name: String(r["Кличка"] ?? "").trim(), breed: (r["Порода"] as string) ?? null, supplier: (r["Поставщик"] as string) ?? null, country: (r["Страна"] as string) ?? null }));

  // ---------- 2. Реестр ----------
  const reg = readSheet(wb, "Реестр");
  stat("Реестр", reg.length);
  const drafts: DraftAnimal[] = [];
  const byInzh = new Map<string, DraftAnimal>();
  let key = 0;
  reg.forEach((r, i) => {
    const row = i + 2;
    const inv = parseNum(r["Инв. №"]);
    const rawInzh = r["ИНЖ"];
    const inzh = normInzh(rawInzh);
    if (rawInzh == null) issue("Реестр", row, "MISSING_INZH", `Инв. № ${inv}: нет ИНЖ (ушной бирки) в реестре`, "warn");
    else if (!inzh) issue("Реестр", row, "BAD_INZH", `Инв. № ${inv}: ИНЖ «${rawInzh}» не распознан`, "warn");
    else if (!isCanonicalInzh(rawInzh)) issue("Реестр", row, "FIXED_INZH", `Инв. № ${inv}: ИНЖ «${rawInzh}» приведён к ${inzh}`, "info", null);

    if (inzh && byInzh.has(inzh)) {
      const a = byInzh.get(inzh)!;
      if (inv != null && !a.invNos.includes(inv)) a.invNos.push(inv);
      issue("Реестр", row, "DUP_INZH", `ИНЖ ${inzh} записан дважды (инв. № ${a.invNos.join(" и ")}) — объединено в одно животное${r["Примечание"] ? `, пометка «${r["Примечание"]}»` : ""}`, "warn");
      return;
    }
    const d: DraftAnimal = {
      key: ++key,
      inzh,
      invNos: inv != null ? [inv] : [],
      name: (r["Кличка"] as string) ?? null,
      sex: normSex(r["Пол"]) ?? "F",
      breed: normBreed(r["Порода"]),
      breedRaw: (r["Порода"] as string) ?? null,
      birthDate: parseDate(r["Дата рождения"]),
      origin: (r["Происхождение"] as string) ?? null,
      foreignId: (r["Номер страны происхождения"] as string) ?? null,
      arrivalDate: parseDate(r["Дата поступления"]),
      damInv: parseNum(r["Мать"]),
      sireRaw: (r["Отец"] as string) ?? null,
      sireId: null,
      group: normGroup(r["Группа"]),
      groupRaw: normSubgroup(r["Группа"]),
      status: statusFromRegistry(r["Статус"]),
      note: (r["Примечание"] as string) ?? null,
      disposalDate: null,
      fromRegistry: true,
    };
    if (!d.birthDate && r["Дата рождения"]) issue("Реестр", row, "BAD_DATE", `Инв. № ${inv}: дата рождения «${r["Дата рождения"]}» не распознана`);
    if (d.status === "IN_HERD" && !d.group) issue("Реестр", row, "NO_GROUP", `Инв. № ${inv}: в стаде, но группа не указана`);
    drafts.push(d);
    if (inzh) byInzh.set(inzh, d);
  });

  // ---------- Выбытие (нужно до истории номеров) ----------
  const disp = readSheet(wb, "Выбытие");
  stat("Выбытие", disp.length);
  type DispDraft = { animal: DraftAnimal; date: string; kind: string; reason: string | null; weightKg: number | null; actNo: string | null };
  const dispDrafts: DispDraft[] = [];
  const pendingDispByInv: { inv: number; row: number; r: Row; date: string }[] = [];
  disp.forEach((r, i) => {
    const row = i + 2;
    const date = parseDate(r["Дата"]);
    if (!date) { issue("Выбытие", row, "BAD_DATE", `Дата «${r["Дата"]}» не распознана`); report.sheets["Выбытие"].skipped++; return; }
    const inzh = normInzh(r["ИНЖ"]);
    const a = inzh ? byInzh.get(inzh) : undefined;
    if (!a) { const inv = parseNum(r["Инв. №"]); if (inv != null) pendingDispByInv.push({ inv, row, r, date }); else { issue("Выбытие", row, "UNKNOWN_ANIMAL", `Акт ${r["Акт №"]}: животное не найдено`); report.sheets["Выбытие"].skipped++; } return; }
    applyDisposal(a, r, date, row);
  });
  function applyDisposal(a: DraftAnimal, r: Row, date: string, row: number) {
    const prev = dispDrafts.find((x) => x.animal === a);
    if (prev) {
      issue("Выбытие", row, "DUP_DISPOSAL", `${a.inzh ?? "инв. " + a.invNos[0]}: второй акт выбытия ${r["Акт №"]} от ${date}, уже есть акт ${prev.actNo} от ${prev.date}`, "warn", "MANAGER", a.key);
      report.sheets["Выбытие"].skipped++;
      return;
    }
    const st = statusFromDisposal(r["Вид выбытия"]);
    if (a.status === "IN_HERD") issue("Выбытие", row, "STATUS_CONFLICT", `${a.inzh ?? "Инв. " + a.invNos[0]}: в реестре «в стаде», но есть акт выбытия ${r["Акт №"]} от ${date} (${r["Вид выбытия"]}). Статус исправлен по акту.`, "critical", "ZOOTECH", a.key);
    a.status = st;
    a.disposalDate = date;
    a.group = null;
    dispDrafts.push({ animal: a, date, kind: String(r["Вид выбытия"] ?? ""), reason: (r["Причина"] as string) ?? null, weightKg: parseNum(r["Живой вес, кг"]), actNo: r["Акт №"] != null ? String(r["Акт №"]) : null });
    report.sheets["Выбытие"].imported++;
  }

  // ---------- 3. Телята из «Отёлов» ----------
  const calv = readSheet(wb, "Отёлы");
  stat("Отёлы", calv.length);
  const regByInv = new Map<number, DraftAnimal[]>();
  for (const d of drafts) for (const n of d.invNos) regByInv.set(n, [...(regByInv.get(n) ?? []), d]);
  const calfOf = new Map<number, DraftAnimal>(); // индекс строки → телёнок
  calv.forEach((r, i) => {
    const date = parseDate(r["Дата отёла"]);
    const calfInv = parseNum(r["Инв. № телёнка"]);
    if (!date || calfInv == null) return;
    const near = (regByInv.get(calfInv) ?? []).find((d) => d.birthDate && Math.abs(daysBetween(d.birthDate, date)) <= 5);
    if (near) { calfOf.set(i, near); return; }
    const note = String(r["Примечание"] ?? "");
    const d: DraftAnimal = {
      key: ++key, inzh: null, invNos: [calfInv], name: null, sex: normSex(r["Пол телёнка"]) ?? "F",
      breed: "Не указана", breedRaw: null, birthDate: date, origin: "собственного воспроизводства", foreignId: null, arrivalDate: null,
      damInv: parseNum(r["Инв. № коровы"]), sireRaw: null, sireId: null, group: null, groupRaw: null,
      status: note.includes("не выжил") ? "DIED" : "SOLD", note: "заведён по журналу отёлов", disposalDate: note.includes("не выжил") ? date : null, fromRegistry: false,
    };
    drafts.push(d);
    calfOf.set(i, d);
    issue("Отёлы", i + 2, "CALF_NOT_IN_REGISTRY", `Телёнок инв. № ${calfInv} от ${date} есть в журнале отёлов, но не заведён в реестр`, "info", "ZOOTECH", d.key);
  });

  // ---------- 4. История инвентарных номеров ----------
  type Tag = { number: number; animal: DraftAnimal; from: string | null; to: string | null };
  const tagsByNo = new Map<number, Tag[]>();
  for (const d of drafts) for (const n of d.invNos) {
    const from = d.fromRegistry && d.arrivalDate && d.origin && !d.origin.startsWith("собств") ? d.arrivalDate : d.birthDate;
    tagsByNo.set(n, [...(tagsByNo.get(n) ?? []), { number: n, animal: d, from, to: d.disposalDate }]);
  }
  for (const list of tagsByNo.values()) {
    list.sort((a, b) => (a.from ?? "").localeCompare(b.from ?? ""));
    for (let i = 0; i < list.length - 1; i++) if (!list[i].to && list[i + 1].from) list[i].to = addDays(list[i + 1].from!, -1);
  }
  /** Кто носил инв. № в эту дату. */
  const resolveInv = (inv: number | null, date: string | null): DraftAnimal | null => {
    if (inv == null) return null;
    const list = tagsByNo.get(inv);
    if (!list?.length) return null;
    if (list.length === 1 || !date) return list[0].animal;
    const hit = list.find((t) => (!t.from || t.from <= addDays(date, 3)) && (!t.to || date <= addDays(t.to, 3)));
    return hit?.animal ?? null;
  };

  // выбытие, найденное только по инв. №
  for (const p of pendingDispByInv) {
    const a = resolveInv(p.inv, p.date);
    if (a) applyDisposal(a, p.r, p.date, p.row);
    else { issue("Выбытие", p.row, "UNKNOWN_ANIMAL", `Инв. № ${p.inv}: не найдено животное на дату ${p.date}`); report.sheets["Выбытие"].skipped++; }
  }

  // мать и отец
  for (const d of drafts) {
    if (d.sireRaw) {
      d.sireId = matchBull(d.sireRaw, bullDrafts.map((b, i) => ({ id: i, code: b.code, name: b.name })));
      if (d.sireId == null) issue("Реестр", null, "UNKNOWN_BULL", `${d.inzh ?? d.invNos[0]}: отец «${d.sireRaw}» не найден в справочнике быков`, "warn", "ZOOTECH", d.key);
    } else if (d.fromRegistry && d.origin?.startsWith("собств")) {
      issue("Реестр", null, "NO_PEDIGREE", `${d.inzh ?? d.invNos[0]}: своё воспроизводство, но не указаны мать/отец`, "warn", "ZOOTECH", d.key);
    }
  }

  // ---------- вставка животных ----------
  await db.transaction(async (tx) => {
    await tx.execute(sql`TRUNCATE audit_log, data_issues, disposals, movements, vet_events, treatments, milk_tests, calvings, inseminations, inventory_tags, animals, bulls RESTART IDENTITY CASCADE`);
    const insertedBulls = await tx.insert(s.bulls).values(bullDrafts).returning({ id: s.bulls.id, code: s.bulls.code, name: s.bulls.name });
    report.sheets["Быки"].imported = insertedBulls.length;
    const bullList = insertedBulls;
    const bullByIdx = (i: number | null) => (i == null ? null : insertedBulls[i]?.id ?? null);

    for (const part of chunk(drafts, 500)) {
      const ids = await tx.insert(s.animals).values(part.map((d) => ({
        inzh: d.inzh, invNo: d.invNos.at(-1) ?? null, name: d.name, sex: d.sex, breed: d.breed, breedRaw: d.breedRaw,
        birthDate: d.birthDate, origin: d.origin, foreignId: d.foreignId, arrivalDate: d.arrivalDate,
        sireId: bullByIdx(d.sireId), group: d.status === "IN_HERD" ? (d.group ?? (d.sex === "M" ? "BULLS" : null)) : null,
        groupRaw: d.status === "IN_HERD" ? d.groupRaw : null, status: d.status, note: d.note,
      }))).returning({ id: s.animals.id });
      part.forEach((d, i) => (d.id = ids[i].id));
    }
    report.animals = drafts.length;
    report.sheets["Реестр"].imported = drafts.filter((d) => d.fromRegistry).length;

    // мать: инв. № матери, которую она носила в день рождения телёнка
    const damPairs: [number, number][] = [];
    for (const d of drafts) {
      if (d.damInv == null) continue;
      // иногда в колонке «Мать» записан не инв. №, а цифры ИНЖ матери
      const byDamInzh = d.damInv >= 1e8 ? byInzh.get(`KZT${d.damInv}`) : undefined;
      if (byDamInzh) issue("Реестр", null, "DAM_BY_INZH", `${d.inzh ?? d.invNos[0]}: мать записана по ИНЖ (${d.damInv}), а не по инв. № — сопоставлено`, "info", null, d.key);
      const dam = byDamInzh ?? resolveInv(d.damInv, d.birthDate);
      if (dam && dam !== d && dam.sex === "F") damPairs.push([d.id!, dam.id!]);
      else issue("Реестр", null, "UNKNOWN_DAM", `${d.inzh ?? d.invNos[0]}: мать инв. № ${d.damInv} не найдена на дату рождения ${d.birthDate}`, "warn", "ZOOTECH", d.key);
    }
    for (const part of chunk(damPairs, 1000)) {
      await tx.execute(sql`UPDATE animals a SET dam_id = v.dam FROM (VALUES ${sql.join(part.map(([c, m]) => sql`(${c}::int, ${m}::int)`), sql`, `)}) AS v(id, dam) WHERE a.id = v.id`);
    }

    const tags = [...tagsByNo.values()].flat().map((t) => ({ number: t.number, animalId: t.animal.id!, fromDate: t.from, toDate: t.to }));
    for (const part of chunk(tags)) await tx.insert(s.inventoryTags).values(part);

    const ins = async <T extends Record<string, unknown>>(table: Parameters<typeof tx.insert>[0], rows: T[]) => {
      for (const part of chunk(rows)) await tx.insert(table).values(part as never);
    };
    const unknown = (sheet: string, row: number, what: string) => {
      issue(sheet, row, "UNKNOWN_ANIMAL", what, "warn", null);
      report.sheets[sheet].skipped++;
    };

    // ---------- 5. Журналы ----------
    await ins(s.disposals, dispDrafts.map((x) => ({ animalId: x.animal.id!, date: x.date, kind: x.kind, reason: x.reason, weightKg: x.weightKg, actNo: x.actNo })));

    // Осеменения
    const insem = readSheet(wb, "Осеменения");
    stat("Осеменения", insem.length);
    const insRows: (typeof s.inseminations.$inferInsert)[] = [];
    insem.forEach((r, i) => {
      const date = parseDate(r["Дата"]);
      const inv = parseNum(r["Инв. №"]);
      const a = resolveInv(inv, date);
      if (!date) return issue("Осеменения", i + 2, "BAD_DATE", `Дата «${r["Дата"]}» не распознана`);
      if (!a) return unknown("Осеменения", i + 2, `Инв. № ${inv} на ${date}: животное не найдено`);
      const bullId = matchBull(r["Бык"], bullList);
      if (!bullId) issue("Осеменения", i + 2, "UNKNOWN_BULL", `Бык «${r["Бык"]}» не найден в справочнике`, "warn", "ZOOTECH", a.key);
      const usResult = normUsResult(r["Результат УЗИ"]);
      insRows.push({ animalId: a.id!, date, bullId, bullRaw: r["Бык"] != null ? String(r["Бык"]) : null, sexedSemen: String(r["Семя с заданным полом"] ?? "").toLowerCase() === "да", technician: (r["Техник"] as string) ?? null, heatMethod: (r["Как выявили готовность"] as string) ?? null, usDate: parseDate(r["Дата УЗИ"]), usResult });
      if (!usResult && daysBetween(date, today) > 45 && a.status === "IN_HERD") issue("Осеменения", i + 2, "NO_US", `${a.inzh ?? "инв. " + inv}: осеменение ${date}, результат УЗИ не внесён`, "warn", "ZOOTECH", a.key);
      report.sheets["Осеменения"].imported++;
    });
    await ins(s.inseminations, insRows);

    // Отёлы
    const calvRows: (typeof s.calvings.$inferInsert)[] = [];
    calv.forEach((r, i) => {
      const date = parseDate(r["Дата отёла"]);
      const inv = parseNum(r["Инв. № коровы"]);
      const a = resolveInv(inv, date);
      if (!date) return issue("Отёлы", i + 2, "BAD_DATE", `Дата «${r["Дата отёла"]}» не распознана`);
      if (!a) return unknown("Отёлы", i + 2, `Корова инв. № ${inv} на ${date}: не найдена`);
      const lact = parseNum(r["№ лактации"]);
      if (lact === 0) issue("Отёлы", i + 2, "BAD_LACTATION", `${a.inzh ?? "инв. " + inv}: отёл ${date} с номером лактации 0`, "warn", "ZOOTECH", a.key);
      const note = String(r["Примечание"] ?? "");
      const calf = calfOf.get(i);
      calvRows.push({ cowId: a.id!, date, lactationNo: lact, ease: (r["Ход отёла"] as string) ?? null, calfSex: normSex(r["Пол телёнка"]), calfWeight: parseNum(r["Вес телёнка, кг"]), calfId: calf?.id ?? null, calfInvNo: parseNum(r["Инв. № телёнка"]), twins: note.includes("двойн"), calfDied: note.includes("не выжил"), retainedPlacenta: note.includes("последа"), note: note || null });
      report.sheets["Отёлы"].imported++;
    });
    await ins(s.calvings, calvRows);

    // Контрольные дойки
    const milk = readSheet(wb, "Контрольные дойки");
    stat("Контрольные дойки", milk.length);
    const milkRows: (typeof s.milkTests.$inferInsert)[] = [];
    const seenMilk = new Set<string>();
    milk.forEach((r, i) => {
      const date = parseDate(r["Test date"]);
      const inv = parseNum(r["Animal ID"]);
      const a = resolveInv(inv, date);
      if (!date) return issue("Контрольные дойки", i + 2, "BAD_DATE", `Дата «${r["Test date"]}» не распознана`, "warn", "OPERATOR");
      if (!a) return unknown("Контрольные дойки", i + 2, `Animal ID ${inv} на ${date}: не найдено`);
      const k = `${a.id}|${date}`;
      if (seenMilk.has(k)) return issue("Контрольные дойки", i + 2, "DUP_ROW", `Повтор дойки ${a.inzh} ${date}`, "info", null);
      seenMilk.add(k);
      const kg = parseNum(r["Milk (kg)"]);
      const suspect = kg != null && (kg <= 0 || kg > 70);
      if (suspect) issue("Контрольные дойки", i + 2, "MILK_OUTLIER", `${a.inzh ?? "инв. " + inv}: удой ${kg} кг ${date} — похоже на опечатку`, "warn", "OPERATOR", a.key);
      milkRows.push({ animalId: a.id!, date, milkKg: kg, fatPct: parseNum(r["Fat (%)"]), protPct: parseNum(r["Protein (%)"]), scc: parseNum(r["SCC (x1000/ml)"]) as number | null, dim: parseNum(r["DIM"]) as number | null, suspect });
      report.sheets["Контрольные дойки"].imported++;
    });
    await ins(s.milkTests, milkRows);

    // Ветжурнал: «Животное» = инв. №, кличка или «1034 Liesl»
    const vj = readSheet(wb, "Ветжурнал");
    stat("Ветжурнал", vj.length);
    const byName = new Map<string, DraftAnimal[]>();
    for (const d of drafts) if (d.name) byName.set(d.name.toLowerCase(), [...(byName.get(d.name.toLowerCase()) ?? []), d]);
    const calvDatesByKey = new Map<number, string[]>();
    calv.forEach((r) => {
      const date = parseDate(r["Дата отёла"]);
      const cow = resolveInv(parseNum(r["Инв. № коровы"]), date);
      if (cow && date) calvDatesByKey.set(cow.key, [...(calvDatesByKey.get(cow.key) ?? []), date]);
    });
    const alive = (d: DraftAnimal, date: string) => (!d.birthDate || d.birthDate <= date) && (!d.disposalDate || date <= d.disposalDate);
    const trRows: (typeof s.treatments.$inferInsert)[] = [];
    vj.forEach((r, i) => {
      const row = i + 2;
      const date = parseDate(r["Дата"]);
      if (!date) return issue("Ветжурнал", row, "BAD_DATE", `Дата «${r["Дата"]}» не распознана`, "warn", "VET");
      const raw = r["Животное"];
      let a: DraftAnimal | null = null;
      if (typeof raw === "number") a = resolveInv(raw, date);
      else {
        const str = String(raw ?? "").trim();
        const m = str.match(/^(\d+)\s+(.+)$/);
        if (m) {
          a = resolveInv(+m[1], date);
          if (a && a.name && a.name.toLowerCase() !== m[2].toLowerCase()) issue("Ветжурнал", row, "NAME_MISMATCH", `«${str}»: у инв. № ${m[1]} кличка ${a.name}`, "warn", "VET", a.key);
        } else {
          let cands = (byName.get(str.toLowerCase()) ?? []).filter((d) => alive(d, date));
          // Умное сопоставление: послеродовые диагнозы — у коровы, которая телилась за 30 дней до записи;
          // мастит и кетоз — у коровы в лактации (был отёл до даты записи).
          if (cands.length > 1) {
            const dx = String(r["Диагноз"] ?? "").toLowerCase();
            const calvedBefore = (d: DraftAnimal, maxDays: number) => (calvDatesByKey.get(d.key) ?? []).some((cd) => cd <= date && daysBetween(cd, date) <= maxDays);
            const postpartum = /последа|эндометрит/.test(dx);
            const lact = /мастит|кетоз|гипокальц/.test(dx);
            const narrowed = cands.filter((d) => postpartum ? calvedBefore(d, 30) : lact ? calvedBefore(d, 400) : true);
            if (narrowed.length >= 1 && narrowed.length < cands.length) cands = narrowed;
          }
          if (cands.length === 1) { a = cands[0]; issue("Ветжурнал", row, "BY_NAME", `«${str}» записана по кличке — сопоставлена с ${a.inzh ?? "инв. " + a.invNos[0]} (по дате и диагнозу)`, "info", "VET", a.key); }
          else if (cands.length > 1) { issue("Ветжурнал", row, "AMBIGUOUS_NAME", `«${str}» ${date}: кличка у ${cands.length} животных (${cands.map((c) => "инв. " + c.invNos[0]).join(", ")}) — уточните номер`, "warn", "VET"); report.sheets["Ветжурнал"].skipped++; return; }
        }
      }
      if (!a) return unknown("Ветжурнал", row, `«${raw}» на ${date}: животное не найдено`);
      trRows.push({ animalId: a.id!, date, diagnosis: normDiagnosis(r["Диагноз"]), diagnosisRaw: (r["Диагноз"] as string) ?? null, drug: (r["Препарат"] as string) ?? null, dose: r["Доза"] != null ? String(r["Доза"]) : null, route: (r["Способ введения"] as string) ?? null, courseDays: parseNum(r["Курс, дн."]) as number | null, withdrawalDays: (parseNum(r["Ожидание по молоку, дн."]) ?? 0) as number, vet: (r["Ветврач"] as string) ?? null });
      report.sheets["Ветжурнал"].imported++;
    });
    await ins(s.treatments, trRows);

    // Ветмероприятия — по ИНЖ
    const vm = readSheet(wb, "Ветмероприятия");
    stat("Ветмероприятия", vm.length);
    const veRows: (typeof s.vetEvents.$inferInsert)[] = [];
    let fixedInzh = 0;
    vm.forEach((r, i) => {
      const date = parseDate(r["Дата"]);
      const inzh = normInzh(r["ИНЖ"]);
      if (!isCanonicalInzh(r["ИНЖ"]) && inzh) fixedInzh++;
      const a = inzh ? byInzh.get(inzh) ?? null : null;
      if (!date) return issue("Ветмероприятия", i + 2, "BAD_DATE", `Дата «${r["Дата"]}» не распознана`, "warn", "VET");
      if (!a) return unknown("Ветмероприятия", i + 2, `ИНЖ «${r["ИНЖ"]}» не найден в реестре`);
      const result = normVetResult(r["Результат"]);
      veRows.push({ animalId: a.id!, date, kind: String(r["Мероприятие"] ?? ""), drug: (r["Препарат / метод"] as string) ?? null, batch: r["Серия"] != null ? String(r["Серия"]) : null, result });
      if (result === "POS") {
        const inHerd = a.status === "IN_HERD";
        issue("Ветмероприятия", i + 2, "POSITIVE_TEST", `${a.inzh}: ПОЛОЖИТЕЛЬНЫЙ результат «${r["Мероприятие"]}» от ${date}${inHerd ? " — животное до сих пор в стаде!" : ""}`, inHerd ? "critical" : "info", "VET", a.key);
      }
      report.sheets["Ветмероприятия"].imported++;
    });
    if (fixedInzh) issue("Ветмероприятия", null, "FIXED_INZH", `${fixedInzh} записей с ИНЖ в нестандартном формате — приведены к KZT + 9 цифр`, "info", null);
    await ins(s.vetEvents, veRows);

    // Перемещения
    const mv = readSheet(wb, "Перемещения");
    stat("Перемещения", mv.length);
    const mvRows: (typeof s.movements.$inferInsert)[] = [];
    let mvUnknown = 0;
    mv.forEach((r, i) => {
      const date = parseDate(r["Дата"]);
      const inv = parseNum(r["Инв. №"]);
      const a = resolveInv(inv, date);
      if (!date) return issue("Перемещения", i + 2, "BAD_DATE", `Дата «${r["Дата"]}» не распознана`);
      if (!a) { mvUnknown++; report.sheets["Перемещения"].skipped++; return; }
      mvRows.push({ animalId: a.id!, date, fromRaw: normSubgroup(r["Откуда"]), toRaw: normSubgroup(r["Куда"]) ?? "?", toGroup: normGroup(r["Куда"]), reason: (r["Основание"] as string) ?? null });
      report.sheets["Перемещения"].imported++;
    });
    if (mvUnknown) issue("Перемещения", null, "UNKNOWN_ANIMAL", `${mvUnknown} перемещений по инв. номерам, которых нет ни в реестре, ни в журнале отёлов`, "warn", "ZOOTECH");
    await ins(s.movements, mvRows);

    // ---------- 6. Пост-обработка ----------
    // каренция: последний день ожидания по молоку
    await tx.execute(sql`
      UPDATE animals a SET milk_ban_until = t.until FROM (
        SELECT animal_id, MAX(date + (COALESCE(course_days,1) - 1 + withdrawal_days)) AS until
        FROM treatments WHERE withdrawal_days > 0 GROUP BY animal_id
      ) t WHERE a.id = t.animal_id`);

    // номер лактации идёт не по порядку дат отёлов (в журнале перепутали номер)
    const badOrder = await tx.execute<{ id: number; inzh: string | null; inv_no: number | null; d: string; n: number; prev: number }>(sql`
      SELECT a.id, a.inzh, a.inv_no, x.date::text d, x.lactation_no n, x.prev FROM (
        SELECT cow_id, date, lactation_no, LAG(lactation_no) OVER (PARTITION BY cow_id ORDER BY date) prev FROM calvings
      ) x JOIN animals a ON a.id = x.cow_id WHERE x.prev IS NOT NULL AND x.lactation_no <= x.prev`);
    for (const m of badOrder.rows) issues.push({ sheet: "Отёлы", row: null, kind: "LACTATION_ORDER", severity: "warn", assignee: "ZOOTECH", animalId: m.id, message: `${m.inzh ?? "инв. " + m.inv_no}: отёл ${m.d} записан как лактация ${m.n}, хотя предыдущий отёл — лактация ${m.prev}` });

    // дойные коровы без контрольной дойки в последнем месяце данных
    const lastTest = await tx.execute<{ m: string }>(sql`SELECT to_char(MAX(date), 'YYYY-MM') AS m FROM milk_tests`);
    const lastMonth = lastTest.rows[0]?.m;
    if (lastMonth) {
      const missing = await tx.execute<{ id: number; inzh: string | null; inv_no: number | null }>(sql`
        SELECT a.id, a.inzh, a.inv_no FROM animals a
        WHERE a.status = 'IN_HERD' AND a."group" = 'MILKING'
          AND NOT EXISTS (SELECT 1 FROM milk_tests m WHERE m.animal_id = a.id AND to_char(m.date,'YYYY-MM') = ${lastMonth})`);
      for (const m of missing.rows) issues.push({ sheet: "Контрольные дойки", row: null, kind: "MISSING_TEST", severity: "warn", assignee: "OPERATOR", animalId: m.id, message: `${m.inzh ?? "инв. " + m.inv_no}: дойная, но нет контрольной дойки за ${lastMonth}` });
    }

    // проставить реальные id животных в проблемах и вставить их
    const keyToId = new Map(drafts.map((d) => [d.key, d.id!]));
    const issueRows = issues.map((x) => {
      const k = x.animalId as unknown as number | undefined;
      const direct = x.kind === "MISSING_TEST" || x.kind === "LACTATION_ORDER";
      const id = direct ? (x.animalId as number) : typeof k === "number" && keyToId.has(k) ? keyToId.get(k)! : null;
      return { ...x, animalId: id };
    });
    for (const part of chunk(issueRows)) await tx.insert(s.dataIssues).values(part);

    await recomputeCompleteness(tx);
    await tx.insert(s.auditLog).values({ userId: opts.userId ?? null, source: "import", entity: "Import", entityId: 0, action: "IMPORT", summary: `Импорт Excel: ${drafts.length} животных, ${issueRows.length} замечаний` });
  });

  for (const x of issues) report.issues[x.kind] = (report.issues[x.kind] ?? 0) + 1;
  report.ms = Date.now() - t0;
  return report;
}

/**
 * Индекс полноты паспорта 0–100 для животных в стаде.
 * Баллы за: ИНЖ (15), дату рождения (10), родословную (15), группу (10),
 * прививку от ящура за 12 мес. (15), у коров с отёлами — контрольную дойку за 60 дней (20),
 * отсутствие неразобранных замечаний (15).
 */
export async function recomputeCompleteness(tx: { execute: typeof db.execute }) {
  await tx.execute(sql`
    UPDATE animals a SET completeness = LEAST(100,
        (CASE WHEN a.inzh IS NOT NULL THEN 15 ELSE 0 END)
      + (CASE WHEN a.birth_date IS NOT NULL THEN 10 ELSE 0 END)
      + (CASE WHEN a.dam_id IS NOT NULL OR a.sire_id IS NOT NULL OR a.origin NOT LIKE 'собств%' THEN 15 ELSE 0 END)
      + (CASE WHEN a."group" IS NOT NULL THEN 10 ELSE 0 END)
      + (CASE WHEN EXISTS (SELECT 1 FROM vet_events v WHERE v.animal_id = a.id AND v.kind ILIKE '%ящур%' AND v.date > (SELECT MAX(date) FROM vet_events) - 365) THEN 15 ELSE 0 END)
      + (CASE WHEN NOT EXISTS (SELECT 1 FROM calvings c WHERE c.cow_id = a.id)
               OR a."group" <> 'MILKING'
               OR EXISTS (SELECT 1 FROM milk_tests m WHERE m.animal_id = a.id AND m.date > (SELECT MAX(date) FROM milk_tests) - 60) THEN 20 ELSE 0 END)
      + (CASE WHEN NOT EXISTS (SELECT 1 FROM data_issues i WHERE i.animal_id = a.id AND NOT i.resolved AND i.severity <> 'info') THEN 15 ELSE 0 END)
    ), updated_at = now()
    WHERE a.status = 'IN_HERD'`);
}
