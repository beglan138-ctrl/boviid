import { NextResponse } from "next/server";
import { morningBroadcast } from "@/lib/telegram";
/** Вызывается по расписанию каждое утро (Vercel Cron или cron на сервере фермы). */
export async function GET(req: Request) {
  if (process.env.CRON_SECRET && req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ ok: false }, { status: 403 });
  return NextResponse.json(await morningBroadcast());
}
