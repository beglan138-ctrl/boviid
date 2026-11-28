import { NextResponse } from "next/server";
import { handleUpdate } from "@/lib/telegram";

/** Вебхук Telegram. Секрет передаётся заголовком X-Telegram-Bot-Api-Secret-Token. */
export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret && req.headers.get("x-telegram-bot-api-secret-token") !== secret) return NextResponse.json({ ok: false }, { status: 403 });
  try { await handleUpdate(await req.json()); } catch (e) { console.error("telegram", e); }
  return NextResponse.json({ ok: true });
}
