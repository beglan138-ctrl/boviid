/**
 * Telegram-бот BoviID: ввод событий в коровнике текстом или голосом, задачи дня, быстрый паспорт.
 *
 * Команды:
 *   /login <логин> <пароль> — привязать Telegram к учётной записи (один раз)
 *   /tasks — мои задачи на сегодня
 *   /cow 1034 — коротко о корове
 *   любой текст или голосовое — «1034 отёл тёлочка 36 кило» → черновик → кнопка «Записать»
 */
import bcrypt from "bcryptjs";
import { eq, and } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { parseEventText } from "./parse";
import { addEvent } from "./events";
import { tasks, passport } from "./queries";
import { EVENT_LABEL, ROLE_LABEL, type EventType, type Role } from "./rbac";
import { HttpError } from "./auth";

const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN;
async function tg(method: string, body: Record<string, unknown>) {
  if (!TOKEN()) return null;
  const r = await fetch(`https://api.telegram.org/bot${TOKEN()}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json();
}
export const send = (chatId: string | number, text: string, extra: Record<string, unknown> = {}) => tg("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", ...extra });

const FIELD: Record<string, string> = { calfSex: "пол телёнка", calfWeight: "вес, кг", ease: "отёл", milkKg: "удой, кг", diagnosis: "диагноз", drug: "препарат", withdrawalDays: "каренция, дн.", courseDays: "курс, дн.", result: "результат", bullRaw: "бык", to: "куда", kind: "вид", date: "дата", twins: "двойня", calfDied: "телёнок не выжил", sexedSemen: "сексированное семя", reason: "причина" };
const VAL = (k: string, v: unknown) => k === "calfSex" ? (v === "F" ? "тёлочка" : "бычок") : k === "result" ? ({ PREGNANT: "стельная", OPEN: "яловая", POS: "положительно", NEG: "отрицательно" } as Record<string, string>)[String(v)] ?? v : v === true ? "да" : String(v);

async function userByChat(chatId: string) {
  const [u] = await db.select().from(s.users).where(eq(s.users.telegramId, chatId));
  return u ?? null;
}

/** Расшифровка голосового через OpenAI (если ключ задан). */
async function transcribe(fileId: string): Promise<string | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key || !TOKEN()) return null;
  const f = await tg("getFile", { file_id: fileId });
  const audio = await fetch(`https://api.telegram.org/file/bot${TOKEN()}/${f.result.file_path}`).then((r) => r.blob());
  const form = new FormData();
  form.append("file", audio, "voice.ogg");
  form.append("model", "whisper-1");
  form.append("language", "ru");
  const r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { authorization: `Bearer ${key}` }, body: form });
  return (await r.json()).text ?? null;
}

type Update = {
  message?: { chat: { id: number }; text?: string; voice?: { file_id: string } };
  callback_query?: { id: string; data: string; message: { chat: { id: number }; message_id: number } };
};

export async function handleUpdate(u: Update) {
  if (u.callback_query) return handleCallback(u.callback_query);
  const m = u.message;
  if (!m) return;
  const chatId = String(m.chat.id);
  let text = m.text?.trim() ?? "";

  if (text.startsWith("/start")) return send(chatId, "Это бот BoviID — цифровой паспорт стада.\n\nПривяжите учётную запись:\n<code>/login логин пароль</code>\n\nПотом просто пишите или говорите голосом: «1034 отёл, тёлочка, 36 кило».");
  if (text.startsWith("/login")) {
    const [, login, password] = text.split(/\s+/);
    const [user] = await db.select().from(s.users).where(eq(s.users.login, login ?? ""));
    if (!user || !(await bcrypt.compare(password ?? "", user.passwordHash))) return send(chatId, "Неверный логин или пароль.");
    await db.update(s.users).set({ telegramId: chatId }).where(eq(s.users.id, user.id));
    return send(chatId, `Готово, ${user.fullName}. Роль: ${ROLE_LABEL[user.role]}.\n/tasks — задачи на сегодня.`);
  }

  const user = await userByChat(chatId);
  if (!user) return send(chatId, "Сначала привяжите учётную запись: <code>/login логин пароль</code>");

  if (text.startsWith("/tasks")) return send(chatId, await tasksText(user.role));
  if (text.startsWith("/cow")) return send(chatId, await cowText(text.replace("/cow", "").trim(), user.role));

  if (m.voice) {
    const t = await transcribe(m.voice.file_id);
    if (!t) return send(chatId, "Голосовые пока не подключены (нужен ключ OpenAI). Напишите текстом.");
    text = t;
    await send(chatId, `🎙 Услышал: «${t}»`);
  }
  if (!text) return;

  const p = await parseEventText(text);
  if (!p.animal) return send(chatId, `Не понял, о какой корове речь${p.animalQuery ? ` (${p.animalQuery})` : ""}. Начните с инвентарного номера: «1034 …»`);
  if (!p.type) return send(chatId, `Корова ${p.animal.label}. Что с ней? Например: отёл, удой 30, мастит, перевод в сухостой.`);
  if (p.missing.length) return send(chatId, `${EVENT_LABEL[p.type]} для ${p.animal.label}: не хватает — ${p.missing.map((k) => FIELD[k] ?? k).join(", ")}.`);

  const [draft] = await db.insert(s.botDrafts).values({ chatId, userId: user.id, animalId: p.animal.id, type: p.type, data: p.data }).returning();
  const lines = Object.entries(p.data).filter(([, v]) => v != null).map(([k, v]) => `• ${FIELD[k] ?? k}: <b>${VAL(k, v)}</b>`);
  return send(chatId, `<b>${EVENT_LABEL[p.type]}</b> — корова ${p.animal.label}\n${lines.join("\n")}\n\nЗаписать?`, {
    reply_markup: { inline_keyboard: [[{ text: "✅ Записать", callback_data: `ok:${draft.id}` }, { text: "❌ Отмена", callback_data: `no:${draft.id}` }]] },
  });
}

async function handleCallback(q: NonNullable<Update["callback_query"]>) {
  const chatId = String(q.message.chat.id);
  const [action, id] = q.data.split(":");
  const [draft] = await db.select().from(s.botDrafts).where(and(eq(s.botDrafts.id, Number(id)), eq(s.botDrafts.chatId, chatId)));
  await tg("answerCallbackQuery", { callback_query_id: q.id });
  if (!draft) return send(chatId, "Черновик уже обработан.");
  await db.delete(s.botDrafts).where(eq(s.botDrafts.id, draft.id));
  if (action === "no") return tg("editMessageText", { chat_id: chatId, message_id: q.message.message_id, text: "Отменено." });
  const [user] = await db.select().from(s.users).where(eq(s.users.id, draft.userId));
  try {
    const r = await addEvent(draft.animalId, draft.type as EventType, draft.data, { uid: user.id, role: user.role, name: user.fullName }, "telegram");
    return tg("editMessageText", { chat_id: chatId, message_id: q.message.message_id, text: `✅ Записано: ${r.summary}. В журнале изменений: ${user.fullName}, через Telegram.` });
  } catch (e) {
    return send(chatId, `⛔ ${e instanceof HttpError ? e.message : "Ошибка записи"}`);
  }
}

export async function tasksText(role: Role) {
  const list = await tasks(role);
  if (!list.length) return "На сегодня задач нет 👌";
  const top = list.slice(0, 25);
  const icon = { 1: "🔴", 2: "🟡", 3: "⚪" } as const;
  return `<b>Задачи на сегодня — ${ROLE_LABEL[role]}</b> (${list.length})\n\n${top.map((t) => `${icon[t.priority]} <b>${t.label}</b>: ${t.title}`).join("\n")}${list.length > top.length ? `\n… и ещё ${list.length - top.length} на сайте` : ""}`;
}

async function cowText(q: string, role: Role) {
  const p = await parseEventText(q + " ");
  if (!p.animal) return "Корова не найдена. Пример: /cow 1034";
  const pp = await passport(p.animal.id, role);
  if (!pp) return "Не найдена.";
  const a = pp.animal;
  const last = pp.milkTests[0];
  return [
    `<b>${p.animal.label}</b> · ${a.inzh ?? "без ИНЖ"}`,
    `${a.breed}, ${a.birthDate ?? "дата рождения неизвестна"}, группа: ${a.groupRaw ?? "—"}`,
    pp.reproStatus?.lastCalving ? `Отёл: ${pp.reproStatus.lastCalving}, дней в доении: ${pp.reproStatus.daysInMilk}${pp.reproStatus.pregnant ? `, стельная, отёл ~${pp.reproStatus.expectedCalving}` : ""}` : "",
    last ? `Последняя дойка: ${last.milkKg} кг (${last.date})` : "",
    ...pp.alerts.map((x) => `⚠️ ${x.text}`),
    `Полнота паспорта: ${a.completeness}%`,
  ].filter(Boolean).join("\n");
}

/** Утренняя рассылка: каждому привязанному сотруднику — его задачи. */
export async function morningBroadcast() {
  const users = await db.select().from(s.users);
  let sent = 0;
  for (const u of users) if (u.telegramId) { await send(u.telegramId, `☀️ Доброе утро, ${u.fullName}!\n\n${await tasksText(u.role)}`); sent++; }
  return { sent };
}
