import QRCode from "qrcode";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { db, schema as s } from "@/db";
import { eq } from "drizzle-orm";
import { verifyPassport } from "@/lib/verify";
import { fmt } from "@/components/ui";
import { PrintButton } from "./print-button";

export const dynamic = "force-dynamic";

export default async function Print({ params }: { params: Promise<{ id: string }> }) {
  const [a] = await db.select().from(s.animals).where(eq(s.animals.id, Number((await params).id)));
  if (!a?.inzh) notFound();
  const v = (await verifyPassport(a.inzh))!;
  const h = await headers();
  const url = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/verify/${a.inzh}`;
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 220 });
  return (
    <div className="mx-auto max-w-3xl bg-white p-10 text-sm space-y-6 print:p-0">
      <div className="flex justify-between items-start">
        <div>
          <div className="text-xs uppercase tracking-wide text-black/50">ТОО «Якорь-СК» · Северо-Казахстанская область</div>
          <h1 className="text-2xl font-semibold mt-1">Паспорт животного</h1>
          <div className="font-mono text-lg mt-1">{v.inzh}</div>
        </div>
        <div className="text-center"><img src={qr} alt="QR" className="w-36 h-36" /><div className="text-[10px] text-black/50">Проверить подлинность</div></div>
      </div>
      <table className="tbl">
        <tbody>
          {[["Инвентарный №", v.invNo], ["Кличка", v.name ?? "—"], ["Пол", v.sex], ["Порода", v.breed], ["Дата рождения", fmt(v.birthDate)], ["Происхождение", `${v.origin ?? "—"}${v.foreignId ? ` (${v.foreignId})` : ""}`], ["Мать (ИНЖ)", v.dam ?? "—"], ["Отец", v.sire ?? "—"], ["Отёлов", v.counts.calvings], ["Случаев лечения", v.counts.treatments]].map(([k, x]) => <tr key={k as string}><th className="w-48">{k}</th><td>{x as string}</td></tr>)}
        </tbody>
      </table>
      <div>
        <h2 className="font-semibold mb-2">Последние ветеринарные мероприятия</h2>
        <table className="tbl"><thead><tr><th>Мероприятие</th><th>Дата</th><th>Результат</th></tr></thead>
          <tbody>{v.lastVet.map((x) => <tr key={x.kind}><td>{x.kind}</td><td>{fmt(x.date)}</td><td className={x.result === "положительно" ? "text-red-600 font-semibold" : ""}>{x.result ?? "проведено"}</td></tr>)}</tbody></table>
      </div>
      {v.milkBan && <div className="text-red-600 font-semibold">Каренция: молоко не сдавать до {fmt(v.milkBan)}</div>}
      <div className="flex justify-between text-xs text-black/50 border-t pt-3">
        <span>Сформировано BoviID {fmt(v.checkedAt)} · отпечаток данных {v.fingerprint}</span>
        <span>Зоотехник ____________ Ветврач ____________</span>
      </div>
      <PrintButton />
    </div>
  );
}
