/**
 * BoviID — модель данных цифрового паспорта КРС.
 *
 * Главный принцип: одно животное = одна строка `animals`, ключ — нормализованный ИНЖ.
 * Все события ссылаются на animals.id, а не на инвентарный номер,
 * потому что инв. № на ферме переиспользуется после выбытия (см. docs/DATA_NOTES.md).
 */
import {
  pgTable, pgEnum, serial, integer, text, varchar, date, timestamp, boolean, real, jsonb,
  index, uniqueIndex, type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", ["ZOOTECH", "VET", "OPERATOR", "MANAGER"]);
export const sexEnum = pgEnum("sex", ["F", "M"]);
export const groupEnum = pgEnum("herd_group", ["CALVES", "BULLS", "HEIFERS", "DRY", "MILKING", "QUARANTINE"]);
export const statusEnum = pgEnum("animal_status", ["IN_HERD", "SOLD", "CULLED", "DIED"]);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  login: varchar("login", { length: 64 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  fullName: text("full_name").notNull(),
  role: roleEnum("role").notNull(),
  telegramId: varchar("telegram_id", { length: 32 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const bulls = pgTable("bulls", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 32 }).notNull().unique(),
  name: text("name").notNull(),
  breed: text("breed"),
  supplier: text("supplier"),
  country: text("country"),
});

export const animals = pgTable("animals", {
  id: serial("id").primaryKey(),
  inzh: varchar("inzh", { length: 16 }).unique(), // KZT + 9 цифр
  invNo: integer("inv_no"), // текущий инв. № (история — в inventory_tags)
  name: text("name"),
  sex: sexEnum("sex").notNull(),
  breed: text("breed").notNull(),
  breedRaw: text("breed_raw"),
  birthDate: date("birth_date"),
  origin: text("origin"),
  foreignId: text("foreign_id"),
  arrivalDate: date("arrival_date"),
  damId: integer("dam_id").references((): AnyPgColumn => animals.id),
  sireId: integer("sire_id").references(() => bulls.id),
  group: groupEnum("group"),
  groupRaw: text("group_raw"),
  status: statusEnum("status").notNull().default("IN_HERD"),
  note: text("note"),
  completeness: integer("completeness").notNull().default(0),
  milkBanUntil: date("milk_ban_until"), // каренция
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [
  index("animals_status_group").on(t.status, t.group),
  index("animals_inv").on(t.invNo),
  index("animals_dam").on(t.damId),
]);

/** Кто и когда носил инвентарный номер. Нужна, чтобы журналы с инв. № привязывать по дате. */
export const inventoryTags = pgTable("inventory_tags", {
  id: serial("id").primaryKey(),
  number: integer("number").notNull(),
  animalId: integer("animal_id").notNull().references(() => animals.id, { onDelete: "cascade" }),
  fromDate: date("from_date"),
  toDate: date("to_date"),
}, (t) => [index("tags_number").on(t.number)]);

export const inseminations = pgTable("inseminations", {
  id: serial("id").primaryKey(),
  animalId: integer("animal_id").notNull().references(() => animals.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  bullId: integer("bull_id").references(() => bulls.id),
  bullRaw: text("bull_raw"),
  sexedSemen: boolean("sexed_semen").notNull().default(false),
  technician: text("technician"),
  heatMethod: text("heat_method"),
  usDate: date("us_date"),
  usResult: varchar("us_result", { length: 16 }), // PREGNANT / OPEN / null
  createdBy: integer("created_by").references(() => users.id),
}, (t) => [index("ins_animal_date").on(t.animalId, t.date)]);

export const calvings = pgTable("calvings", {
  id: serial("id").primaryKey(),
  cowId: integer("cow_id").notNull().references(() => animals.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  lactationNo: integer("lactation_no"),
  ease: text("ease"),
  calfSex: sexEnum("calf_sex"),
  calfWeight: real("calf_weight"),
  calfId: integer("calf_id").references(() => animals.id),
  calfInvNo: integer("calf_inv_no"),
  twins: boolean("twins").notNull().default(false),
  calfDied: boolean("calf_died").notNull().default(false),
  retainedPlacenta: boolean("retained_placenta").notNull().default(false),
  note: text("note"),
  createdBy: integer("created_by").references(() => users.id),
}, (t) => [index("calv_cow_date").on(t.cowId, t.date)]);

export const milkTests = pgTable("milk_tests", {
  id: serial("id").primaryKey(),
  animalId: integer("animal_id").notNull().references(() => animals.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  milkKg: real("milk_kg"),
  fatPct: real("fat_pct"),
  protPct: real("prot_pct"),
  scc: integer("scc"),
  dim: integer("dim"),
  suspect: boolean("suspect").notNull().default(false),
}, (t) => [uniqueIndex("milk_animal_date").on(t.animalId, t.date)]);

export const treatments = pgTable("treatments", {
  id: serial("id").primaryKey(),
  animalId: integer("animal_id").notNull().references(() => animals.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  diagnosis: text("diagnosis").notNull(),
  diagnosisRaw: text("diagnosis_raw"),
  drug: text("drug"),
  dose: text("dose"),
  route: text("route"),
  courseDays: integer("course_days"),
  withdrawalDays: integer("withdrawal_days").notNull().default(0),
  vet: text("vet"),
  createdBy: integer("created_by").references(() => users.id),
}, (t) => [index("tr_animal_date").on(t.animalId, t.date)]);

export const vetEvents = pgTable("vet_events", {
  id: serial("id").primaryKey(),
  animalId: integer("animal_id").notNull().references(() => animals.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  kind: text("kind").notNull(),
  drug: text("drug"),
  batch: text("batch"),
  result: varchar("result", { length: 16 }), // NEG / POS / null
  createdBy: integer("created_by").references(() => users.id),
}, (t) => [index("ve_animal_date").on(t.animalId, t.date), index("ve_kind_result").on(t.kind, t.result)]);

export const movements = pgTable("movements", {
  id: serial("id").primaryKey(),
  animalId: integer("animal_id").notNull().references(() => animals.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  fromRaw: text("from_raw"),
  toRaw: text("to_raw").notNull(),
  toGroup: groupEnum("to_group"),
  reason: text("reason"),
  createdBy: integer("created_by").references(() => users.id),
}, (t) => [index("mv_animal_date").on(t.animalId, t.date)]);

export const disposals = pgTable("disposals", {
  id: serial("id").primaryKey(),
  animalId: integer("animal_id").notNull().unique().references(() => animals.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  kind: text("kind").notNull(),
  reason: text("reason"),
  weightKg: real("weight_kg"),
  actNo: text("act_no"),
});

/** Отчёт о качестве данных: всё, что импорт не смог сопоставить или счёл подозрительным. */
export const dataIssues = pgTable("data_issues", {
  id: serial("id").primaryKey(),
  animalId: integer("animal_id").references(() => animals.id, { onDelete: "cascade" }),
  sheet: text("sheet").notNull(),
  row: integer("row"),
  kind: varchar("kind", { length: 32 }).notNull(),
  severity: varchar("severity", { length: 8 }).notNull().default("warn"), // info / warn / critical
  message: text("message").notNull(),
  assignee: roleEnum("assignee"),
  resolved: boolean("resolved").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("issues_kind").on(t.resolved, t.kind)]);

/** Журнал изменений: кто, когда, что внёс. */
export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id),
  source: varchar("source", { length: 16 }).notNull().default("web"), // web / telegram / import
  at: timestamp("at").defaultNow().notNull(),
  entity: varchar("entity", { length: 32 }).notNull(),
  entityId: integer("entity_id").notNull(),
  animalId: integer("animal_id"),
  action: varchar("action", { length: 16 }).notNull(),
  summary: text("summary").notNull(),
  diff: jsonb("diff"),
}, (t) => [index("audit_animal").on(t.animalId, t.at)]);

/** Черновики событий из Telegram: ждут подтверждения кнопкой. */
export const botDrafts = pgTable("bot_drafts", {
  id: serial("id").primaryKey(),
  chatId: varchar("chat_id", { length: 32 }).notNull(),
  userId: integer("user_id").notNull().references(() => users.id),
  animalId: integer("animal_id").notNull().references(() => animals.id, { onDelete: "cascade" }),
  type: varchar("type", { length: 16 }).notNull(),
  data: jsonb("data").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
