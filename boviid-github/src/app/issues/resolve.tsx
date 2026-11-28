"use client";
import { useState } from "react";
export function ResolveButton({ id }: { id: number }) {
  const [done, setDone] = useState(false);
  if (done) return <span className="text-xs text-[var(--brand)]">разобрано</span>;
  return <button className="btn-ghost text-xs" onClick={async () => { const r = await fetch(`/api/issues/${id}`, { method: "PATCH", body: JSON.stringify({ resolved: true }) }); if (r.ok) setDone(true); else alert((await r.json()).error); }}>Разобрано</button>;
}
