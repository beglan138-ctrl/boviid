/**
 * Нормализация «грязных» значений из журналов фермы.
 * Каждая функция чистая и покрыта тестами (normalize.test.ts).
 */

export type HerdGroup = "CALVES" | "BULLS" | "HEIFERS" | "DRY" | "MILKING" | "QUARANTINE";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
};

/** Дата из Excel в ISO (YYYY-MM-DD). Понимает Date, 2022-06-07, 08.06.2022, 08.06.22, 14/07/2026. */
export function parseDate(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null;
    // xlsx с cellDates отдаёт локальную полночь — берём локальные компоненты
    return iso(v.getFullYear(), v.getMonth() + 1, v.getDate());
  }
  if (typeof v === "number") {
    // серийный номер Excel
    const ms = Math.round((v - 25569) * 86400 * 1000);
    const d = new Date(ms);
    return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/);
  if (m) {
    let y = +m[3];
    if (m[3].length === 2) y += y > 70 ? 1900 : 2000;
    return iso(y, +m[2], +m[1]);
  }
  return null;
}

/** ИНЖ к виду KZT + 9 цифр. «KZ T1 98581599», «kzt143738613», «T126346630» → KZT198581599 и т.д. */
export function normInzh(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const digits = s.replace(/^KZ/, "").replace(/^T/, "");
  if (/^\d{9}$/.test(digits)) return `KZT${digits}`;
  return null;
}

/** Был ли ИНЖ записан в правильном формате изначально. */
export const isCanonicalInzh = (v: unknown) => typeof v === "string" && /^KZT\d{9}$/.test(v.trim());

export function normBreed(v: unknown): string {
  const s = String(v ?? "").toLowerCase();
  if (s.includes("ангус") || s.includes("помесь")) return "Помесь (ангус × голштин)";
  if (s.includes("ч/п") || s.includes("черно") || s.includes("чёрно")) return "Чёрно-пёстрая";
  if (s.includes("голшт")) return "Голштинская";
  return s ? s[0].toUpperCase() + s.slice(1) : "Не указана";
}

const GROUPS: [RegExp, HerdGroup][] = [
  [/телят/i, "CALVES"],
  [/т[её]лки|случн/i, "HEIFERS"],
  [/нетел|сухост|профилакт|родильн/i, "DRY"],
  [/новотел|раздой|до[йи]н|госпит/i, "MILKING"],
  [/каранти/i, "QUARANTINE"],
];

/** Название группы с фермы → одна из 5 групп кейса. */
export function normGroup(v: unknown): HerdGroup | null {
  if (v == null || v === "") return null;
  const s = String(v);
  for (const [re, g] of GROUPS) if (re.test(s)) return g;
  return null;
}

/** Подгруппа в едином написании: «Дойная гр. 1», «дойн.1» → «Дойное 1». */
export function normSubgroup(v: unknown): string | null {
  if (v == null || v === "") return null;
  const s = String(v).trim();
  const milk = s.match(/до[йи]н[а-яё]*\.?\s*(?:гр\.?)?\s*(\d)/i);
  if (milk) return `Дойное ${milk[1]}`;
  if (/^сухостойные$/i.test(s)) return "Сухостой";
  const h = s.match(/^т[её]лки\s+6-12/i);
  if (h) return "Тёлки 6-12 мес";
  return s.replace(/^Телки/, "Тёлки");
}

export const GROUP_LABEL: Record<HerdGroup, string> = {
  CALVES: "Телята",
  BULLS: "Бычки",
  HEIFERS: "Ремонтные тёлки",
  DRY: "Нетели и сухостойные",
  MILKING: "Дойные коровы",
  QUARANTINE: "Карантин",
};

export function normSex(v: unknown): "F" | "M" | null {
  const s = String(v ?? "").trim().toLowerCase();
  if (!s) return null;
  if (s.startsWith("т") || s.startsWith("к")) return "F"; // тёлка, тёлочка, т, корова
  if (s.startsWith("б")) return "M"; // бычок, б
  return null;
}

export type Status = "IN_HERD" | "SOLD" | "CULLED" | "DIED";
export function statusFromRegistry(v: unknown): Status {
  const s = String(v ?? "").toLowerCase();
  if (s.includes("в стаде")) return "IN_HERD";
  if (s.includes("выбрак")) return "CULLED";
  if (s.includes("погиб") || s.includes("пал")) return "DIED";
  return "SOLD"; // продан(а), выбыл(а) — уточняется по листу «Выбытие»
}
export function statusFromDisposal(kind: unknown): Status {
  const s = String(kind ?? "").toLowerCase();
  if (s.includes("гибел")) return "DIED";
  if (s.includes("выбрак")) return "CULLED";
  return "SOLD";
}

export function normDiagnosis(v: unknown): string {
  const s = String(v ?? "").trim();
  const l = s.toLowerCase();
  if (l.includes("мастит")) return "Мастит";
  if (l.includes("эндометрит")) return "Эндометрит";
  if (l.includes("кетоз")) return "Кетоз";
  if (l.includes("последа")) return "Задержание последа";
  if (l.includes("пододерматит") || l.includes("язва подошвы") || l.includes("мортелларо") || l.includes("ламинит")) return "Болезни копыт";
  return s ? s[0].toUpperCase() + s.slice(1) : "Не указан";
}

/** Результат исследования: «пол.» → POS, «отр.», «отр», «-», «отрицательно» → NEG. */
export function normVetResult(v: unknown): "POS" | "NEG" | null {
  if (v == null) return null;
  const s = String(v).trim().toLowerCase();
  if (!s || s === "nan") return null;
  if (s.startsWith("пол") || s === "+") return "POS";
  if (s.startsWith("отр") || s === "-") return "NEG";
  return null;
}

export function normUsResult(v: unknown): "PREGNANT" | "OPEN" | null {
  const s = String(v ?? "").toLowerCase();
  if (s.includes("стельн")) return "PREGNANT";
  if (s.includes("ялов")) return "OPEN";
  return null;
}

/** Число из ячейки: «23,3» → 23.3. */
export function parseNum(v: unknown): number | null {
  if (v == null || v === "") return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  const n = Number(String(v).replace(",", ".").replace(/[^\d.\-]/g, ""));
  return isFinite(n) && String(v).trim() !== "" ? n : null;
}

/** Ссылка на быка в любом виде: «Gerold (276HO00961)», «276HO00961», «ҚЫРАН». */
export function matchBull(raw: unknown, bulls: { id: number; code: string; name: string }[]): number | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const up = s.toUpperCase().replace(/\s/g, "");
  for (const b of bulls) if (up.includes(b.code.toUpperCase().replace(/\s/g, ""))) return b.id;
  const low = s.toLowerCase();
  for (const b of bulls) if (low.split(/[\s(]/)[0] === b.name.toLowerCase()) return b.id;
  return null;
}

export const addDays = (isoDate: string, days: number) => {
  const d = new Date(isoDate + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
