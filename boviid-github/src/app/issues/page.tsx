import Link from "next/link";
import { getSession } from "@/lib/auth";
import { listIssues } from "@/lib/queries";
import { ROLE_LABEL, type Role } from "@/lib/rbac";
import { AnimalLink, Severity } from "@/components/ui";
import { ResolveButton } from "./resolve";
import { KIND_LABEL } from "@/lib/labels";

export const dynamic = "force-dynamic";

export default async function Issues({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = (await getSession())!;
  const p = await searchParams;
  const r = await listIssues({ kind: p.kind, severity: p.severity, assignee: s.role === "MANAGER" || s.role === "ZOOTECH" ? (p.assignee as Role) : s.role });
  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-semibold">Качество данных</h1><p className="text-sm text-black/50">Всё, что импорт исправил сам («исправлено авто») или не смог решить без человека. Каждое замечание назначено службе, которая ведёт этот журнал.</p></div>
      <div className="flex flex-wrap gap-2">
        <Link href="/issues" className={`badge ${!p.kind ? "bg-[var(--brand)] text-white" : "bg-white border border-black/10"}`}>Все</Link>
        {r.kinds.map((k) => (
          <Link key={k.kind + k.severity} href={`/issues?kind=${k.kind}`} className={`badge ${p.kind === k.kind ? "bg-[var(--brand)] text-white" : "bg-white border border-black/10"}`}>{KIND_LABEL[k.kind] ?? k.kind}: {k.n}</Link>
        ))}
      </div>
      <div className="card p-0 overflow-x-auto">
        <table className="tbl">
          <thead><tr><th></th><th>Тип</th><th>Животное</th><th>Описание</th><th>Лист / строка</th><th>Служба</th><th></th></tr></thead>
          <tbody>
            {r.items.map((i) => (
              <tr key={i.id as number}>
                <td><Severity s={i.severity as string} /></td>
                <td className="whitespace-nowrap">{KIND_LABEL[i.kind as string] ?? (i.kind as string)}</td>
                <td>{i.animal_id ? <AnimalLink id={i.animal_id as number} inv={i.inv_no as number} name={i.name as string} /> : "—"}</td>
                <td className="text-black/80">{i.message as string}</td>
                <td className="text-xs text-black/50 whitespace-nowrap">{i.sheet as string}{i.row ? `, стр. ${i.row}` : ""}</td>
                <td className="text-xs">{i.assignee ? ROLE_LABEL[i.assignee as Role] : "—"}</td>
                <td>{i.severity !== "info" && <ResolveButton id={i.id as number} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
