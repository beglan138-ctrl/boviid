import { api } from "@/lib/api";
import { insights } from "@/lib/queries";
export const GET = api(async () => insights());
