import Link from "next/link";
import { getSession } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/rbac";
import { LogoutButton } from "./logout-button";

export async function Nav() {
  const s = await getSession();
  if (!s) return null;
  const links = [
    ["/", "Обзор"], ["/herd", "Стадо"], ["/tasks", "Задачи"], ["/issues", "Качество данных"],
    ...(s.role === "ZOOTECH" || s.role === "MANAGER" ? [["/import", "Импорт"]] : []),
  ];
  return (
    <header className="no-print bg-white border-b border-black/5">
      <div className="mx-auto max-w-7xl px-4 h-14 flex items-center gap-6">
        <Link href="/" className="font-bold text-[var(--brand)] text-lg">BoviID</Link>
        <nav className="flex gap-4 text-sm">{links.map(([h, l]) => <Link key={h} href={h} className="text-black/70 hover:text-black">{l}</Link>)}</nav>
        <div className="ml-auto flex items-center gap-3 text-sm">
          <span className="text-black/60">{s.name} · {ROLE_LABEL[s.role]}</span>
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
