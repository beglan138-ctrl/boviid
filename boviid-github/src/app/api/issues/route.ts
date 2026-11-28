import { api } from "@/lib/api";
import { listIssues } from "@/lib/queries";
import type { Role } from "@/lib/rbac";
export const GET = api(async (req, _c, s) => {
  const p = new URL(req.url).searchParams;
  return listIssues({ kind: p.get("kind") ?? undefined, severity: p.get("severity") ?? undefined, assignee: s.role === "MANAGER" || s.role === "ZOOTECH" ? ((p.get("assignee") as Role) ?? undefined) : s.role, resolved: p.get("resolved") === "1", page: Number(p.get("page") ?? 1) });
});
