import { verifyPassport } from "@/lib/verify";
import { fmt } from "@/components/ui";

export const dynamic = "force-dynamic";

/** Публичная страница по QR: покупатель или ветинспектор проверяет, что паспорт настоящий и актуальный. */
export default async function Verify({ params }: { params: Promise<{ inzh: string }> }) {
  const v = await verifyPassport((await params).inzh);
  if (!v) return <div className="card max-w-lg mx-auto text-center text-red-600">Паспорт с таким ИНЖ не найден в системе фермы.</div>;
  return (
    <div className="max-w-lg mx-auto space-y-4">
      <div className={`rounded-xl p-4 text-white ${v.healthy ? "bg-[var(--brand)]" : "bg-red-600"}`}>
        <div className="text-sm opacity-80">Проверка паспорта BoviID · на {fmt(v.checkedAt)}</div>
        <div className="text-2xl font-semibold">{v.inzh}</div>
        <div className="mt-1">{v.healthy ? "Положительных результатов исследований нет" : "Есть положительный результат исследования"}</div>
      </div>
      <div className="card text-sm space-y-1">
        <div>Порода: <b>{v.breed}</b>, {v.sex}, родилась {fmt(v.birthDate)}</div>
        <div>Происхождение: {v.origin}{v.foreignId ? ` (${v.foreignId})` : ""}</div>
        <div>Мать: {v.dam ?? "—"} · Отец: {v.sire ?? "—"}</div>
        <div>Статус: {v.status === "IN_HERD" ? "в стаде" : "выбыло"}</div>
        {v.milkBan && <div className="text-red-600">Каренция до {fmt(v.milkBan)}</div>}
      </div>
      <div className="card text-sm">
        <div className="font-medium mb-1">Ветеринарные мероприятия</div>
        {v.lastVet.map((x) => <div key={x.kind}>{x.kind}: {fmt(x.date)} {x.result ? `— ${x.result}` : ""}</div>)}
      </div>
      <div className="text-xs text-black/50 text-center">Отпечаток данных: <span className="font-mono">{v.fingerprint}</span> — должен совпадать с отпечатком на бумажном паспорте.</div>
    </div>
  );
}
