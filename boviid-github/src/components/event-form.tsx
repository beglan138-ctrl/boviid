"use client";
import { useState } from "react";
import { EVENT_LABEL, type EventType } from "@/lib/rbac";

type F = { k: string; l: string; t?: "number" | "select" | "checkbox" | "text"; o?: [string, string][] };
const FIELDS: Record<EventType, F[]> = {
  insemination: [{ k: "bullRaw", l: "Бык (кличка или код)" }, { k: "sexedSemen", l: "Сексированное семя", t: "checkbox" }, { k: "heatMethod", l: "Охота выявлена", t: "select", o: [["наблюдение", "наблюдение"], ["синхронизация", "синхронизация"]] }],
  us_check: [{ k: "result", l: "Результат", t: "select", o: [["PREGNANT", "стельная"], ["OPEN", "яловая"]] }],
  calving: [{ k: "ease", l: "Ход отёла", t: "select", o: [["лёгкий", "лёгкий"], ["с помощью", "с помощью"], ["тяжёлый", "тяжёлый"]] }, { k: "calfSex", l: "Пол телёнка", t: "select", o: [["F", "тёлочка"], ["M", "бычок"]] }, { k: "calfWeight", l: "Вес телёнка, кг", t: "number" }, { k: "calfInvNo", l: "Инв. № телёнка", t: "number" }, { k: "twins", l: "Двойня", t: "checkbox" }, { k: "calfDied", l: "Телёнок не выжил", t: "checkbox" }],
  milk: [{ k: "milkKg", l: "Удой за сутки, кг", t: "number" }, { k: "fatPct", l: "Жир, %", t: "number" }, { k: "protPct", l: "Белок, %", t: "number" }, { k: "scc", l: "Сом. клетки, тыс/мл", t: "number" }],
  treatment: [{ k: "diagnosis", l: "Диагноз" }, { k: "drug", l: "Препарат" }, { k: "dose", l: "Доза" }, { k: "courseDays", l: "Курс, дней", t: "number" }, { k: "withdrawalDays", l: "Ожидание по молоку, дней", t: "number" }],
  vet: [{ k: "kind", l: "Мероприятие", t: "select", o: ["Вакцинация против ящура", "Вакцинация против сибирской язвы", "Вакцинация против ИРТ, ВД, ПГ-3", "Туберкулинизация", "Исследование на бруцеллёз", "Исследование на лейкоз"].map((x) => [x, x]) }, { k: "drug", l: "Препарат / метод" }, { k: "batch", l: "Серия" }, { k: "result", l: "Результат (для исследований)", t: "select", o: [["", "—"], ["NEG", "отрицательно"], ["POS", "положительно"]] }],
  movement: [{ k: "to", l: "Куда", t: "select", o: ["Телята до 3 мес", "Тёлки 3-6 мес", "Тёлки 6-12 мес", "Телки случного возраста", "Нетели", "Сухостой", "Профилакторий", "Родильное", "Новотельные", "Раздой", "Дойное 1", "Дойное 2", "Госпиталь"].map((x) => [x, x]) }, { k: "reason", l: "Основание" }],
  disposal: [{ k: "kind", l: "Вид выбытия", t: "select", o: [["продажа", "продажа"], ["продажа на племя", "продажа на племя"], ["выбраковка (продажа)", "выбраковка"], ["вынужденная выбраковка", "вынужденная выбраковка"], ["гибель", "гибель"]] }, { k: "reason", l: "Причина" }, { k: "weightKg", l: "Живой вес, кг", t: "number" }, { k: "actNo", l: "Акт №" }],
};

export function EventForm({ animalId, allowed }: { animalId: number; allowed: EventType[] }) {
  const [type, setType] = useState<EventType>(allowed[0]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [force, setForce] = useState(false);
  return (
    <form className="card space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const data: Record<string, unknown> = { date: f.get("date") };
      for (const x of FIELDS[type]) {
        const v = f.get(x.k);
        if (x.t === "checkbox") data[x.k] = v === "on";
        else if (v !== null && v !== "") data[x.k] = x.t === "number" ? Number(String(v).replace(",", ".")) : v;
      }
      if (force) data.force = true;
      const r = await fetch(`/api/animals/${animalId}/events`, { method: "POST", body: JSON.stringify({ type, data }) });
      const j = await r.json();
      setMsg({ ok: r.ok, text: r.ok ? `Записано: ${j.summary}` : j.error });
      if (r.ok) setTimeout(() => location.reload(), 700);
    }}>
      <div className="flex items-center justify-between"><h2 className="font-semibold">Внести событие</h2>
        <select className="input max-w-[220px]" value={type} onChange={(e) => { setType(e.target.value as EventType); setMsg(null); }}>{allowed.map((t) => <option key={t} value={t}>{EVENT_LABEL[t]}</option>)}</select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-black/60">Дата<input type="date" name="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="input" /></label>
        {FIELDS[type].map((x) => (
          <label key={x.k} className={`text-xs text-black/60 ${x.t === "checkbox" ? "flex items-center gap-2 pt-5" : ""}`}>
            {x.t === "checkbox" ? <><input type="checkbox" name={x.k} /> {x.l}</> : <>{x.l}{x.t === "select" ? <select name={x.k} className="input">{x.o!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select> : <input name={x.k} type="text" inputMode={x.t === "number" ? "decimal" : undefined} className="input" />}</>}
          </label>
        ))}
      </div>
      {msg && <div className={`text-sm ${msg.ok ? "text-[var(--brand)]" : "text-red-600"}`}>{msg.text}{!msg.ok && msg.text.includes("близкородств") && <label className="ml-2 text-black"><input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} /> всё равно записать</label>}</div>}
      <button className="btn">Сохранить</button>
    </form>
  );
}
