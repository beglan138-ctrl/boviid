/**
 * Роли и права. «Каждый вносит и видит данные в пределах своей работы».
 */
export type Role = "ZOOTECH" | "VET" | "OPERATOR" | "MANAGER";

export const ROLE_LABEL: Record<Role, string> = {
  ZOOTECH: "Зоотехник",
  VET: "Ветврач",
  OPERATOR: "Оператор",
  MANAGER: "Руководитель",
};

/** Типы событий, которые можно вносить в паспорт. */
export type EventType = "insemination" | "us_check" | "calving" | "milk" | "treatment" | "vet" | "movement" | "disposal";

export const EVENT_LABEL: Record<EventType, string> = {
  insemination: "Осеменение",
  us_check: "УЗИ на стельность",
  calving: "Отёл",
  milk: "Контрольная дойка",
  treatment: "Лечение",
  vet: "Вакцинация / исследование",
  movement: "Перевод в группу",
  disposal: "Выбытие",
};

const WRITE: Record<Role, EventType[]> = {
  ZOOTECH: ["insemination", "us_check", "calving", "movement", "disposal"],
  VET: ["treatment", "vet", "us_check"],
  OPERATOR: ["milk", "calving", "movement"],
  MANAGER: [],
};

/** Разделы паспорта, которые роль видит. */
export type Section = "identity" | "pedigree" | "reproduction" | "milk" | "health" | "vet" | "movements" | "disposal" | "audit" | "issues";
const VIEW: Record<Role, Section[]> = {
  ZOOTECH: ["identity", "pedigree", "reproduction", "milk", "health", "vet", "movements", "disposal", "audit", "issues"],
  VET: ["identity", "pedigree", "reproduction", "milk", "health", "vet", "movements", "disposal", "issues"],
  OPERATOR: ["identity", "reproduction", "milk", "movements"],
  MANAGER: ["identity", "pedigree", "reproduction", "milk", "health", "vet", "movements", "disposal", "audit", "issues"],
};

export const canWrite = (role: Role, ev: EventType) => WRITE[role].includes(ev);
export const writableEvents = (role: Role) => WRITE[role];
export const canView = (role: Role, sec: Section) => VIEW[role].includes(sec);
export const canImport = (role: Role) => role === "ZOOTECH" || role === "MANAGER";
export const canResolveIssue = (role: Role, assignee: Role | null) => role === "MANAGER" || role === "ZOOTECH" || assignee === role;
