import { api, type Ctx } from "@/lib/api";
import { bullCheck } from "@/lib/queries";
export const GET = api<Ctx<{ id: string }>>(async (req, ctx) => bullCheck(Number((await ctx.params).id), Number(new URL(req.url).searchParams.get("bullId"))));
