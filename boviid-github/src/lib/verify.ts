import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { normInzh } from "./normalize";
import { asOf } from "./queries";

/**
 * Данные для публичной проверки паспорта (QR на PDF-паспорте).
 * Отпечаток (hash) считается по ключевым записям: если кто-то подделал распечатку,
 * отпечаток на бумаге не совпадёт с отпечатком на сайте.
 */
export async function verifyPassport(rawInzh: string) {
  const inzh = normInzh(rawInzh);
  if (!inzh) return null;
  type A = { id: number; inzh: string; inv_no: number | null; name: string | null; sex: string; breed: string; birth_date: string | null; origin: string | null; foreign_id: string | null; status: string; milk_ban_until: string | null; dam: string | null; sire: string | null; sire_code: string | null };
  const a = (await db.execute<A>(sql`
    SELECT a.id, a.inzh, a.inv_no, a.name, a.sex, a.breed, a.birth_date::text, a.origin, a.foreign_id, a.status, a.milk_ban_until::text,
      d.inzh dam, b.name sire, b.code sire_code
    FROM animals a LEFT JOIN animals d ON d.id = a.dam_id LEFT JOIN bulls b ON b.id = a.sire_id WHERE a.inzh = ${inzh}`)).rows[0];
  if (!a) return null;
  const vet = (await db.execute<{ kind: string; date: string; result: string | null }>(sql`
    SELECT DISTINCT ON (kind) kind, date::text, result FROM vet_events WHERE animal_id = ${a.id} ORDER BY kind, date DESC`)).rows;
  const counts = (await db.execute<{ calvings: number; treatments: number; events: number }>(sql`
    SELECT (SELECT COUNT(*) FROM calvings WHERE cow_id = ${a.id})::int calvings,
           (SELECT COUNT(*) FROM treatments WHERE animal_id = ${a.id})::int treatments,
           (SELECT COUNT(*) FROM vet_events WHERE animal_id = ${a.id})::int events`)).rows[0];
  const payload = { ...a, id: undefined, vet, counts };
  const fingerprint = createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 16).toUpperCase();
  const today = asOf();
  return {
    inzh: a.inzh, invNo: a.inv_no, name: a.name, sex: a.sex === "F" ? "тёлка/корова" : "бычок", breed: a.breed, birthDate: a.birth_date,
    origin: a.origin, foreignId: a.foreign_id, status: a.status, dam: a.dam, sire: a.sire ? `${a.sire} (${a.sire_code})` : null,
    lastVet: vet.map((v) => ({ ...v, result: v.result === "POS" ? "положительно" : v.result === "NEG" ? "отрицательно" : null })),
    milkBan: a.milk_ban_until && a.milk_ban_until >= today ? a.milk_ban_until : null,
    healthy: !vet.some((v) => v.result === "POS"),
    counts, fingerprint, checkedAt: today,
  };
}
