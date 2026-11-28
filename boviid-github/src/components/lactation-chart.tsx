const COLORS = ["#1f6f4a", "#6d28d9", "#d97706", "#0284c7", "#dc2626", "#64748b"];
type L = { no: number; calvingDate: string; curve: { dim: number; kg: number | null }[] };
export function LactationChart({ lactations }: { lactations: L[] }) {
  const W = 600, H = 220, P = 30;
  const maxKg = Math.max(10, ...lactations.flatMap((l) => l.curve.map((c) => c.kg ?? 0)));
  const x = (d: number) => P + (Math.min(d, 400) / 400) * (W - P - 10);
  const y = (k: number) => H - P - (k / maxKg) * (H - P - 10);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
      {[0, 100, 200, 305, 400].map((d) => <g key={d}><line x1={x(d)} x2={x(d)} y1={10} y2={H - P} stroke="#0001" /><text x={x(d)} y={H - 10} fontSize="10" textAnchor="middle" fill="#0008">{d} дн</text></g>)}
      {[0, Math.round(maxKg / 2), Math.round(maxKg)].map((k) => <text key={k} x={4} y={y(k) + 3} fontSize="10" fill="#0008">{k}</text>)}
      {lactations.map((l, i) => (
        <g key={l.calvingDate}>
          <polyline fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth="2" points={l.curve.filter((c) => c.kg != null).map((c) => `${x(c.dim)},${y(c.kg!)}`).join(" ")} />
          <text x={W - 70} y={16 + i * 14} fontSize="11" fill={COLORS[i % COLORS.length]}>лактация {l.no}</text>
        </g>
      ))}
    </svg>
  );
}
