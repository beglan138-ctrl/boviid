import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { herdSummary, insights, tasks } from "@/lib/queries";
import { Stat, fmt } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Home() {
  const s = await getSession();
  if (!s) redirect("/login");
  const [h, ins, my] = await Promise.all([herdSummary(), insights(), tasks(s.role)]);
  const pos = ins.positives.reduce((a, x) => a + x.in_herd, 0);
  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between">
        <div><h1 className="text-2xl font-semibold">Картина по стаду</h1><div className="text-sm text-black/50">на {fmt(h.asOf)}</div></div>
        <Link href="/herd" className="btn">Найти животное</Link>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat label="Голов в стаде" value={h.total.in_herd} tone="green" />
        <Stat label="Средняя полнота паспортов" value={`${h.total.avg_completeness}%`} hint={`${h.total.incomplete} паспортов с пробелами`} tone={h.total.avg_completeness >= 90 ? "green" : "amber"} />
        <Stat label="Критичные замечания" value={h.openIssues.critical ?? 0} tone="red" hint="требуют решения сегодня" />
        <Stat label="Молоко не сдавать (каренция)" value={h.groups.reduce((a, g) => a + g.onMilkBan, 0)} tone="amber" hint="коров сейчас" />
      </div>

      <section>
        <h2 className="font-semibold mb-3">Группы</h2>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {h.groups.filter((g) => g.group !== "QUARANTINE").map((g) => (
            <Link key={g.group} href={`/herd?group=${g.group}`} className="card hover:border-[var(--brand)]">
              <div className="text-sm text-black/50">{g.label}</div>
              <div className="text-2xl font-semibold">{g.count}</div>
              <div className="text-xs mt-2 text-black/60">полнота {g.avgCompleteness}%{g.incomplete ? <span className="text-amber-700"> · {g.incomplete} неполных</span> : null}</div>
            </Link>
          ))}
        </div>
        {h.groups.find((g) => g.group === "BULLS")?.count === 0 && <p className="text-xs text-black/50 mt-2">Бычков на ферме не держат: по журналам они уходят на откорм телятами.</p>}
      </section>

      <section className="card border-red-200 bg-red-50/40">
        <h2 className="font-semibold text-lg">Что ферма теряла из-за разрозненных данных</h2>
        <p className="text-sm text-black/60 mb-4">Посчитано по истории самого комплекса (03.2022 – 10.2026). Эти сигналы были в данных, но лежали в разных журналах.</p>
        <div className="grid md:grid-cols-3 gap-4">
          <div className="card"><div className="text-3xl font-semibold text-red-600">{ins.mastitis.with_signal} из {ins.mastitis.culled}</div><div className="text-sm mt-1">коров, выбракованных из-за мастита, имели высокие соматические клетки в среднем за <b>{ins.mastitis.median_lead} дней</b> до выбраковки. BoviID ставит ветврачу задачу при первом сигнале.</div></div>
          <div className="card"><div className="text-3xl font-semibold text-red-600">{pos}</div><div className="text-sm mt-1">коров с <b>положительным анализом на лейкоз</b> числятся в стаде. Результат «пол.» терялся среди 29 тыс. записей ветслужбы.</div><Link className="text-sm text-[var(--brand)]" href="/issues?kind=POSITIVE_TEST">Показать →</Link></div>
          <div className="card"><div className="text-3xl font-semibold text-amber-600">{Math.round(ins.withdrawal.milk_kg / 1000)} т</div><div className="text-sm mt-1">молока за период пришлось на дни каренции ({ins.withdrawal.treatments} курсов лечения). Сейчас контроль держится на памяти: BoviID показывает оператору, чьё молоко не сдавать.</div></div>
        </div>
        <div className="text-sm text-black/60 mt-3">Сервис-период в среднем {ins.reproduction.avg_days_open} дней; у {ins.reproduction.over150} отёлов он превысил 150 дней.</div>
      </section>

      <section>
        <div className="flex items-center justify-between mb-3"><h2 className="font-semibold">Мои задачи сегодня</h2><Link href="/tasks" className="text-sm text-[var(--brand)]">Все {my.length} →</Link></div>
        <div className="card divide-y divide-black/5 p-0">
          {my.slice(0, 8).map((t, i) => (
            <Link key={i} href={`/animal/${t.animalId}`} className="flex items-center gap-3 px-4 py-3 hover:bg-black/5">
              <span className={`h-2 w-2 rounded-full ${t.priority === 1 ? "bg-red-500" : t.priority === 2 ? "bg-amber-500" : "bg-black/20"}`} />
              <span className="font-medium w-36">{t.label}</span><span className="text-sm text-black/70">{t.title}</span>
            </Link>
          ))}
          {!my.length && <div className="p-4 text-sm text-black/50">Задач нет</div>}
        </div>
      </section>
    </div>
  );
}
