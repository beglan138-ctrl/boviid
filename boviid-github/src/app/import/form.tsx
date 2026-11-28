"use client";
import { useState } from "react";
type Report = { sheets: Record<string, { rows: number; imported: number; skipped: number }>; animals: number; issues: Record<string, number>; ms: number };
export function ImportForm() {
  const [busy, setBusy] = useState(false);
  const [rep, setRep] = useState<Report | null>(null);
  const [err, setErr] = useState("");
  return (
    <div className="space-y-4">
      <form className="card flex gap-3 items-center" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(""); setRep(null);
        const r = await fetch("/api/import", { method: "POST", body: new FormData(e.currentTarget) });
        const j = await r.json(); setBusy(false);
        if (r.ok) setRep(j); else setErr(j.error);
      }}>
        <input type="file" name="file" accept=".xlsx" required className="text-sm" />
        <button className="btn" disabled={busy}>{busy ? "Импортирую…" : "Загрузить"}</button>
      </form>
      {err && <div className="card text-red-600">{err}</div>}
      {rep && (
        <div className="card space-y-3">
          <div className="font-medium">Готово за {(rep.ms / 1000).toFixed(1)} с · животных: {rep.animals}</div>
          <table className="tbl"><thead><tr><th>Лист</th><th>Строк</th><th>Загружено</th><th>Не сопоставлено</th></tr></thead>
            <tbody>{Object.entries(rep.sheets).map(([k, v]) => <tr key={k}><td>{k}</td><td>{v.rows}</td><td>{v.imported}</td><td>{v.skipped}</td></tr>)}</tbody></table>
          <a href="/issues" className="btn">Открыть отчёт о качестве данных</a>
        </div>
      )}
    </div>
  );
}
