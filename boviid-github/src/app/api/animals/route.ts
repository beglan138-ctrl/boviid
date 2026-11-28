import { api } from "@/lib/api";
import { listAnimals } from "@/lib/queries";
export const GET = api(async (req) => {
  const p = new URL(req.url).searchParams;
  return listAnimals({ q: p.get("q") ?? undefined, group: p.get("group") ?? undefined, status: p.get("status") ?? undefined, incomplete: p.get("incomplete") === "1", ban: p.get("ban") === "1", page: Number(p.get("page") ?? 1), limit: Number(p.get("limit") ?? 50) });
});
