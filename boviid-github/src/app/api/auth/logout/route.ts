import { api } from "@/lib/api";
import { clearSession } from "@/lib/auth";
export const POST = api(async () => { await clearSession(); return { ok: true }; }, { public: true });
