import { LoginForm } from "./form";

const DEMO = [
  ["ZOOTECH", "Зоотехник", "осеменения, отёлы, переводы, импорт"],
  ["VET", "Ветврач", "лечение, каренция, вакцинации, анализы"],
  ["OPERATOR", "Оператор", "контрольные дойки, отёлы, переводы"],
  ["MANAGER", "Руководитель", "всё стадо, потери, качество данных"],
];

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = (await searchParams).next ?? "/";
  return (
    <div className="min-h-[80vh] grid place-items-center">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="text-3xl font-bold text-[var(--brand)]">BoviID</div>
          <div className="text-black/60 mt-1">Цифровой паспорт КРС · ТОО «Якорь-СК»</div>
        </div>
        <div className="card space-y-3">
          <div className="font-medium">Демо-вход для жюри — без пароля</div>
          {DEMO.map(([r, l, d]) => (
            <a key={r} href={`/api/auth/demo?role=${r}&next=${encodeURIComponent(next)}`} className="flex items-center justify-between rounded-lg border border-black/10 px-3 py-2 hover:bg-black/5">
              <span className="font-medium">{l}</span><span className="text-xs text-black/50">{d}</span>
            </a>
          ))}
        </div>
        <LoginForm next={next} />
      </div>
    </div>
  );
}
