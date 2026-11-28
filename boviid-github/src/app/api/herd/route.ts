import { api } from "@/lib/api";
import { herdSummary } from "@/lib/queries";
export const GET = api(async () => herdSummary());
