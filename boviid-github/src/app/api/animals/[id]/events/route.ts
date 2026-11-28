import { api, type Ctx } from "@/lib/api";
import { addEvent } from "@/lib/events";
import type { EventType } from "@/lib/rbac";
/** POST {type: "calving", data: {...}} */
export const POST = api<Ctx<{ id: string }>>(async (req, ctx, s) => {
  const body = (await req.json()) as { type: EventType; data: unknown };
  return addEvent(Number((await ctx.params).id), body.type, body.data, s);
});
