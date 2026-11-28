/**
 * Разбор свободной фразы в событие паспорта: «1034 отёл тёлочка 36 кило», «Зорька мастит, мастиет форте, каренция 5 дней».
 * Сначала работает собственный разборщик по правилам (без интернета и без затрат).
 * Если задан OPENAI_API_KEY и правила не справились — уточняет языковая модель.
 */
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { EventType } from "./rbac";
import { asOf } from "./queries";

export interface ParsedEvent {
  animal: { id: number; label: string } | null;
  animalQuery: string | null;
  type: EventType | null;
  data: Record<string, unknown>;
  confidence: "high" | "low";
  source: "rules" | "ai";
  missing: string[];
}

const num = (s: string) => Number(s.replace(",", "."));

function detect(text: string): { type: EventType | null; data: Record<string, unknown> } {
  const t = text.toLowerCase().replace(/ё/g, "е");
  const data: Record<string, unknown> = {};
  const kg = t.match(/(\d+[.,]?\d*)\s*(кг|кило|килограм)/);
  const days = t.match(/(\d+)\s*(дн|день|дня|суток)/);

  if (/отел|отелил|родил/.test(t)) {
    if (/телочк|телка|\bт\b/.test(t)) data.calfSex = "F";
    else if (/бычок|бычк|\bб\b/.test(t)) data.calfSex = "M";
    if (kg) data.calfWeight = num(kg[1]);
    if (/тяжел/.test(t)) data.ease = "тяжёлый"; else if (/помощ/.test(t)) data.ease = "с помощью"; else data.ease = "лёгкий";
    if (/двойн/.test(t)) data.twins = true;
    if (/не выжил|мертв|погиб/.test(t)) data.calfDied = true;
    return { type: "calving", data };
  }
  if (/узи|стельн|ялов/.test(t)) {
    data.result = /ялов|не стельн|нестельн/.test(t) ? "OPEN" : "PREGNANT";
    return { type: "us_check", data };
  }
  if (/осемен|покрыл|семя/.test(t)) {
    const b = text.match(/(?:бык[а-я]*|семенем|семя)\s+([A-Za-zА-Яа-яЁёҚқҰұҮүІіҢңӘәӨөҺһ0-9-]+)/i);
    if (b) data.bullRaw = b[1];
    if (/сексир|по полу/.test(t)) data.sexedSemen = true;
    return { type: "insemination", data };
  }
  if (/удой|надой|доил|дойк|литр/.test(t)) {
    const m = t.match(/(\d+[.,]?\d*)\s*(кг|кило|л\b|литр)?/g);
    const n = m?.map((x) => num(x)).filter((x) => x > 0 && x < 80).at(-1);
    if (n != null) data.milkKg = n;
    return { type: "milk", data };
  }
  if (/перев|в групп|в сухост|в профилакт|в родильн|в раздой|в дойн|запуск/.test(t)) {
    const g = t.match(/в\s+(сухостой|профилакторий|родильное|раздой|новотельные|госпиталь|нетели|дойное\s*\d|дойную\s*\d)/);
    data.to = g ? g[1].replace(/^./, (c) => c.toUpperCase()).replace("Дойную", "Дойное") : /запуск/.test(t) ? "Сухостой" : undefined;
    if (/запуск/.test(t)) data.reason = "запуск";
    return { type: "movement", data };
  }
  if (/вакцин|привит|исследов|туберкул|бруцелл|лейкоз|ящур/.test(t)) {
    data.kind = /ящур/.test(t) ? "Вакцинация против ящура" : /сибир/.test(t) ? "Вакцинация против сибирской язвы" : /туберкул/.test(t) ? "Туберкулинизация" : /бруцелл/.test(t) ? "Исследование на бруцеллёз" : /лейкоз/.test(t) ? "Исследование на лейкоз" : "Вакцинация";
    if (/положит|пол\./.test(t)) data.result = "POS"; else if (/отриц|отр\./.test(t)) data.result = "NEG";
    return { type: "vet", data };
  }
  if (/мастит|эндометрит|кетоз|послед|хромот|копыт|ламинит|лечен|колол|укол|антибиот/.test(t)) {
    const dx = t.match(/(мастит|эндометрит|кетоз|задержание последа|послед|хромота|ламинит|пододерматит)/);
    data.diagnosis = dx ? (dx[1] === "послед" ? "Задержание последа" : dx[1][0].toUpperCase() + dx[1].slice(1)) : "Лечение";
    const drug = text.match(/(мастиет форте|кобактан|окситоцин|метромакс|пропиленгликоль|флунекс|нитокс)/i);
    if (drug) data.drug = drug[1];
    const w = t.match(/(?:карен\w*|ожидан\w*|молоко не сдавать|не сдавать)\D{0,12}(\d+)/);
    data.withdrawalDays = w ? +w[1] : drug && /мастиет/i.test(drug[1]) ? 5 : drug && /кобактан/i.test(drug[1]) ? 1 : 0;
    if (days && !w) data.courseDays = +days[1];
    return { type: "treatment", data };
  }
  if (/продал|продаж|выбрак|пал[аи]?\b|погиб|сдох/.test(t)) {
    data.kind = /погиб|пал|сдох/.test(t) ? "гибель" : /выбрак/.test(t) ? "выбраковка (продажа)" : "продажа";
    return { type: "disposal", data };
  }
  return { type: null, data };
}

async function findAnimal(text: string): Promise<{ animal: ParsedEvent["animal"]; query: string | null }> {
  const inzh = text.match(/kz\s*t?\s*1?\s*\d{8,9}/i);
  const inv = text.match(/(?:№|номер|инв\.?)?\s*\b(\d{3,4})\b/);
  type R = { id: number; inv_no: number | null; name: string | null };
  const label = (r: R) => `№${r.inv_no}${r.name ? ` ${r.name}` : ""}`;
  if (inzh) {
    const digits = inzh[0].replace(/\D/g, "").slice(-9);
    const r = (await db.execute<R>(sql`SELECT id, inv_no, name FROM animals WHERE inzh = ${"KZT" + digits}`)).rows[0];
    if (r) return { animal: { id: r.id, label: label(r) }, query: inzh[0] };
  }
  if (inv) {
    const r = (await db.execute<R>(sql`SELECT id, inv_no, name FROM animals WHERE inv_no = ${+inv[1]} AND status = 'IN_HERD' LIMIT 1`)).rows[0];
    if (r) return { animal: { id: r.id, label: label(r) }, query: inv[1] };
  }
  const words = text.match(/[A-ZА-ЯЁ][a-zа-яё]{2,}/g) ?? [];
  for (const w of words) {
    const rs = (await db.execute<R>(sql`SELECT id, inv_no, name FROM animals WHERE lower(name) = lower(${w}) AND status = 'IN_HERD' LIMIT 2`)).rows;
    if (rs.length === 1) return { animal: { id: rs[0].id, label: label(rs[0]) }, query: w };
    if (rs.length > 1) return { animal: null, query: `${w} (несколько животных с такой кличкой — назовите номер)` };
  }
  return { animal: null, query: inv?.[1] ?? null };
}

const REQUIRED: Record<EventType, string[]> = {
  insemination: [], us_check: ["result"], calving: [], milk: ["milkKg"], treatment: ["diagnosis"], vet: ["kind"], movement: ["to"], disposal: ["kind"],
};

async function askLLM(text: string): Promise<{ type: EventType | null; data: Record<string, unknown> } | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: `Ты разбираешь записи с молочной фермы в JSON {"type": one of insemination|us_check|calving|milk|treatment|vet|movement|disposal, "data": {...}}. Поля: calving{calfSex F|M, calfWeight, ease, twins, calfDied}; us_check{result PREGNANT|OPEN}; insemination{bullRaw, sexedSemen}; milk{milkKg}; treatment{diagnosis, drug, dose, courseDays, withdrawalDays}; vet{kind, result POS|NEG}; movement{to, reason}; disposal{kind, reason}. Только JSON.` },
          { role: "user", content: text },
        ],
      }),
    });
    const j = await res.json();
    return JSON.parse(j.choices[0].message.content);
  } catch {
    return null;
  }
}

export async function parseEventText(text: string): Promise<ParsedEvent> {
  const { animal, query } = await findAnimal(text);
  let { type, data } = detect(text);
  let source: ParsedEvent["source"] = "rules";
  let missing = type ? REQUIRED[type].filter((k) => data[k] == null) : ["type"];
  if (missing.length) {
    const ai = await askLLM(text);
    if (ai?.type) { type = ai.type; data = { ...ai.data, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v != null)) }; source = "ai"; missing = REQUIRED[type].filter((k) => data[k] == null); }
  }
  data.date ??= asOf();
  return { animal, animalQuery: query, type, data, confidence: animal && type && !missing.length ? "high" : "low", source, missing };
}
