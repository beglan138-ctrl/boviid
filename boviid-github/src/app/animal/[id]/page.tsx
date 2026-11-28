import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/auth";
import { passport } from "@/lib/queries";
import { writableEvents } from "@/lib/rbac";
import { GROUP_LABEL } from "@/lib/normalize";
import { Completeness, Severity, fmt } from "@/components/ui";
import { LactationChart } from "@/components/lactation-chart";
import { EventForm } from "@/components/event-form";
import { QuickInput } from "@/components/quick-input";
import { KIND_LABEL } from "@/lib/labels";

export const dynamic = "force-dynamic";
const STATUS: Record<string, string> = { IN_HERD: "в стаде", SOLD: "продано", CULLED: "выбраковано", DIED: "пало" };
const TL_COLOR: Record<string, string> = { birth: "bg-sky-500", arrival: "bg-sky-400", insemination: "bg-violet-500", calving: "bg-[var(--brand)]", treatment: "bg-amber-500", vet: "bg-black/30", alert: "bg-red-600", movement: "bg-black/20", disposal: "bg-black" };

export default async function Animal({ params }: { params: Promise<{ id: string }> }) {
  const s = (await getSession())!;
  const p = await passport(Number((await params).id), s.role);
  if (!p) notFound();
  const a = p.animal;
  const has = (x: string) => p.sections.includes(x as never);
  const canAdd = writableEvents(s.role).length > 0 && a.status === "IN_HERD";
  return (
    <div className="space-y-6">
      <div className="card flex flex-wrap gap-6 items-start">
        <div className="flex-1 min-w-[260px]">
          <div className="text-sm text-black/50">Паспорт животного</div>
          <h1 className="text-3xl font-semibold">№{a.invNo ?? "?"} {a.name ?? ""}</h1>
          <div className="font-mono text-sm mt-1">{a.inzh ?? <span className="text-red-600">ИНЖ не присвоен</span>}</div>
          <div className="text-sm text-black/70 mt-2">{a.sex === "F" ? "Тёлка / корова" : "Бычок"} · {a.breed} · родилась {fmt(a.birthDate)} · {a.origin}{a.foreignId ? ` (${a.foreignId})` : ""}</div>
          <div className="text-sm mt-1">Статус: <b>{STATUS[a.status]}</b>{a.status === "IN_HERD" && <> · группа <b>{a.groupRaw ?? (a.group ? GROUP_LABEL[a.group] : "—")}</b></>}</div>
          {p.invHistory.length > 1 || (p.invHistory[0] && p.invHistory[0].number !== a.invNo) ? <div className="text-xs text-black/50 mt-1">Инв. номера: {p.invHistory.map((t) => `№${t.number} (${fmt(t.fromDate)} – ${fmt(t.toDate)})`).join(", ")}</div> : null}
        </div>
        <div className="space-y-2 text-sm">
          <div>Полнота паспорта</div><Completeness v={a.completeness} />
          {a.inzh && <Link href={`/animal/${a.id}/print`} className="btn-ghost">Паспорт PDF + QR</Link>}
        </div>
      </div>

      {p.alerts.length > 0 && (
        <div className="space-y-2">{p.alerts.map((x, i) => <div key={i} className={`rounded-lg px-4 py-3 text-sm font-medium ${x.level === "critical" ? "bg-red-600 text-white" : "bg-amber-100 text-amber-900"}`}>{x.text}</div>)}</div>
      )}

      {canAdd && (
        <div className="grid md:grid-cols-2 gap-4">
          <QuickInput animalId={a.id} label={`№${a.invNo}`} />
          <EventForm animalId={a.id} allowed={writableEvents(s.role)} />
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-4">
        {p.reproStatus && (
          <div className="card text-sm space-y-1">
            <h2 className="font-semibold mb-2">Воспроизводство</h2>
            <div>Последний отёл: <b>{fmt(p.reproStatus.lastCalving)}</b>{p.reproStatus.daysInMilk != null && <> · {p.reproStatus.daysInMilk} дн. в доении</>}</div>
            <div>Осеменений в этой лактации: <b>{p.reproStatus.inseminationsThisLactation}</b></div>
            <div>{p.reproStatus.pregnant ? <>Стельная с {fmt(p.reproStatus.conceptionDate)} · отёл ~<b>{fmt(p.reproStatus.expectedCalving)}</b> · запуск {fmt(p.reproStatus.dryOffDate)}</> : "Не стельная"}</div>
            {p.reproStatus.daysOpen != null && <div>Сервис-период: {p.reproStatus.daysOpen} дн.</div>}
          </div>
        )}
        {p.pedigree && (
          <div className="card text-sm lg:col-span-2">
            <h2 className="font-semibold mb-2">Происхождение</h2>
            <div className="grid grid-cols-3 gap-3 items-center">
              <div className="rounded-lg bg-black/5 p-3"><div className="text-xs text-black/50">Животное</div><b>№{a.invNo} {a.name ?? ""}</b></div>
              <div className="space-y-2">
                <div className="rounded-lg border p-2"><div className="text-xs text-black/50">Отец</div>{p.pedigree.sire ? `${p.pedigree.sire.name} (${p.pedigree.sire.code}, ${p.pedigree.sire.country})` : "—"}</div>
                <div className="rounded-lg border p-2"><div className="text-xs text-black/50">Мать</div>{p.pedigree.dam ? <Link className="text-[var(--brand)]" href={`/animal/${p.pedigree.dam.id}`}>№{p.pedigree.dam.invNo} {p.pedigree.dam.name ?? ""}</Link> : "—"}</div>
              </div>
              <div className="space-y-2 text-xs">
                <div className="rounded-lg border p-2"><div className="text-black/50">Отец матери</div>{p.pedigree.dam?.sire ? `${p.pedigree.dam.sire.name} (${p.pedigree.dam.sire.code})` : "—"}</div>
                <div className="rounded-lg border p-2"><div className="text-black/50">Мать матери</div>{p.pedigree.damDam ? <Link className="text-[var(--brand)]" href={`/animal/${p.pedigree.damDam.id}`}>№{p.pedigree.damDam.invNo} {p.pedigree.damDam.name ?? ""}</Link> : "—"}</div>
              </div>
            </div>
            {p.pedigree.offspring.length > 0 && <div className="mt-3 text-xs">Потомство ({p.pedigree.offspring.length}): {p.pedigree.offspring.map((o) => <Link key={o.id as number} href={`/animal/${o.id}`} className="text-[var(--brand)] mr-2">№{o.inv_no as number ?? "?"}</Link>)}</div>}
          </div>
        )}
      </div>

      {p.lactations.length > 0 && (
        <div className="card">
          <h2 className="font-semibold mb-3">Удои по лактациям</h2>
          <div className="grid lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2"><LactationChart lactations={p.lactations} /></div>
            <table className="tbl"><thead><tr><th>Лакт.</th><th>Отёл</th><th>Пик</th><th>За 305 дн.</th></tr></thead>
              <tbody>{p.lactations.map((l) => <tr key={l.calvingDate}><td>{l.no}</td><td>{fmt(l.calvingDate)}</td><td>{l.peakKg ?? "—"} кг</td><td>{l.yieldKg ? `${l.yieldKg.toLocaleString("ru")} кг` : "—"}</td></tr>)}</tbody></table>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="card lg:col-span-2">
          <h2 className="font-semibold mb-3">История от рождения до сегодня</h2>
          <ol className="relative border-l border-black/10 ml-2 space-y-3">
            {p.timeline.map((e, i) => (
              <li key={i} className="ml-4">
                <span className={`absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full ${TL_COLOR[e.type] ?? "bg-black/20"}`} />
                <div className="text-xs text-black/50">{fmt(e.date)}{"by" in e && e.by ? ` · ${e.by}` : ""}</div>
                <div className={`text-sm ${e.type === "alert" ? "text-red-600 font-semibold" : ""}`}><b>{e.title}</b>{e.detail ? ` — ${e.detail}` : ""}</div>
              </li>
            ))}
          </ol>
        </div>
        <div className="space-y-4">
          {has("issues") && (
            <div className="card">
              <h2 className="font-semibold mb-2">Пробелы и замечания</h2>
              {p.issues.length ? p.issues.map((i) => <div key={i.id} className="text-sm py-1 flex gap-2"><Severity s={i.severity} /><span>{KIND_LABEL[i.kind] ?? i.kind}: {i.message}</span></div>) : <div className="text-sm text-black/50">Нет</div>}
            </div>
          )}
          {has("audit") && (
            <div className="card">
              <h2 className="font-semibold mb-2">Журнал изменений</h2>
              {p.audit.length ? p.audit.map((x, i) => <div key={i} className="text-xs py-1"><span className="text-black/50">{new Date(x.at as string).toLocaleString("ru")} · {(x.full_name as string) ?? "импорт"}{x.source === "telegram" ? " (Telegram)" : ""}</span><div>{x.summary as string}</div></div>) : <div className="text-sm text-black/50">Записи из исходных журналов (импорт). Новые записи появятся здесь с автором и временем.</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
