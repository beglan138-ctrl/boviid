import { api } from "@/lib/api";
import { tasks } from "@/lib/queries";
export const GET = api(async (_r, _c, s) => tasks(s.role));
