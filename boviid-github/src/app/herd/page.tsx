import { listAnimals } from "@/lib/queries";
import { GROUP_LABEL } from "@/lib/normalize";
import { AnimalLink, Completeness, fmt } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Herd({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const p = await searchParams;
  const page = Number(p.page ?? 1);
  const r = await listAnimals({ q: p.q, group: p.group, status: p.status, incomplete: p.incomplete === "1", ban: p.ban === "1", page, limit: 50 });
  const qs = (o: Record<string, string | number | undefined>) => "?" + new URLSearchParams(Object.entries({ ...p, ...o }).filter(([, v]) => v != null && v !== "") as [string, string][]).toString();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Стадо</h1>
      <form className="card flex flex-wrap gap-3 items-end">
        <input name="q" defaultValue={p.q} className="input max-w-xs" placeholder="Инв. №, ИНЖ или кличка" />
        <select name="group" defaultValue={p.group ?? ""} className="input max-w-[220px]">
          <option value="">Все группы</option>
          {Object.entries(GROUP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select name="status" defaultValue={p.status ?? ""} className="input max-w-[180px]">
          <option value="">В стаде</option><option value="SOLD">Проданы</option><option value="CULLED">Выбракованы</option><option value="DIED">Пали</option>
        </select>
        <label className="text-sm flex items-center gap-2"><input type="checkbox" name="incomplete" value="1" defaultChecked={p.incomplete === "1"} /> только неполные</label>
        <label className="text-sm flex items-center gap-2"><input type="checkbox" name="ban" value="1" defaultChecked={p.ban === "1"} /> каренция</label>
        <button className="btn">Найти</button>
      </form>
      <div className="card p-0 overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Животное</th><th>ИНЖ</th><th>Порода</th><th>Рождение</th><th>Группа</th><th>Посл. удой</th><th>Полнота</th><th></th></tr></thead>
          <tbody>
            {r.items.map((a) => (
              <tr key={a.id as number}>
                <td><AnimalLink id={a.id as number} inv={a.inv_no as number} name={a.name as string} /></td>
                <td className="font-mono text-xs">{(a.inzh as string) ?? <span className="text-red-600">нет</span>}</td>
                <td>{a.breed as string}</td>
                <td>{fmt(a.birth_date as string)}</td>
                <td>{(a.group_raw as string) ?? (a.group ? GROUP_LABEL[a.group as keyof typeof GROUP_LABEL] : "—")}</td>
                <td>{a.last_milk != null ? `${a.last_milk} кг` : "—"}</td>
                <td><Completeness v={a.completeness as number} /></td>
                <td className="text-xs">{a.milk_ban_until && (a.milk_ban_until as string) >= new Date().toISOString().slice(0, 10) ? <span className="badge bg-red-100 text-red-700">каренция</span> : null}{(a.open_issues as number) > 0 && <span className="badge bg-amber-100 text-amber-800 ml-1">{a.open_issues as number} замеч.</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-3 text-sm">
        <span className="text-black/50">Найдено: {r.total}</span>
        {page > 1 && <a className="btn-ghost" href={qs({ page: page - 1 })}>← Назад</a>}
        {page * r.limit < r.total && <a className="btn-ghost" href={qs({ page: page + 1 })}>Дальше →</a>}
      </div>
    </div>
  );
}
