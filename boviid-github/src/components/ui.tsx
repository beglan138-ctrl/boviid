import Link from "next/link";

export const Stat = ({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: "red" | "amber" | "green" }) => (
  <div className="card">
    <div className="text-sm text-black/50">{label}</div>
    <div className={`text-3xl font-semibold mt-1 ${tone === "red" ? "text-red-600" : tone === "amber" ? "text-amber-600" : tone === "green" ? "text-[var(--brand)]" : ""}`}>{value}</div>
    {hint && <div className="text-xs text-black/50 mt-1">{hint}</div>}
  </div>
);

export const Completeness = ({ v }: { v: number }) => (
  <div className="flex items-center gap-2">
    <div className="h-2 w-20 rounded bg-black/10 overflow-hidden"><div className={`h-full ${v >= 80 ? "bg-[var(--brand)]" : v >= 60 ? "bg-amber-500" : "bg-red-500"}`} style={{ width: `${v}%` }} /></div>
    <span className="text-xs text-black/60">{v}%</span>
  </div>
);

export const Severity = ({ s }: { s: string }) => (
  <span className={`badge ${s === "critical" ? "bg-red-100 text-red-700" : s === "warn" ? "bg-amber-100 text-amber-800" : "bg-black/5 text-black/60"}`}>{s === "critical" ? "критично" : s === "warn" ? "проверить" : "исправлено авто"}</span>
);

export const AnimalLink = ({ id, inv, name }: { id: number; inv: number | null; name?: string | null }) => (
  <Link href={`/animal/${id}`} className="text-[var(--brand)] hover:underline font-medium">№{inv ?? "?"}{name ? ` ${name}` : ""}</Link>
);

export const fmt = (d: string | null | undefined) => (d ? d.split("-").reverse().join(".") : "—");
