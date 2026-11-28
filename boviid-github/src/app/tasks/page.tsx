import Link from "next/link";
import { getSession } from "@/lib/auth";
import { tasks } from "@/lib/queries";
import { ROLE_LABEL } from "@/lib/rbac";

export const dynamic = "force-dynamic";
const KIND: Record<string, string> = { POSITIVE_IN_HERD: "Положительный анализ", MILK_BAN: "Каренция", US_DUE: "УЗИ на стельность", CALVING_SOON: "Скоро отёл", DRY_OFF: "Запуск", REPEAT_BREEDER: "Не беременеет", HIGH_SCC: "Скрытый мастит", MISSING_TEST: "Нет контрольной дойки" };

export default async function Tasks() {
  const s = (await getSession())!;
  const list = await tasks(s.role);
  const groups = Object.entries(Object.groupBy(list, (t) => t.kind));
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold">Задачи на сегодня</h1><p className="text-sm text-black/50">{s.role === "MANAGER" ? "Все службы" : ROLE_LABEL[s.role]} · те же задачи приходят утром в Telegram</p></div>
      {groups.map(([k, items]) => (
        <section key={k} className="card">
          <h2 className="font-semibold mb-2">{KIND[k] ?? k} <span className="text-black/40">({items!.length})</span></h2>
          <div className="divide-y divide-black/5">
            {items!.map((t, i) => (
              <Link key={i} href={`/animal/${t.animalId}`} className="flex gap-3 py-2 hover:bg-black/5 px-2 rounded">
                <span className="font-medium w-40">{t.label}</span><span className="text-sm text-black/70 flex-1">{t.title}</span>
                {s.role === "MANAGER" && <span className="text-xs text-black/40">{ROLE_LABEL[t.role]}</span>}
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
